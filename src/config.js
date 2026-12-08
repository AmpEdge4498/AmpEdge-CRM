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
  };
}

module.exports = { getConfig, loadDotEnv };
