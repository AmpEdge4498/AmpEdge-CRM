const { DEAL_STAGES, logSecurityEvent } = require('../db');
const { getClientIp, sanitizeSafeUrl } = require('../security');
const { sendJson, sendError, readJsonBody, cleanStr, rowsToCsv } = require('../utils');

const EXPORTABLE_ENTITIES = {
  leads: {
    sql: 'SELECT id, name, company, email, phone, source, status, score, estimated_value, created_at FROM leads ORDER BY id DESC',
    cols: ['id', 'name', 'company', 'email', 'phone', 'source', 'status', 'score', 'estimated_value', 'created_at'],
  },
  accounts: {
    sql: 'SELECT id, name, industry, website, phone, employees, annual_revenue, address, created_at FROM accounts ORDER BY id DESC',
    cols: ['id', 'name', 'industry', 'website', 'phone', 'employees', 'annual_revenue', 'address', 'created_at'],
  },
  contacts: {
    sql: 'SELECT id, first_name, last_name, email, phone, title, lifecycle_stage, account_id, created_at FROM contacts ORDER BY id DESC',
    cols: ['id', 'first_name', 'last_name', 'email', 'phone', 'title', 'lifecycle_stage', 'account_id', 'created_at'],
  },
  deals: {
    sql: 'SELECT id, title, stage, value, probability, expected_close_date, account_id, contact_id, created_at FROM deals ORDER BY id DESC',
    cols: ['id', 'title', 'stage', 'value', 'probability', 'expected_close_date', 'account_id', 'contact_id', 'created_at'],
  },
  tasks: {
    sql: 'SELECT id, title, due_date, priority, status, entity_type, entity_id, created_at FROM tasks ORDER BY id DESC',
    cols: ['id', 'title', 'due_date', 'priority', 'status', 'entity_type', 'entity_id', 'created_at'],
  },
  tickets: {
    sql: 'SELECT id, subject, priority, status, category, account_id, contact_id, created_at FROM tickets ORDER BY id DESC',
    cols: ['id', 'subject', 'priority', 'status', 'category', 'account_id', 'contact_id', 'created_at'],
  },
};

function readSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) map[row.key] = row.value;
  return {
    company_name: map.company_name || 'AmpEdge Solution',
    crm_title: map.crm_title || 'AmpEdge CRM',
    subdomain_url: map.subdomain_url || 'https://crm.ampedgesolution.com',
    logo_url: map.logo_url || './assets/ampedge-logo.png',
    currency_symbol: map.currency_symbol || '₹',
    require_2fa: map.require_2fa === 'true',
    require_email_otp: map.require_email_otp !== 'false',
    emailjs_config: map.emailjs_config
      ? JSON.parse(map.emailjs_config)
      : { service_id: '', template_id: '', public_key: '' },
    custom_fields: map.custom_fields ? JSON.parse(map.custom_fields) : [],
    deal_stages: map.deal_stages ? JSON.parse(map.deal_stages) : DEAL_STAGES,
  };
}

