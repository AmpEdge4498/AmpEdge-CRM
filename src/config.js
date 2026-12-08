const fs = require('node:fs');
const path = require('node:path');

/**
 * Loads key=value pairs from a local .env file if it exists without overriding
 * already-set environment variables.
 */
function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function getConfig(rootDir = path.resolve(__dirname, '..')) {
  loadDotEnv(path.join(rootDir, '.env'));

  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || '0.0.0.0';
  const dbPathRaw = process.env.DB_PATH || './data/crm.db';
  const dbPath = dbPathRaw === ':memory:'
    ? ':memory:'
    : path.resolve(rootDir, dbPathRaw);

  return {
    rootDir,
    port,
    host,
    nodeEnv: process.env.NODE_ENV || 'development',
    appUrl: process.env.APP_URL || `http://localhost:${port}`,
    trustProxy: process.env.TRUST_PROXY !== 'false',
    cookieDomain: process.env.COOKIE_DOMAIN || '',
    sessionSecret:
      process.env.SESSION_SECRET ||
      'dev-only-company-crm-secret-change-in-production',
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
    dbPath,
    defaultCompanyName: process.env.COMPANY_NAME || 'AmpEdge Solution',
    defaultCrmTitle: process.env.CRM_TITLE || 'AmpEdge CRM',
    adminName: process.env.ADMIN_NAME || 'AmpEdge Admin',
    adminEmail: process.env.ADMIN_EMAIL || 'ampedge.info@gmail.com',
    adminPassword: process.env.ADMIN_PASSWORD || '',
    adminPasswordHash:
      process.env.ADMIN_PASSWORD_HASH ||
      '120000:4fc5aa755a9f5a8b07f5b82311bb2f58:23cd6e214df62e9afa2933785a9fe91538c37a5ca01b039a0bdff0819588ec0d',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || '',
    emailOtpRequired: process.env.EMAIL_OTP_REQUIRED !== 'false',
  };
}

module.exports = { getConfig, loadDotEnv };
