const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { getConfig } = require('./src/config');
const { createDatabase } = require('./src/db');
const { COOKIE_NAME, parseCookies, verifySessionToken } = require('./src/auth');
const {
  RateLimiter,
  applySecurityHeaders,
  getClientIp,
  isSameOriginWrite,
} = require('./src/security');
const { sendJson, sendError } = require('./src/utils');
const { handleAuthRoutes } = require('./src/routes/auth');
const { handleDashboardRoutes } = require('./src/routes/dashboard');
const { handleEntityRoutes } = require('./src/routes/entities');
const { handleSettingsRoutes } = require('./src/routes/settings');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function resolveCurrentUser(req, db, config) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[COOKIE_NAME];
  const session = verifySessionToken(token, config.sessionSecret);
  if (!session) return null;

  const user = db
    .prepare(
      'SELECT id, name, email, role, avatar_color, is_active, token_version, totp_enabled, last_login_at, created_at FROM users WHERE id = ?'
    )
    .get(session.uid);
  if (!user || !user.is_active) return null;
  if (Number(session.ver || 1) !== Number(user.token_version || 1)) return null;
  return user;
}

function serveStaticFile(publicDir, reqPath, res) {
  const normalized = reqPath === '/' ? '/index.html' : reqPath;
  const safePath = path.normalize(normalized).replace(/^(\.\.[/\\])+/, '');
  let fullPath = path.join(publicDir, safePath);

  if (!fullPath.startsWith(publicDir)) {
    return sendError(res, 403, 'Forbidden');
  }

  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    if (!path.extname(safePath)) {
      fullPath = path.join(publicDir, 'index.html');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
  });
  fs.createReadStream(fullPath).pipe(res);
}

function createApp(overrides = {}) {
  const config = { ...getConfig(), ...overrides };
  const db = createDatabase(config);
  const publicDir = path.join(config.rootDir, 'public');
  const apiLimiter = new RateLimiter({
    maxAttempts: 240,
    windowMs: 60 * 1000,
    lockoutMs: 60 * 1000,
  });

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(req, res, config);

    const hostHeader = (config.trustProxy && req.headers['x-forwarded-host']) || req.headers.host || 'localhost';
    const url = new URL(req.url || '/', `http://${hostHeader}`);
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    try {
      if (pathname === '/api/health' && method === 'GET') {
        db.prepare('SELECT 1').get();
        return sendJson(res, 200, {
          status: 'ok',
          host: hostHeader,
          uptime: Math.round(process.uptime()),
        });
      }

      if (pathname.startsWith('/api/')) {
        const ip = getClientIp(req, config.trustProxy);
        const rateCheck = apiLimiter.check(ip);
        if (!rateCheck.allowed) {
          return sendJson(
            res,
            429,
            { error: 'Rate limit exceeded. Please slow down.' },
            { 'Retry-After': String(rateCheck.retryAfterSec) }
          );
        }
        apiLimiter.hit(ip);

        if (!isSameOriginWrite(req, config.trustProxy)) {
          return sendError(res, 403, 'Cross-origin write request rejected');
        }

        const user = resolveCurrentUser(req, db, config);
        const ctx = { req, res, db, config, pathname, method, user, url };

        const handled =
          (await handleAuthRoutes(ctx)) !== false ||
          (await handleDashboardRoutes(ctx)) !== false ||
          (await handleEntityRoutes(ctx)) !== false ||
          (await handleSettingsRoutes(ctx)) !== false;

        if (!handled) {
          return sendError(res, 404, 'API endpoint not found');
        }
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        return sendError(res, 405, 'Method not allowed');
      }

      serveStaticFile(publicDir, pathname, res);
    } catch (err) {
      const status = err.status || 500;
      const message = status >= 500 ? 'Internal server error' : err.message;
      if (status >= 500) {
        console.error('[AmpEdge CRM Error]', err);
      }
      if (!res.headersSent) {
        sendError(res, status, message);
      }
    }
  });

  return { server, db, config };
}

if (require.main === module) {
  const { server, config } = createApp();
  server.listen(config.port, config.host, () => {
    console.log(`AmpEdge CRM running at ${config.appUrl} (listening on ${config.host}:${config.port})`);
  });
}

module.exports = { createApp };
