const { DEAL_STAGES } = require('../db');
const { sendJson, sendError, readJsonBody, cleanStr, toInt, toFloat } = require('../utils');

const STAGE_PROBABILITY = new Map(DEAL_STAGES.map((s) => [s.key, s.probability]));

function logActivity(db, entityType, entityId, type, summary, userId) {
  db.prepare(
    'INSERT INTO activities (entity_type, entity_id, type, summary, created_by) VALUES (?, ?, ?, ?, ?)'
  ).run(entityType, entityId, type, summary, userId || null);
}

function serializeCustomFields(body, existing) {
  let base = {};
  try {
    base = existing?.custom_fields_json ? JSON.parse(existing.custom_fields_json) : {};
  } catch {
    base = {};
  }
  if (body.custom_fields && typeof body.custom_fields === 'object') {
    for (const [k, v] of Object.entries(body.custom_fields)) {
      base[cleanStr(k, 40)] = cleanStr(v, 300);
    }
  }
  for (const [k, v] of Object.entries(body)) {
    if (k.startsWith('cf_')) {
      base[cleanStr(k.slice(3), 40)] = cleanStr(v, 300);
    }
  }
  return JSON.stringify(base);
}

const ENTITY_CONFIG = {
  leads: {
    singular: 'lead',
    listSql: `
      SELECT l.*, u.name AS owner_name
      FROM leads l
      LEFT JOIN users u ON u.id = l.owner_id
      ORDER BY l.updated_at DESC, l.id DESC
    `,
    getSql: `
      SELECT l.*, u.name AS owner_name
      FROM leads l
      LEFT JOIN users u ON u.id = l.owner_id
      WHERE l.id = ?
    `,
    searchColumns: ['l.name', 'l.company', 'l.email', 'l.phone'],
    fields: (body, existing, user) => ({
      name: cleanStr(body.name ?? existing?.name, 160),
      company: cleanStr(body.company ?? existing?.company, 160),
      email: cleanStr(body.email ?? existing?.email, 200),
      phone: cleanStr(body.phone ?? existing?.phone, 60),
      source: cleanStr(body.source ?? existing?.source ?? 'Website', 80),
      status: cleanStr(body.status ?? existing?.status ?? 'New', 40),
      score: Math.min(100, Math.max(0, toInt(body.score ?? existing?.score, 50))),
      estimated_value: Math.max(0, toFloat(body.estimated_value ?? existing?.estimated_value, 0)),
      notes: cleanStr(body.notes ?? existing?.notes, 2000),
      owner_id: toInt(body.owner_id ?? existing?.owner_id, user.id),
      custom_fields_json: serializeCustomFields(body, existing),
    }),
    validate: (data) => (!data.name ? 'Lead name is required' : null),
  },
  accounts: {
    singular: 'account',
    listSql: `
      SELECT a.*, u.name AS owner_name,
        (SELECT COUNT(*) FROM contacts c WHERE c.account_id = a.id) AS contact_count,
        (SELECT COUNT(*) FROM deals d WHERE d.account_id = a.id) AS deal_count
      FROM accounts a
      LEFT JOIN users u ON u.id = a.owner_id
      ORDER BY a.updated_at DESC, a.id DESC
    `,
    getSql: `
      SELECT a.*, u.name AS owner_name
      FROM accounts a
      LEFT JOIN users u ON u.id = a.owner_id
      WHERE a.id = ?
    `,
    searchColumns: ['a.name', 'a.industry', 'a.website'],
    fields: (body, existing, user) => ({
      name: cleanStr(body.name ?? existing?.name, 180),
      industry: cleanStr(body.industry ?? existing?.industry, 120),
      website: cleanStr(body.website ?? existing?.website, 240),
      phone: cleanStr(body.phone ?? existing?.phone, 60),
      employees: Math.max(0, toInt(body.employees ?? existing?.employees, 0)),
      annual_revenue: Math.max(0, toFloat(body.annual_revenue ?? existing?.annual_revenue, 0)),
      address: cleanStr(body.address ?? existing?.address, 300),
      notes: cleanStr(body.notes ?? existing?.notes, 2000),
      owner_id: toInt(body.owner_id ?? existing?.owner_id, user.id),
      custom_fields_json: serializeCustomFields(body, existing),
    }),
    validate: (data) => (!data.name ? 'Account name is required' : null),
  },
  contacts: {
    singular: 'contact',
    listSql: `
      SELECT c.*, a.name AS account_name, u.name AS owner_name
      FROM contacts c
      LEFT JOIN accounts a ON a.id = c.account_id
      LEFT JOIN users u ON u.id = c.owner_id
      ORDER BY c.updated_at DESC, c.id DESC
    `,
    getSql: `
      SELECT c.*, a.name AS account_name, u.name AS owner_name
      FROM contacts c
      LEFT JOIN accounts a ON a.id = c.account_id
      LEFT JOIN users u ON u.id = c.owner_id
      WHERE c.id = ?
    `,
    searchColumns: ['c.first_name', 'c.last_name', 'c.email', 'c.phone', 'c.title'],
    fields: (body, existing, user) => ({
      first_name: cleanStr(body.first_name ?? existing?.first_name, 100),
      last_name: cleanStr(body.last_name ?? existing?.last_name, 100),
      email: cleanStr(body.email ?? existing?.email, 200),
      phone: cleanStr(body.phone ?? existing?.phone, 60),
      title: cleanStr(body.title ?? existing?.title, 120),
      account_id: toInt(body.account_id ?? existing?.account_id, null),
      lifecycle_stage: cleanStr(body.lifecycle_stage ?? existing?.lifecycle_stage ?? 'Customer', 60),
      notes: cleanStr(body.notes ?? existing?.notes, 2000),
      owner_id: toInt(body.owner_id ?? existing?.owner_id, user.id),
      custom_fields_json: serializeCustomFields(body, existing),
    }),
    validate: (data) => (!data.first_name ? 'First name is required' : null),
  },
  deals: {
    singular: 'deal',
    listSql: `
      SELECT d.*, a.name AS account_name,
        trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) AS contact_name,
        u.name AS owner_name
      FROM deals d
      LEFT JOIN accounts a ON a.id = d.account_id
      LEFT JOIN contacts c ON c.id = d.contact_id
      LEFT JOIN users u ON u.id = d.owner_id
      ORDER BY d.updated_at DESC, d.id DESC
    `,
    getSql: `
      SELECT d.*, a.name AS account_name,
        trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) AS contact_name,
        u.name AS owner_name
      FROM deals d
      LEFT JOIN accounts a ON a.id = d.account_id
      LEFT JOIN contacts c ON c.id = d.contact_id
      LEFT JOIN users u ON u.id = d.owner_id
      WHERE d.id = ?
    `,
    searchColumns: ['d.title', 'd.stage', 'a.name'],
    fields: (body, existing, user) => {
      const stage = cleanStr(body.stage ?? existing?.stage ?? 'Discovery', 60);
      const stageChanged = existing && body.stage && body.stage !== existing.stage;
      const defaultProb = STAGE_PROBABILITY.has(stage) ? STAGE_PROBABILITY.get(stage) : 20;
      const probability =
        body.probability !== undefined
          ? Math.min(100, Math.max(0, toInt(body.probability, defaultProb)))
          : stageChanged || !existing
            ? defaultProb
            : existing.probability;

      return {
        title: cleanStr(body.title ?? existing?.title, 200),
        account_id: toInt(body.account_id ?? existing?.account_id, null),
        contact_id: toInt(body.contact_id ?? existing?.contact_id, null),
        stage,
        value: Math.max(0, toFloat(body.value ?? existing?.value, 0)),
        probability,
        expected_close_date: cleanStr(body.expected_close_date ?? existing?.expected_close_date, 30),
        notes: cleanStr(body.notes ?? existing?.notes, 2000),
        owner_id: toInt(body.owner_id ?? existing?.owner_id, user.id),
        custom_fields_json: serializeCustomFields(body, existing),
      };
    },
    validate: (data) => (!data.title ? 'Deal title is required' : null),
  },
  tasks: {
    singular: 'task',
    listSql: `
      SELECT t.*, u.name AS assignee_name, cu.name AS creator_name
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assigned_to
      LEFT JOIN users cu ON cu.id = t.created_by
      ORDER BY CASE WHEN t.status = 'Done' THEN 1 ELSE 0 END ASC,
               CASE WHEN t.due_date = '' THEN '9999-12-31' ELSE t.due_date END ASC,
               t.id DESC
    `,
    getSql: `
      SELECT t.*, u.name AS assignee_name
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assigned_to
      WHERE t.id = ?
    `,
    searchColumns: ['t.title', 't.notes'],
    fields: (body, existing, user) => ({
      title: cleanStr(body.title ?? existing?.title, 200),
      due_date: cleanStr(body.due_date ?? existing?.due_date, 30),
      priority: ['Low', 'Medium', 'High'].includes(body.priority)
        ? body.priority
        : existing?.priority || 'Medium',
      status: ['Open', 'In Progress', 'Done'].includes(body.status)
        ? body.status
        : existing?.status || 'Open',
      entity_type: cleanStr(body.entity_type ?? existing?.entity_type, 30),
      entity_id: toInt(body.entity_id ?? existing?.entity_id, null),
      assigned_to: toInt(body.assigned_to ?? existing?.assigned_to, user.id),
      created_by: existing ? existing.created_by : user.id,
      notes: cleanStr(body.notes ?? existing?.notes, 2000),
    }),
    validate: (data) => (!data.title ? 'Task title is required' : null),
  },
  tickets: {
    singular: 'ticket',
    listSql: `
      SELECT tk.*, a.name AS account_name,
        trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) AS contact_name,
        u.name AS assignee_name
      FROM tickets tk
      LEFT JOIN accounts a ON a.id = tk.account_id
      LEFT JOIN contacts c ON c.id = tk.contact_id
      LEFT JOIN users u ON u.id = tk.assigned_to
      ORDER BY tk.updated_at DESC, tk.id DESC
    `,
    getSql: `
      SELECT tk.*, a.name AS account_name,
        trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) AS contact_name,
        u.name AS assignee_name
      FROM tickets tk
      LEFT JOIN accounts a ON a.id = tk.account_id
      LEFT JOIN contacts c ON c.id = tk.contact_id
      LEFT JOIN users u ON u.id = tk.assigned_to
      WHERE tk.id = ?
    `,
    searchColumns: ['tk.subject', 'tk.category', 'a.name'],
    fields: (body, existing, user) => ({
      subject: cleanStr(body.subject ?? existing?.subject, 200),
      account_id: toInt(body.account_id ?? existing?.account_id, null),
      contact_id: toInt(body.contact_id ?? existing?.contact_id, null),
      priority: ['Low', 'Medium', 'High', 'Urgent'].includes(body.priority)
        ? body.priority
        : existing?.priority || 'Medium',
      status: ['Open', 'In Progress', 'Waiting on Customer', 'Resolved'].includes(body.status)
        ? body.status
        : existing?.status || 'Open',
      category: cleanStr(body.category ?? existing?.category ?? 'Support', 80),
      assigned_to: toInt(body.assigned_to ?? existing?.assigned_to, user.id),
      description: cleanStr(body.description ?? existing?.description, 4000),
    }),
    validate: (data) => (!data.subject ? 'Ticket subject is required' : null),
  },
};

