const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createApp } = require('../server');
const { computeHotp, decodeBase32 } = require('../src/security');

async function startTestServer() {
  const { server, db } = createApp({
    rootDir: path.resolve(__dirname, '..'),
    dbPath: ':memory:',
    appUrl: 'http://localhost',
    sessionSecret: 'test-secret-key',
    adminEmail: 'testadmin@example.com',
    adminPassword: 'TestAdmin@123!',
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
      body: JSON.stringify({ email: 'testadmin@example.com', password: 'TestAdmin@123!' }),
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

test('Security controls: headers, CSRF, brute-force lockout, token rotation, TOTP 2FA, audit logs', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    // 1. Strict security headers present on root
    const home = await apiFetch(baseUrl, '/');
    assert.equal(home.res.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(home.res.headers.get('content-security-policy') || '', /default-src 'self'/);

    // 2. Cross-origin write rejected when Origin != Host
    const csrfRes = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ email: 'testadmin@example.com', password: 'TestAdmin@123!' }),
    });
    assert.equal(csrfRes.res.status, 403);

    // 3. Brute-force lockout after 5 failed attempts on lockout-test@example.com
    for (let i = 0; i < 5; i++) {
      const fail = await apiFetch(baseUrl, '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'lockout-test@example.com', password: 'WrongPassword!' }),
      });
      assert.equal(fail.res.status, 401);
    }
    const locked = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lockout-test@example.com', password: 'WrongPassword!' }),
    });
    assert.equal(locked.res.status, 429);

    // 4. Admin login + password change invalidates old cookie
    const login = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'testadmin@example.com', password: 'TestAdmin@123!' }),
    });
    assert.equal(login.res.status, 200);
    const oldCookie = login.res.headers.get('set-cookie').split(';')[0];

    const weakPw = await apiFetch(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: oldCookie },
      body: JSON.stringify({ current_password: 'TestAdmin@123!', new_password: 'weak' }),
    });
    assert.equal(weakPw.res.status, 400);

    const changed = await apiFetch(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: oldCookie },
      body: JSON.stringify({ current_password: 'TestAdmin@123!', new_password: 'StrongPass@2026!' }),
    });
    assert.equal(changed.res.status, 200);
    const newCookie = changed.res.headers.get('set-cookie').split(';')[0];

    const staleMe = await apiFetch(baseUrl, '/api/auth/me', {
      headers: { Cookie: oldCookie },
    });
    assert.equal(staleMe.res.status, 401, 'Old session token must be invalidated after password change');

    // 5. Enable TOTP 2FA and require 2FA code on login
    const setup2fa = await apiFetch(baseUrl, '/api/auth/2fa/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: newCookie },
      body: JSON.stringify({}),
    });
    assert.equal(setup2fa.res.status, 200);
    const secret = setup2fa.json.secret;
    const validCode = computeHotp(decodeBase32(secret), Math.floor(Date.now() / 30000));

    const enable2fa = await apiFetch(baseUrl, '/api/auth/2fa/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: newCookie },
      body: JSON.stringify({ code: validCode }),
    });
    assert.equal(enable2fa.res.status, 200);
    assert.equal(enable2fa.json.user.totp_enabled, true);
    assert.equal(enable2fa.json.recovery_codes.length, 8);
    const recoveryCode = enable2fa.json.recovery_codes[0];

    const challenge = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'testadmin@example.com', password: 'StrongPass@2026!' }),
    });
    assert.equal(challenge.res.status, 200);
    assert.equal(challenge.json.requires_2fa, true);

    const login2fa = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'testadmin@example.com',
        password: 'StrongPass@2026!',
        totp_code: validCode,
      }),
    });
    assert.equal(login2fa.res.status, 200);
    assert.equal(login2fa.json.user.totp_enabled, true);

    // One-time recovery code works once and cannot be reused
    const loginRecovery = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'testadmin@example.com',
        password: 'StrongPass@2026!',
        totp_code: recoveryCode,
      }),
    });
    assert.equal(loginRecovery.res.status, 200);

    const reuseRecovery = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'testadmin@example.com',
        password: 'StrongPass@2026!',
        totp_code: recoveryCode,
      }),
    });
    assert.equal(reuseRecovery.res.status, 401);

    // 6. Custom fields + require_2fa settings
    const updSettings = await apiFetch(baseUrl, '/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: newCookie },
      body: JSON.stringify({
        require_2fa: true,
        custom_fields: [{ entity: 'leads', label: 'GSTIN', type: 'text' }],
      }),
    });
    assert.equal(updSettings.res.status, 200);
    assert.equal(updSettings.json.settings.require_2fa, true);
    assert.equal(updSettings.json.settings.custom_fields[0].key, 'gstin');

    const leadWithCustom = await apiFetch(baseUrl, '/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: newCookie },
      body: JSON.stringify({ name: 'Custom Lead', cf_gstin: '27AAACR5055K1Z7' }),
    });
    assert.equal(leadWithCustom.res.status, 201);
    assert.match(leadWithCustom.json.item.custom_fields_json, /27AAACR5055K1Z7/);

    // 7. Audit logs capture security events
    const audit = await apiFetch(baseUrl, '/api/security/audit-logs', {
      headers: { Cookie: newCookie },
    });
    assert.equal(audit.res.status, 200);
    const events = audit.json.logs.map((l) => l.event);
    assert.ok(events.includes('LOGIN_LOCKED'));
    assert.ok(events.includes('PASSWORD_CHANGED'));
    assert.ok(events.includes('2FA_ENABLED'));
    assert.ok(events.includes('2FA_RECOVERY_USED'));
    assert.ok(events.includes('SETTINGS_UPDATED'));
  } finally {
    db.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Email OTP login verification: dispatch, wrong code rejection, resend, verify, and reuse rejection', async () => {
  const sentEmails = [];
  const { server, db } = createApp({
    rootDir: path.resolve(__dirname, '..'),
    dbPath: ':memory:',
    appUrl: 'http://localhost',
    sessionSecret: 'test-secret-key',
    adminEmail: 'otpadmin@example.com',
    adminPassword: 'OtpAdmin@123!',
    emailSender: async (mail) => {
      sentEmails.push(mail);
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Login triggers Email OTP and does not issue session cookie yet
    const login = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'otpadmin@example.com', password: 'OtpAdmin@123!' }),
    });
    assert.equal(login.res.status, 200);
    assert.equal(login.json.requires_email_otp, true);
    assert.equal(login.res.headers.get('set-cookie'), null);
    assert.equal(sentEmails.length, 1);
    const firstOtp = sentEmails[0].otp;
    assert.match(firstOtp, /^\d{6}$/);

    // 2. Wrong OTP rejected
    const wrong = await apiFetch(baseUrl, '/api/auth/verify-email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challenge_token: login.json.challenge_token,
        otp_code: '000000',
      }),
    });
    assert.equal(wrong.res.status, 401);

    // 3. Resend OTP invalidates old OTP and sends a fresh one
    const resend = await apiFetch(baseUrl, '/api/auth/resend-email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge_token: login.json.challenge_token }),
    });
    assert.equal(resend.res.status, 200);
    assert.equal(sentEmails.length, 2);
    const secondOtp = sentEmails[1].otp;

    // 4. Verify fresh OTP grants authenticated session cookie
    const verified = await apiFetch(baseUrl, '/api/auth/verify-email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challenge_token: resend.json.challenge_token,
        otp_code: secondOtp,
      }),
    });
    assert.equal(verified.res.status, 200);
    assert.equal(verified.json.user.email, 'otpadmin@example.com');
    const cookie = verified.res.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);

    const me = await apiFetch(baseUrl, '/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(me.res.status, 200);

    // 5. Reusing consumed OTP fails
    const reuse = await apiFetch(baseUrl, '/api/auth/verify-email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challenge_token: resend.json.challenge_token,
        otp_code: secondOtp,
      }),
    });
    assert.equal(reuse.res.status, 401);
  } finally {
    db.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