async function handleSettingsRoutes(ctx) {
  const { req, res, db, pathname, method, user } = ctx;

  if (pathname === '/api/settings' && method === 'GET') {
    const settings = readSettingsMap(db);
    if (!user) {
      // Public branding only for login view
      return sendJson(res, 200, {
        company_name: settings.company_name,
        crm_title: settings.crm_title,
        logo_url: settings.logo_url,
      });
    }
    return sendJson(res, 200, { settings });
  }

  if (pathname === '/api/settings' && method === 'PATCH') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const body = await readJsonBody(req);
    const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    if (body.company_name !== undefined) {
      upsert.run('company_name', cleanStr(body.company_name, 140) || 'AmpEdge Solution');
    }
    if (body.crm_title !== undefined) {
      upsert.run('crm_title', cleanStr(body.crm_title, 80) || 'AmpEdge CRM');
    }
    if (body.subdomain_url !== undefined) {
      const safeSub = sanitizeSafeUrl(body.subdomain_url, false);
      if (body.subdomain_url && !safeSub) {
        return sendError(res, 400, 'Subdomain URL must start with http:// or https://');
      }
      upsert.run('subdomain_url', cleanStr(safeSub, 240));
    }
    if (body.logo_url !== undefined) {
      const safeLogo = sanitizeSafeUrl(body.logo_url, true);
      if (body.logo_url && !safeLogo) {
        return sendError(res, 400, 'Logo URL must be a relative /assets path or http(s) URL');
      }
      upsert.run('logo_url', cleanStr(safeLogo, 300));
    }
    if (body.currency_symbol !== undefined) {
      upsert.run('currency_symbol', cleanStr(body.currency_symbol, 8) || '₹');
    }
    if (body.require_2fa !== undefined) {
      upsert.run('require_2fa', body.require_2fa ? 'true' : 'false');
    }
    if (body.require_email_otp !== undefined) {
      upsert.run('require_email_otp', body.require_email_otp ? 'true' : 'false');
    }
    if (body.emailjs_config && typeof body.emailjs_config === 'object') {
      const cfg = {
        service_id: cleanStr(body.emailjs_config.service_id || '', 80),
        template_id: cleanStr(body.emailjs_config.template_id || '', 80),
        public_key: cleanStr(body.emailjs_config.public_key || '', 120),
      };
      upsert.run('emailjs_config', JSON.stringify(cfg));
    }
    if (Array.isArray(body.custom_fields)) {
      const sanitizedFields = body.custom_fields
        .filter((f) => f && f.entity && f.label)
        .slice(0, 40)
        .map((f) => ({
          entity: ['leads', 'deals', 'contacts', 'accounts'].includes(f.entity) ? f.entity : 'leads',
          key: cleanStr(f.key || f.label.toLowerCase().replace(/[^a-z0-9]+/g, '_'), 40),
          label: cleanStr(f.label, 60),
          type: ['text', 'number', 'date'].includes(f.type) ? f.type : 'text',
        }))
        .filter((f) => f.key);
      upsert.run('custom_fields', JSON.stringify(sanitizedFields));
    }
    if (Array.isArray(body.deal_stages) && body.deal_stages.length >= 2) {
      const sanitizedStages = body.deal_stages
        .filter((s) => s && s.key && s.label)
        .slice(0, 12)
        .map((s) => ({
          key: cleanStr(s.key, 40),
          label: cleanStr(s.label, 50),
          probability: Math.min(100, Math.max(0, Number(s.probability || 0))),
          color: /^#[0-9a-fA-F]{6}$/.test(String(s.color || '')) ? s.color : '#1351d8',
        }));
      if (sanitizedStages.length >= 2) {
        upsert.run('deal_stages', JSON.stringify(sanitizedStages));
      }
    }
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'SETTINGS_UPDATED',
      ip: getClientIp(req, ctx.config.trustProxy),
      detail: 'Updated workspace configuration or security policies.',
    });
    return sendJson(res, 200, { settings: readSettingsMap(db) });
  }

  const exportMatch = pathname.match(/^\/api\/export\/([a-z]+)$/);
  if (exportMatch && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const entity = exportMatch[1];
    const cfg = EXPORTABLE_ENTITIES[entity];
    if (!cfg) return sendError(res, 404, 'Unsupported export entity');

    const rows = db.prepare(cfg.sql).all();
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'CSV_EXPORT',
      ip: getClientIp(req, ctx.config.trustProxy),
      detail: `Exported ${rows.length} rows from ${entity}.`,
    });
    const csv = rowsToCsv(rows, cfg.cols);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${entity}-export.csv"`,
      'Cache-Control': 'no-store',
    });
    res.end(csv);
    return true;
  }

  return false;
}

module.exports = { handleSettingsRoutes, readSettingsMap };