function buildInsertSql(table, data) {
  const cols = Object.keys(data);
  const placeholders = cols.map(() => '?').join(', ');
  return {
    sql: `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
    values: cols.map((c) => data[c]),
  };
}

function buildUpdateSql(table, data, id) {
  const cols = Object.keys(data);
  const sets = cols.map((c) => `${c} = ?`).join(', ');
  return {
    sql: `UPDATE ${table} SET ${sets}, updated_at = datetime('now') WHERE id = ?`,
    values: [...cols.map((c) => data[c]), id],
  };
}

async function handleEntityRoutes(ctx) {
  const { req, res, db, pathname, method, user, url } = ctx;

  const isEntityPath =
    pathname.startsWith('/api/leads') ||
    pathname.startsWith('/api/accounts') ||
    pathname.startsWith('/api/contacts') ||
    pathname.startsWith('/api/deals') ||
    pathname.startsWith('/api/tasks') ||
    pathname.startsWith('/api/tickets') ||
    pathname.startsWith('/api/activities');

  if (!isEntityPath) return false;
  if (!user) return sendError(res, 401, 'Not authenticated');

  // Lead conversion workflow (Salesforce / Zoho style)
  const convertMatch = pathname.match(/^\/api\/leads\/(\d+)\/convert$/);
  if (convertMatch && method === 'POST') {
    const leadId = toInt(convertMatch[1]);
    const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
    if (!lead) return sendError(res, 404, 'Lead not found');
    if (lead.status === 'Converted') {
      return sendError(res, 400, 'Lead is already converted');
    }

    const body = await readJsonBody(req);
    const dealTitle = cleanStr(body.deal_title, 200) || `${lead.company || lead.name} Deal`;
    const dealValue = toFloat(body.deal_value, lead.estimated_value || 0);
    const dealStage = STAGE_PROBABILITY.has(body.stage) ? body.stage : 'Qualification';

    let accountId = null;
    const companyName = lead.company || `${lead.name} Account`;
    const existingAcc = db
      .prepare('SELECT id FROM accounts WHERE lower(name) = lower(?)')
      .get(companyName);
    if (existingAcc) {
      accountId = existingAcc.id;
    } else {
      accountId = db
        .prepare('INSERT INTO accounts (name, phone, notes, owner_id) VALUES (?, ?, ?, ?)')
        .run(companyName, lead.phone, lead.notes, lead.owner_id || user.id).lastInsertRowid;
    }

    const nameParts = lead.name.trim().split(/\s+/);
    const firstName = nameParts[0] || lead.name;
    const lastName = nameParts.slice(1).join(' ');
    const contactId = db
      .prepare(
        'INSERT INTO contacts (first_name, last_name, email, phone, account_id, lifecycle_stage, notes, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        firstName,
        lastName,
        lead.email,
        lead.phone,
        accountId,
        'Opportunity',
        lead.notes,
        lead.owner_id || user.id
      ).lastInsertRowid;

    const dealId = db
      .prepare(
        'INSERT INTO deals (title, account_id, contact_id, stage, value, probability, notes, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        dealTitle,
        accountId,
        contactId,
        dealStage,
        dealValue,
        STAGE_PROBABILITY.get(dealStage) || 35,
        lead.notes,
        lead.owner_id || user.id
      ).lastInsertRowid;

    db.prepare(
      `UPDATE leads
       SET status = 'Converted',
           converted_account_id = ?,
           converted_contact_id = ?,
           converted_deal_id = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(accountId, contactId, dealId, leadId);

    logActivity(
      db,
      'lead',
      leadId,
      'system',
      `Converted lead into Account #${accountId}, Contact #${contactId}, and Deal #${dealId}.`,
      user.id
    );
    logActivity(
      db,
      'deal',
      dealId,
      'system',
      `Created from converted lead "${lead.name}".`,
      user.id
    );

    return sendJson(res, 200, {
      account_id: Number(accountId),
      contact_id: Number(contactId),
      deal_id: Number(dealId),
    });
  }

  // Activity timeline endpoints
  if (pathname === '/api/activities' && method === 'GET') {
    const entityType = cleanStr(url.searchParams.get('entity_type') || '', 30);
    const entityId = toInt(url.searchParams.get('entity_id'));
    if (!entityType || !entityId) {
      return sendError(res, 400, 'entity_type and entity_id are required');
    }
    const items = db
      .prepare(`
        SELECT a.*, u.name AS author_name, u.avatar_color AS author_color
        FROM activities a
        LEFT JOIN users u ON u.id = a.created_by
        WHERE a.entity_type = ? AND a.entity_id = ?
        ORDER BY a.created_at DESC, a.id DESC
      `)
      .all(entityType, entityId);
    return sendJson(res, 200, { items });
  }

  if (pathname === '/api/activities' && method === 'POST') {
    const body = await readJsonBody(req);
    const entityType = cleanStr(body.entity_type, 30);
    const entityId = toInt(body.entity_id);
    const type = ['note', 'call', 'email', 'meeting', 'system'].includes(body.type)
      ? body.type
      : 'note';
    const summary = cleanStr(body.summary, 1500);
    if (!entityType || !entityId || !summary) {
      return sendError(res, 400, 'entity_type, entity_id, and summary are required');
    }

    const result = db
      .prepare(
        'INSERT INTO activities (entity_type, entity_id, type, summary, created_by) VALUES (?, ?, ?, ?, ?)'
      )
      .run(entityType, entityId, type, summary, user.id);

    const item = db
      .prepare(`
        SELECT a.*, u.name AS author_name, u.avatar_color AS author_color
        FROM activities a
        LEFT JOIN users u ON u.id = a.created_by
        WHERE a.id = ?
      `)
      .get(result.lastInsertRowid);
    return sendJson(res, 201, { item });
  }

  // Generic CRUD for leads, accounts, contacts, deals, tasks, tickets
  const match = pathname.match(/^\/api\/(leads|accounts|contacts|deals|tasks|tickets)(?:\/(\d+))?$/);
  if (!match) return false;

  const table = match[1];
  const recordId = match[2] ? toInt(match[2]) : null;
  const cfg = ENTITY_CONFIG[table];

  if (!recordId && method === 'GET') {
    const q = cleanStr(url.searchParams.get('q') || '', 120);
    let items = db.prepare(cfg.listSql).all();
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter((row) =>
        Object.values(row).some(
          (val) => val !== null && val !== undefined && String(val).toLowerCase().includes(needle)
        )
      );
    }
    return sendJson(res, 200, { items });
  }

  if (recordId && method === 'GET') {
    const item = db.prepare(cfg.getSql).get(recordId);
    if (!item) return sendError(res, 404, `${cfg.singular} not found`);
    const activities = db
      .prepare(`
        SELECT a.*, u.name AS author_name, u.avatar_color AS author_color
        FROM activities a
        LEFT JOIN users u ON u.id = a.created_by
        WHERE a.entity_type = ? AND a.entity_id = ?
        ORDER BY a.created_at DESC, a.id DESC
      `)
      .all(cfg.singular, recordId);
    return sendJson(res, 200, { item, activities });
  }

  if (!recordId && method === 'POST') {
    const body = await readJsonBody(req);
    const data = cfg.fields(body, null, user);
    const err = cfg.validate(data);
    if (err) return sendError(res, 400, err);

    const { sql, values } = buildInsertSql(table, data);
    const result = db.prepare(sql).run(...values);
    const newId = Number(result.lastInsertRowid);
    logActivity(db, cfg.singular, newId, 'system', `Created ${cfg.singular}.`, user.id);

    const item = db.prepare(cfg.getSql).get(newId);
    return sendJson(res, 201, { item });
  }

  if (recordId && (method === 'PATCH' || method === 'PUT')) {
    const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(recordId);
    if (!existing) return sendError(res, 404, `${cfg.singular} not found`);

    const body = await readJsonBody(req);
    const data = cfg.fields(body, existing, user);
    const err = cfg.validate(data);
    if (err) return sendError(res, 400, err);

    const { sql, values } = buildUpdateSql(table, data, recordId);
    db.prepare(sql).run(...values);

    if (table === 'deals' && existing.stage !== data.stage) {
      logActivity(
        db,
        'deal',
        recordId,
        'system',
        `Moved stage from "${existing.stage}" to "${data.stage}".`,
        user.id
      );
    }

    const item = db.prepare(cfg.getSql).get(recordId);
    return sendJson(res, 200, { item });
  }

  if (recordId && method === 'DELETE') {
    const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(recordId);
    if (!existing) return sendError(res, 404, `${cfg.singular} not found`);
    if (user.role === 'rep' && existing.owner_id && existing.owner_id !== user.id) {
      return sendError(res, 403, 'Only admins, managers, or the owner can delete records');
    }
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(recordId);
    db.prepare('DELETE FROM activities WHERE entity_type = ? AND entity_id = ?').run(
      cfg.singular,
      recordId
    );
    return sendJson(res, 200, { ok: true });
  }

  return false;
}

module.exports = { handleEntityRoutes };
