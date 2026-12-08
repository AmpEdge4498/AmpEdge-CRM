const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createApp } = require('../server');

async function startTestServer() {
  const { server, db } = createApp({
    rootDir: path.resolve(__dirname, '..'),
    dbPath: ':memory:',
    appUrl: 'http://localhost',
    sessionSecret: 'test-secret-key',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, db, baseUrl };
}

async function apiFetch(baseUrl, pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, text, json };
}

test('PulseCRM full API workflow: auth, leads conversion, kanban stage move, activities, export', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    // 1. Health & static index
    const health = await apiFetch(baseUrl, '/api/health');
    assert.equal(health.res.status, 200);
    assert.equal(health.json.status, 'ok');

    const indexPage = await apiFetch(baseUrl, '/');
    assert.equal(indexPage.res.status, 200);
    assert.match(indexPage.text, /AmpEdge CRM/);

    // 2. Unauthenticated access rejected
    const unauth = await apiFetch(baseUrl, '/api/leads');
    assert.equal(unauth.res.status, 401);

    // 3. Login as seeded admin
    const login = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@company.com', password: 'Admin@123' }),
    });
    assert.equal(login.res.status, 200);
    assert.equal(login.json.user.role, 'admin');
    const rawCookie = login.res.headers.get('set-cookie');
    assert.ok(rawCookie, 'Session cookie must be issued');
    const cookieHeader = rawCookie.split(';')[0];

    const authHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    };

    // 4. Create Lead and convert into Account + Contact + Deal
    const createdLead = await apiFetch(baseUrl, '/api/leads', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Riya Sharma',
        company: 'Horizon BioLabs',
        email: 'riya@horizonbio.example.com',
        phone: '+91 98111 22334',
        source: 'Website',
        status: 'Qualified',
        score: 90,
        estimated_value: 250000,
      }),
    });
    assert.equal(createdLead.res.status, 201);
    const leadId = createdLead.json.item.id;

    const converted = await apiFetch(baseUrl, `/api/leads/${leadId}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        deal_title: 'Horizon BioLabs Annual CRM',
        deal_value: 275000,
        stage: 'Proposal',
      }),
    });
    assert.equal(converted.res.status, 200);
    assert.ok(converted.json.account_id > 0);
    assert.ok(converted.json.contact_id > 0);
    assert.ok(converted.json.deal_id > 0);

    // 5. Move Deal across Kanban stages and verify auto-probability + activity log
    const dealId = converted.json.deal_id;
    const moved = await apiFetch(baseUrl, `/api/deals/${dealId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ stage: 'Negotiation' }),
    });
    assert.equal(moved.res.status, 200);
    assert.equal(moved.json.item.stage, 'Negotiation');
    assert.equal(moved.json.item.probability, 80);

    const dealDetail = await apiFetch(baseUrl, `/api/deals/${dealId}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(dealDetail.res.status, 200);
    assert.ok(
      dealDetail.json.activities.some((a) => a.summary.includes('Negotiation')),
      'Stage change must be recorded in activity timeline'
    );

    // 6. Global search & Dashboard KPIs
    const search = await apiFetch(baseUrl, '/api/search?q=Horizon', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(search.res.status, 200);
    assert.ok(search.json.results.length >= 2);

    const dash = await apiFetch(baseUrl, '/api/dashboard', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(dash.res.status, 200);
    assert.ok(dash.json.kpis.openPipelineValue >= 275000);

    // 7. CSV Export
    const csvRes = await apiFetch(baseUrl, '/api/export/deals', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(csvRes.res.status, 200);
    assert.match(csvRes.text, /Horizon BioLabs Annual CRM/);
  } finally {
    db.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
