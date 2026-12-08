const {
  verifyPassword,
  hashPassword,
  signSessionToken,
  buildSessionCookie,
} = require('../auth');
const { sendJson, sendError, readJsonBody, cleanStr, toInt } = require('../utils');

const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2'];

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar_color: user.avatar_color,
    is_active: Boolean(user.is_active),
    created_at: user.created_at,
  };
}

async function handleAuthRoutes(ctx) {
  const { req, res, db, config, pathname, method, user } = ctx;

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const email = cleanStr(body.email, 200).toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return sendError(res, 400, 'Email and password are required');
    }

    const row = db
      .prepare('SELECT * FROM users WHERE lower(email) = ?')
      .get(email);

    if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
      return sendError(res, 401, 'Invalid email or password');
    }

    const token = signSessionToken(row, config.sessionSecret, config.sessionTtlHours);
    const cookie = buildSessionCookie(token, req, config, false);
    return sendJson(
      res,
      200,
      { user: sanitizeUser(row) },
      { 'Set-Cookie': cookie }
    );
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const cookie = buildSessionCookie('', req, config, true);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    return sendJson(res, 200, { user: sanitizeUser(user) });
  }

  if (pathname === '/api/users' && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const rows = db
      .prepare('SELECT id, name, email, role, avatar_color, is_active, created_at FROM users ORDER BY id ASC')
      .all();
    return sendJson(res, 200, { items: rows.map(sanitizeUser) });
  }

  if (pathname === '/api/users' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const body = await readJsonBody(req);
    const name = cleanStr(body.name, 120);
    const email = cleanStr(body.email, 200).toLowerCase();
    const password = String(body.password || '');
    const role = ['admin', 'manager', 'rep'].includes(body.role) ? body.role : 'rep';

    if (!name || !email || password.length < 6) {
      return sendError(res, 400, 'Name, valid email, and password (min 6 chars) are required');
    }

    const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
    if (exists) return sendError(res, 409, 'A user with this email already exists');

    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, hashPassword(password), role, color);

    const created = db
      .prepare('SELECT id, name, email, role, avatar_color, is_active, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid);
    return sendJson(res, 201, { item: sanitizeUser(created) });
  }

  const userMatch = pathname.match(/^\/api\/users\/(\d+)$/);
  if (userMatch && method === 'PATCH') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const targetId = toInt(userMatch[1]);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!existing) return sendError(res, 404, 'User not found');

    const body = await readJsonBody(req);
    const role = ['admin', 'manager', 'rep'].includes(body.role) ? body.role : existing.role;
    const isActive = body.is_active === undefined ? existing.is_active : body.is_active ? 1 : 0;
    const name = body.name ? cleanStr(body.name, 120) : existing.name;
    const passwordHash =
      body.password && String(body.password).length >= 6
        ? hashPassword(body.password)
        : existing.password_hash;

    db.prepare(
      'UPDATE users SET name = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?'
    ).run(name, role, isActive, passwordHash, targetId);

    const updated = db
      .prepare('SELECT id, name, email, role, avatar_color, is_active, created_at FROM users WHERE id = ?')
      .get(targetId);
    return sendJson(res, 200, { item: sanitizeUser(updated) });
  }

  return false;
}

module.exports = { handleAuthRoutes, sanitizeUser };
