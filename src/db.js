const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

const DEAL_STAGES = [
  { key: 'Discovery', label: 'Discovery', probability: 15, color: '#6366f1' },
  { key: 'Qualification', label: 'Qualification', probability: 35, color: '#0ea5e9' },
  { key: 'Proposal', label: 'Proposal Sent', probability: 60, color: '#f59e0b' },
  { key: 'Negotiation', label: 'Negotiation', probability: 80, color: '#8b5cf6' },
  { key: 'Closed Won', label: 'Closed Won', probability: 100, color: '#10b981' },
  { key: 'Closed Lost', label: 'Closed Lost', probability: 0, color: '#ef4444' },
];

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'rep' CHECK (role IN ('admin', 'manager', 'rep')),
  avatar_color TEXT NOT NULL DEFAULT '#2563eb',
  is_active INTEGER NOT NULL DEFAULT 1,
  token_version INTEGER NOT NULL DEFAULT 1,
  totp_secret TEXT DEFAULT '',
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  industry TEXT DEFAULT '',
  website TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  employees INTEGER DEFAULT 0,
  annual_revenue REAL DEFAULT 0,
  address TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  title TEXT DEFAULT '',
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  lifecycle_stage TEXT NOT NULL DEFAULT 'Customer',
  notes TEXT DEFAULT '',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'Discovery',
  value REAL NOT NULL DEFAULT 0,
  probability INTEGER NOT NULL DEFAULT 15,
  expected_close_date TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  source TEXT DEFAULT 'Website',
  status TEXT NOT NULL DEFAULT 'New',
  score INTEGER NOT NULL DEFAULT 50,
  estimated_value REAL NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  converted_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  converted_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  converted_deal_id INTEGER REFERENCES deals(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Done')),
  entity_type TEXT DEFAULT '',
  entity_id INTEGER,
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Waiting on Customer', 'Resolved')),
  category TEXT NOT NULL DEFAULT 'Support',
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  type TEXT NOT NULL DEFAULT 'note' CHECK (type IN ('note', 'call', 'email', 'meeting', 'system')),
  summary TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email TEXT DEFAULT '',
  event TEXT NOT NULL,
  ip_address TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON security_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS email_otps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_token TEXT NOT NULL UNIQUE,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  consumed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_email_otps_user ON email_otps(user_id);

CREATE INDEX IF NOT EXISTS idx_contacts_account ON contacts(account_id);
CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage);
CREATE INDEX IF NOT EXISTS idx_deals_account ON deals(account_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_activities_entity ON activities(entity_type, entity_id);
`;

function seedDatabase(db, config) {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (existingUsers.count > 0) return;

  const insertSetting = db.prepare(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)'
  );
  insertSetting.run('company_name', config.defaultCompanyName || 'AmpEdge Solution');
  insertSetting.run('crm_title', config.defaultCrmTitle || 'AmpEdge CRM');
  insertSetting.run('subdomain_url', config.appUrl || 'https://crm.ampedgesolution.com');
  insertSetting.run('logo_url', './assets/ampedge-logo.png');
  insertSetting.run('currency_symbol', '₹');
  insertSetting.run('require_2fa', 'false');
  insertSetting.run('require_email_otp', 'true');
  insertSetting.run('emailjs_config', JSON.stringify({ service_id: '', template_id: '', public_key: '' }));
  insertSetting.run('custom_fields', JSON.stringify([]));
  insertSetting.run('deal_stages', JSON.stringify(DEAL_STAGES));

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES (?, ?, ?, ?, ?)'
  );
  const adminPasswordHash = config.adminPassword
    ? hashPassword(config.adminPassword)
    : config.adminPasswordHash;
  const adminId = insertUser.run(
    config.adminName || 'AmpEdge Admin',
    (config.adminEmail || 'ampedge.info@gmail.com').toLowerCase(),
    adminPasswordHash,
    'admin',
    '#1351d8'
  ).lastInsertRowid;
  const managerId = adminId;
  const repId = adminId;

  const insertAccount = db.prepare(`
    INSERT INTO accounts (name, industry, website, phone, employees, annual_revenue, address, notes, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const acc1 = insertAccount.run(
    'Meridian Logistics Ltd.',
    'Supply Chain & Freight',
    'https://meridianlogistics.example.com',
    '+91 22 4890 1120',
    240,
    18500000,
    'Andheri East, Mumbai, MH',
    'Enterprise fleet tracking client renewing annual support.',
    adminId
  ).lastInsertRowid;
  const acc2 = insertAccount.run(
    'Kaveri Precision Tech',
    'Industrial Manufacturing',
    'https://kaveriprecision.example.com',
    '+91 80 4122 8900',
    120,
    9200000,
    'Peenya Industrial Area, Bengaluru, KA',
    'Evaluating multi-plant ERP & CRM integration.',
    managerId
  ).lastInsertRowid;
  const acc3 = insertAccount.run(
    'Solstice Retail Group',
    'Omnichannel Retail',
    'https://solsticeretail.example.com',
    '+91 11 4099 7721',
    380,
    24000000,
    'Cyber City, Gurugram, HR',
    'Looking for unified post-sale support and B2B wholesale pipeline.',
    repId
  ).lastInsertRowid;

  const insertContact = db.prepare(`
    INSERT INTO contacts (first_name, last_name, email, phone, title, account_id, lifecycle_stage, notes, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const con1 = insertContact.run(
    'Vikram',
    'Desai',
    'vikram.desai@meridianlogistics.example.com',
    '+91 98201 55410',
    'VP Operations',
    acc1,
    'Customer',
    'Primary decision maker for annual SLA.',
    adminId
  ).lastInsertRowid;
  const con2 = insertContact.run(
    'Ananya',
    'Iyer',
    'ananya@kaveriprecision.example.com',
    '+91 98450 31209',
    'Head of IT',
    acc2,
    'Opportunity',
    'Requested security checklist and subdomain SSO details.',
    managerId
  ).lastInsertRowid;
  const con3 = insertContact.run(
    'Karan',
    'Malhotra',
    'karan.m@solsticeretail.example.com',
    '+91 98110 74421',
    'Director of Partnerships',
    acc3,
    'Customer',
    'Prefers WhatsApp + email summary after calls.',
    repId
  ).lastInsertRowid;

  const insertDeal = db.prepare(`
    INSERT INTO deals (title, account_id, contact_id, stage, value, probability, expected_close_date, notes, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const deal1 = insertDeal.run(
    'Meridian Fleet Suite Annual Renewal',
    acc1,
    con1,
    'Negotiation',
    450000,
    80,
    '2026-12-20',
    'Legal reviewing final SLA addendum.',
    adminId
  ).lastInsertRowid;
  const deal2 = insertDeal.run(
    'Kaveri Plant-Wide CRM Rollout',
    acc2,
    con2,
    'Proposal',
    720000,
    60,
    '2026-12-28',
    'Submitted 45-seat commercial proposal.',
    managerId
  ).lastInsertRowid;
  const deal3 = insertDeal.run(
    'Solstice B2B Dealer Portal',
    acc3,
    con3,
    'Qualification',
    310000,
    35,
    '2027-01-15',
    'Discovery call completed; demo scheduled.',
    repId
  ).lastInsertRowid;
  insertDeal.run(
    'Meridian Warehouse Add-on',
    acc1,
    con1,
    'Closed Won',
    180000,
    100,
    '2026-11-30',
    'Signed and onboarded.',
    adminId
  );

  const insertLead = db.prepare(`
    INSERT INTO leads (name, company, email, phone, source, status, score, estimated_value, notes, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const lead1 = insertLead.run(
    'Siddharth Joshi',
    'NovaMed Diagnostics',
    'siddharth@novamed.example.com',
    '+91 98230 11223',
    'Website',
    'Qualified',
    86,
    540000,
    'Wants custom patient-partner CRM with role permissions.',
    adminId
  ).lastInsertRowid;
  insertLead.run(
    'Meera Krishnan',
    'GreenGrid Energy',
    'meera@greengrid.example.com',
    '+91 97909 44551',
    'Referral',
    'Contacted',
    72,
    290000,
    'Referred by Kaveri IT team.',
    managerId
  );
  insertLead.run(
    'Devansh Gupta',
    'UrbanCraft Interiors',
    'devansh@urbancraft.example.com',
    '+91 99102 66789',
    'LinkedIn',
    'New',
    64,
    175000,
    'Inbound inquiry for 15-person sales pipeline.',
    repId
  );

  const insertTask = db.prepare(`
    INSERT INTO tasks (title, due_date, priority, status, entity_type, entity_id, assigned_to, created_by, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTask.run(
    'Send revised SLA PDF to Vikram',
    '2026-12-09',
    'High',
    'Open',
    'deal',
    deal1,
    adminId,
    adminId,
    'Include 99.9% uptime clause.'
  );
  insertTask.run(
    'Technical walkthrough with Ananya',
    '2026-12-10',
    'High',
    'In Progress',
    'deal',
    deal2,
    managerId,
    adminId,
    'Cover subdomain SSL & role permissions.'
  );
  insertTask.run(
    'Qualify NovaMed requirements',
    '2026-12-11',
    'Medium',
    'Open',
    'lead',
    lead1,
    repId,
    managerId,
    'Confirm user seat count and data import.'
  );

  const insertTicket = db.prepare(`
    INSERT INTO tickets (subject, account_id, contact_id, priority, status, category, assigned_to, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTicket.run(
    'Configure custom invoice export fields',
    acc1,
    con1,
    'High',
    'In Progress',
    'Onboarding',
    adminId,
    'Client requested GSTIN column included in CSV export.'
  );
  insertTicket.run(
    'Add 3 regional sales rep logins',
    acc3,
    con3,
    'Medium',
    'Open',
    'Access Request',
    repId,
    'Need rep-level permissions for West zone.'
  );

  const insertActivity = db.prepare(`
    INSERT INTO activities (entity_type, entity_id, type, summary, created_by)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertActivity.run('deal', deal1, 'call', 'Discussed renewal discount structure with Vikram Desai.', adminId);
  insertActivity.run('deal', deal2, 'meeting', 'Completed architecture & subdomain hosting demo.', managerId);
  insertActivity.run('lead', lead1, 'email', 'Sent product overview deck and pricing tiers.', adminId);
}

function ensureSecurityMigrations(db) {
  const cols = new Set(
    db.prepare('PRAGMA table_info(users)').all().map((c) => c.name)
  );
  if (!cols.has('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;');
  }
  if (!cols.has('totp_secret')) {
    db.exec("ALTER TABLE users ADD COLUMN totp_secret TEXT DEFAULT '';");
  }
  if (!cols.has('totp_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;');
  }
  if (!cols.has('last_login_at')) {
    db.exec("ALTER TABLE users ADD COLUMN last_login_at TEXT DEFAULT '';");
  }
  if (!cols.has('totp_recovery_hashes')) {
    db.exec("ALTER TABLE users ADD COLUMN totp_recovery_hashes TEXT DEFAULT '[]';");
  }
  for (const tbl of ['leads', 'accounts', 'contacts', 'deals']) {
    const tCols = new Set(
      db.prepare(`PRAGMA table_info(${tbl})`).all().map((c) => c.name)
    );
    if (!tCols.has('custom_fields_json')) {
      db.exec(`ALTER TABLE ${tbl} ADD COLUMN custom_fields_json TEXT DEFAULT '{}';`);
    }
  }
}

function logSecurityEvent(db, { userId = null, email = '', event, ip = '', detail = '' }) {
  db.prepare(
    'INSERT INTO security_audit_logs (user_id, email, event, ip_address, detail) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, email, event, ip, detail);
}

function createDatabase(config) {
  if (config.dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  }
  const db = new DatabaseSync(config.dbPath);
  if (config.dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA_SQL);
  ensureSecurityMigrations(db);
  seedDatabase(db, config);
  return db;
}

module.exports = { createDatabase, DEAL_STAGES, logSecurityEvent };
