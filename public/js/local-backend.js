// Browser-local fallback store used only when hosted on static-only GitHub Pages (*.github.io).
// When running on the Node.js + SQLite server, api.js talks directly to the real backend APIs.

const STORAGE_KEY = 'ampedge_crm_static_v4';
const ADMIN_HASH =
  '120000:4fc5aa755a9f5a8b07f5b82311bb2f58:23cd6e214df62e9afa2933785a9fe91538c37a5ca01b039a0bdff0819588ec0d';

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPbkdf2Browser(password) {
  const saltHex = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 120000, hash: 'SHA-256' },
    key,
    256
  );
  return `120000:${saltHex}:${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPbkdf2Browser(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3) return false;
  const iterations = Number(parts[0]);
  const enc = new TextEncoder();
  const salt = enc.encode(parts[1]);
  const expected = hexToBytes(parts[2]);
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    expected.length * 8
  );
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

function sanitizePublicUser(u) {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return rest;
}

const DEFAULT_STAGES = [
  { key: 'Discovery', label: 'Discovery', probability: 15, color: '#6366f1' },
  { key: 'Qualification', label: 'Qualification', probability: 35, color: '#0ea5e9' },
  { key: 'Proposal', label: 'Proposal Sent', probability: 60, color: '#f59e0b' },
  { key: 'Negotiation', label: 'Negotiation', probability: 80, color: '#8b5cf6' },
  { key: 'Closed Won', label: 'Closed Won', probability: 100, color: '#10b981' },
  { key: 'Closed Lost', label: 'Closed Lost', probability: 0, color: '#ef4444' },
];

function createSeedStore() {
  return {
    currentUserId: null,
    settings: {
      company_name: 'AmpEdge Solution',
      crm_title: 'AmpEdge CRM',
      subdomain_url: 'https://ampedge4498.github.io/AmpEdge-CRM/',
      logo_url: './assets/ampedge-logo.png',
      currency_symbol: '₹',
      require_2fa: false,
      require_email_otp: true,
      emailjs_config: { service_id: '', template_id: '', public_key: '' },
      custom_fields: [],
      deal_stages: DEFAULT_STAGES,
    },
    users: [
      {
        id: 1,
        name: 'AmpEdge Admin',
        email: 'ampedge.info@gmail.com',
        password_hash: ADMIN_HASH,
        role: 'admin',
        avatar_color: '#1351d8',
        is_active: true,
        totp_enabled: false,
      },
    ],
    accounts: [
      { id: 1, name: 'Meridian Logistics Ltd.', industry: 'Supply Chain & Freight', website: 'https://meridianlogistics.example.com', phone: '+91 22 4890 1120', employees: 240, annual_revenue: 18500000, address: 'Andheri East, Mumbai, MH', notes: 'Enterprise fleet tracking client.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-01', updated_at: '2026-12-07' },
      { id: 2, name: 'Kaveri Precision Tech', industry: 'Industrial Manufacturing', website: 'https://kaveriprecision.example.com', phone: '+91 80 4122 8900', employees: 120, annual_revenue: 9200000, address: 'Peenya, Bengaluru, KA', notes: 'Evaluating multi-plant CRM.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-02', updated_at: '2026-12-07' },
      { id: 3, name: 'Solstice Retail Group', industry: 'Omnichannel Retail', website: 'https://solsticeretail.example.com', phone: '+91 11 4099 7721', employees: 380, annual_revenue: 24000000, address: 'Cyber City, Gurugram, HR', notes: 'B2B wholesale pipeline.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-03', updated_at: '2026-12-07' },
    ],
    contacts: [
      { id: 1, first_name: 'Vikram', last_name: 'Desai', email: 'vikram.desai@meridianlogistics.example.com', phone: '+91 98201 55410', title: 'VP Operations', account_id: 1, account_name: 'Meridian Logistics Ltd.', lifecycle_stage: 'Customer', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-01', updated_at: '2026-12-07' },
      { id: 2, first_name: 'Ananya', last_name: 'Iyer', email: 'ananya@kaveriprecision.example.com', phone: '+91 98450 31209', title: 'Head of IT', account_id: 2, account_name: 'Kaveri Precision Tech', lifecycle_stage: 'Opportunity', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-02', updated_at: '2026-12-07' },
      { id: 3, first_name: 'Karan', last_name: 'Malhotra', email: 'karan.m@solsticeretail.example.com', phone: '+91 98110 74421', title: 'Director of Partnerships', account_id: 3, account_name: 'Solstice Retail Group', lifecycle_stage: 'Customer', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-03', updated_at: '2026-12-07' },
    ],
    leads: [
      { id: 1, name: 'Siddharth Joshi', company: 'NovaMed Diagnostics', email: 'siddharth@novamed.example.com', phone: '+91 98230 11223', source: 'Website', status: 'Qualified', score: 86, estimated_value: 540000, notes: 'Wants custom CRM.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-04', updated_at: '2026-12-07' },
      { id: 2, name: 'Meera Krishnan', company: 'GreenGrid Energy', email: 'meera@greengrid.example.com', phone: '+91 97909 44551', source: 'Referral', status: 'Contacted', score: 72, estimated_value: 290000, notes: 'Referred by Kaveri IT.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-05', updated_at: '2026-12-07' },
      { id: 3, name: 'Devansh Gupta', company: 'UrbanCraft Interiors', email: 'devansh@urbancraft.example.com', phone: '+91 99102 66789', source: 'LinkedIn', status: 'New', score: 64, estimated_value: 175000, notes: 'Inbound sales inquiry.', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-06', updated_at: '2026-12-07' },
    ],
    deals: [
      { id: 1, title: 'Meridian Fleet Suite Annual Renewal', account_id: 1, account_name: 'Meridian Logistics Ltd.', contact_id: 1, contact_name: 'Vikram Desai', stage: 'Negotiation', value: 450000, probability: 80, expected_close_date: '2026-12-20', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-01', updated_at: '2026-12-07' },
      { id: 2, title: 'Kaveri Plant-Wide CRM Rollout', account_id: 2, account_name: 'Kaveri Precision Tech', contact_id: 2, contact_name: 'Ananya Iyer', stage: 'Proposal', value: 720000, probability: 60, expected_close_date: '2026-12-28', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-02', updated_at: '2026-12-07' },
      { id: 3, title: 'Solstice B2B Dealer Portal', account_id: 3, account_name: 'Solstice Retail Group', contact_id: 3, contact_name: 'Karan Malhotra', stage: 'Qualification', value: 310000, probability: 35, expected_close_date: '2027-01-15', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-12-03', updated_at: '2026-12-07' },
      { id: 4, title: 'Meridian Warehouse Add-on', account_id: 1, account_name: 'Meridian Logistics Ltd.', contact_id: 1, contact_name: 'Vikram Desai', stage: 'Closed Won', value: 180000, probability: 100, expected_close_date: '2026-11-30', owner_id: 1, owner_name: 'AmpEdge Admin', created_at: '2026-11-20', updated_at: '2026-11-30' },
    ],
    tasks: [
      { id: 1, title: 'Send revised SLA PDF to Vikram', due_date: '2026-12-09', priority: 'High', status: 'Open', entity_type: 'deal', entity_id: 1, assigned_to: 1, assignee_name: 'AmpEdge Admin', created_at: '2026-12-06', updated_at: '2026-12-07' },
      { id: 2, title: 'Technical walkthrough with Ananya', due_date: '2026-12-10', priority: 'High', status: 'In Progress', entity_type: 'deal', entity_id: 2, assigned_to: 1, assignee_name: 'AmpEdge Admin', created_at: '2026-12-06', updated_at: '2026-12-07' },
      { id: 3, title: 'Qualify NovaMed requirements', due_date: '2026-12-11', priority: 'Medium', status: 'Open', entity_type: 'lead', entity_id: 1, assigned_to: 1, assignee_name: 'AmpEdge Admin', created_at: '2026-12-07', updated_at: '2026-12-07' },
    ],
    tickets: [
      { id: 1, subject: 'Configure custom invoice export fields', account_id: 1, account_name: 'Meridian Logistics Ltd.', priority: 'High', status: 'In Progress', category: 'Onboarding', assigned_to: 1, assignee_name: 'AmpEdge Admin', description: 'Include GSTIN column in CSV export.', created_at: '2026-12-06', updated_at: '2026-12-07' },
      { id: 2, subject: 'Add 3 regional sales rep logins', account_id: 3, account_name: 'Solstice Retail Group', priority: 'Medium', status: 'Open', category: 'Access Request', assigned_to: 1, assignee_name: 'AmpEdge Admin', description: 'West zone rep logins.', created_at: '2026-12-07', updated_at: '2026-12-07' },
    ],
    activities: [
      { id: 1, entity_type: 'deal', entity_id: 1, type: 'call', summary: 'Discussed renewal discount structure with Vikram Desai.', author_name: 'AmpEdge Admin', author_color: '#1351d8', created_at: '2026-12-07' },
      { id: 2, entity_type: 'deal', entity_id: 2, type: 'meeting', summary: 'Completed architecture & subdomain hosting demo.', author_name: 'AmpEdge Admin', author_color: '#1351d8', created_at: '2026-12-07' },
      { id: 3, entity_type: 'lead', entity_id: 1, type: 'email', summary: 'Sent product overview deck and pricing tiers.', author_name: 'AmpEdge Admin', author_color: '#1351d8', created_at: '2026-12-07' },
    ],
    auditLogs: [
      { id: 1, event: 'GITHUB_PAGES_MODE', email: 'system', ip_address: 'browser', detail: 'Running in GitHub Pages browser-local preview mode.', created_at: '2026-12-08' },
    ],
  };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  const seed = createSeedStore();
  saveStore(seed);
  return seed;
}

function saveStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function nextId(list) {
  return list.length ? Math.max(...list.map((i) => Number(i.id || 0))) + 1 : 1;
}

export function isStaticPagesHost() {
  return window.location.hostname.endsWith('github.io');
}

function maskEmailAddress(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return email;
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return bytesToHex(new Uint8Array(buf));
}

function randomSixDigitOtp() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

async function dispatchStaticEmailOtp(store, found) {
  const otp = randomSixDigitOtp();
  const challengeToken = bytesToHex(crypto.getRandomValues(new Uint8Array(18)));
  store.pendingOtp = {
    userId: found.id,
    challengeToken,
    otpHash: await sha256Hex(otp),
    attempts: 0,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };

  const ejs = store.settings.emailjs_config || {};
  let emailDelivered = false;
  if (ejs.service_id && ejs.template_id && ejs.public_key) {
    const resp = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: ejs.service_id,
        template_id: ejs.template_id,
        user_id: ejs.public_key,
        template_params: {
          to_email: found.email,
          to_name: found.name,
          otp_code: otp,
          app_name: store.settings.crm_title || 'AmpEdge CRM',
        },
      }),
    });
    if (!resp.ok) {
      throw new Error('Failed to send OTP via EmailJS. Check your EmailJS IDs.');
    }
    emailDelivered = true;
  }

  store.auditLogs.unshift({
    id: nextId(store.auditLogs),
    event: 'EMAIL_OTP_SENT',
    email: found.email,
    ip_address: 'browser',
    detail: emailDelivered
      ? `Sent 6-digit OTP email to ${maskEmailAddress(found.email)} via EmailJS.`
      : 'Generated OTP challenge (EmailJS not yet configured).',
    created_at: new Date().toISOString().slice(0, 10),
  });
  saveStore(store);

  const response = {
    requires_email_otp: true,
    challenge_token: challengeToken,
    masked_email: maskEmailAddress(found.email),
    expires_in_sec: 600,
  };
  if (!emailDelivered) {
    response.preview_otp = otp;
  }
  return response;
}

export async function handleLocalRequest(method, path, body) {
  const store = loadStore();
  const url = new URL(path, 'http://local');
  const pathname = url.pathname;
  const user = store.users.find((u) => u.id === store.currentUserId) || null;

  if (pathname === '/api/auth/login' && method === 'POST') {
    const email = String(body?.email || '').trim().toLowerCase();
    const pass = String(body?.password || '');
    const found = store.users.find((u) => u.email.toLowerCase() === email && u.is_active);
    const ok = found ? await verifyPbkdf2Browser(pass, found.password_hash) : false;
    if (!ok) {
      store.auditLogs.unshift({
        id: nextId(store.auditLogs),
        event: 'LOGIN_FAILED',
        email,
        ip_address: 'browser',
        detail: 'Invalid credentials.',
        created_at: new Date().toISOString().slice(0, 10),
      });
      saveStore(store);
      throw new Error('Invalid email or password');
    }

    if (store.settings.require_email_otp !== false) {
      return dispatchStaticEmailOtp(store, found);
    }

    store.currentUserId = found.id;
    store.auditLogs.unshift({
      id: nextId(store.auditLogs),
      event: 'LOGIN_SUCCESS',
      email: found.email,
      ip_address: 'browser',
      detail: 'Signed in with verified PBKDF2 credentials.',
      created_at: new Date().toISOString().slice(0, 10),
    });
    saveStore(store);
    return { user: sanitizePublicUser(found) };
  }

  if (pathname === '/api/auth/verify-email-otp' && method === 'POST') {
    const pending = store.pendingOtp;
    const otpCode = String(body?.otp_code || '').trim();
    if (!pending || pending.challengeToken !== body?.challenge_token) {
      throw new Error('OTP session expired or invalid. Please sign in again.');
    }
    if (Date.now() > pending.expiresAt) {
      store.pendingOtp = null;
      saveStore(store);
      throw new Error('Email OTP expired. Please request a new code.');
    }
    if (pending.attempts >= 5) {
      store.pendingOtp = null;
      saveStore(store);
      throw new Error('Too many wrong OTP attempts. Please sign in again.');
    }
    const found = store.users.find((u) => u.id === pending.userId && u.is_active);
    if (!found) throw new Error('Account unavailable');

    if ((await sha256Hex(otpCode)) !== pending.otpHash) {
      pending.attempts += 1;
      store.auditLogs.unshift({
        id: nextId(store.auditLogs),
        event: 'EMAIL_OTP_FAILED',
        email: found.email,
        ip_address: 'browser',
        detail: `Invalid email OTP attempt (${pending.attempts}/5).`,
        created_at: new Date().toISOString().slice(0, 10),
      });
      saveStore(store);
      throw new Error('Invalid email verification code');
    }

    store.pendingOtp = null;
    store.currentUserId = found.id;
    store.auditLogs.unshift({
      id: nextId(store.auditLogs),
      event: 'LOGIN_SUCCESS',
      email: found.email,
      ip_address: 'browser',
      detail: 'Authenticated with password + Email OTP.',
      created_at: new Date().toISOString().slice(0, 10),
    });
    saveStore(store);
    return { user: sanitizePublicUser(found) };
  }

  if (pathname === '/api/auth/resend-email-otp' && method === 'POST') {
    const pending = store.pendingOtp;
    if (!pending || pending.challengeToken !== body?.challenge_token) {
      throw new Error('OTP session expired. Please sign in again.');
    }
    const found = store.users.find((u) => u.id === pending.userId && u.is_active);
    if (!found) throw new Error('Account unavailable');
    return dispatchStaticEmailOtp(store, found);
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    if (!user) throw Object.assign(new Error('Not authenticated'), { status: 401 });
    const ok = await verifyPbkdf2Browser(body?.current_password || '', user.password_hash);
    if (!ok) throw new Error('Current password is incorrect');
    user.password_hash = await hashPbkdf2Browser(body?.new_password || '');
    store.auditLogs.unshift({
      id: nextId(store.auditLogs),
      event: 'PASSWORD_CHANGED',
      email: user.email,
      ip_address: 'browser',
      detail: 'Password rotated in browser session.',
      created_at: new Date().toISOString().slice(0, 10),
    });
    saveStore(store);
    return { ok: true, user: sanitizePublicUser(user) };
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    store.currentUserId = null;
    saveStore(store);
    return { ok: true };
  }

  if (pathname === '/api/auth/logout-all' && method === 'POST') {
    store.currentUserId = null;
    saveStore(store);
    return { ok: true };
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) throw Object.assign(new Error('Not authenticated'), { status: 401 });
    return { user: sanitizePublicUser(user) };
  }

  if (pathname === '/api/settings' && method === 'GET') {
    if (!user) {
      return {
        company_name: store.settings.company_name,
        crm_title: store.settings.crm_title,
        logo_url: store.settings.logo_url,
      };
    }
    return { settings: store.settings };
  }

  if (!user) throw Object.assign(new Error('Not authenticated'), { status: 401 });

  if (pathname === '/api/settings' && method === 'PATCH') {
    Object.assign(store.settings, body);
    saveStore(store);
    return { settings: store.settings };
  }

  if (pathname === '/api/users' && method === 'GET') {
    return { items: store.users.map(sanitizePublicUser) };
  }

  if (pathname === '/api/users' && method === 'POST') {
    const newUser = {
      id: nextId(store.users),
      name: body.name,
      email: body.email,
      password_hash: await hashPbkdf2Browser(body.password || ''),
      role: body.role || 'rep',
      avatar_color: '#1351d8',
      is_active: true,
      totp_enabled: false,
    };
    store.users.push(newUser);
    saveStore(store);
    return { item: sanitizePublicUser(newUser) };
  }

  if (pathname === '/api/security/audit-logs' && method === 'GET') {
    return {
      logs: store.auditLogs,
      posture: {
        default_session_secret: false,
        https_configured: true,
        total_active_users: store.users.filter((u) => u.is_active).length,
        users_with_2fa: store.users.filter((u) => u.totp_enabled).length,
      },
    };
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    let openPipelineValue = 0;
    let weightedForecast = 0;
    let wonRevenue = 0;
    let wonCount = 0;
    let lostCount = 0;
    const stages = store.settings.deal_stages.map((s) => ({ ...s, count: 0, value: 0 }));

    for (const d of store.deals) {
      const b = stages.find((s) => s.key === d.stage);
      if (b) {
        b.count += 1;
        b.value += Number(d.value || 0);
      }
      if (d.stage === 'Closed Won') {
        wonRevenue += Number(d.value || 0);
        wonCount += 1;
      } else if (d.stage === 'Closed Lost') {
        lostCount += 1;
      } else {
        openPipelineValue += Number(d.value || 0);
        weightedForecast += Number(d.value || 0) * (Number(d.probability || 0) / 100);
      }
    }
    const closedTotal = wonCount + lostCount;
    return {
      kpis: {
        openPipelineValue,
        weightedForecast: Math.round(weightedForecast),
        wonRevenue,
        winRate: closedTotal ? Math.round((wonCount / closedTotal) * 100) : 0,
        leads: store.leads.filter((l) => l.status !== 'Converted').length,
        accounts: store.accounts.length,
        contacts: store.contacts.length,
        openTasks: store.tasks.filter((t) => t.status !== 'Done').length,
        openTickets: store.tickets.filter((t) => t.status !== 'Resolved').length,
      },
      stages,
      recentActivities: store.activities.slice(0, 10),
      upcomingTasks: store.tasks.filter((t) => t.status !== 'Done').slice(0, 8),
    };
  }

  if (pathname === '/api/search' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const results = [
      ...store.leads.filter((l) => l.name.toLowerCase().includes(q)).map((l) => ({ id: l.id, title: l.name, subtitle: l.company, type: 'lead' })),
      ...store.deals.filter((d) => d.title.toLowerCase().includes(q)).map((d) => ({ id: d.id, title: d.title, subtitle: d.stage, type: 'deal' })),
      ...store.contacts.filter((c) => `${c.first_name} ${c.last_name}`.toLowerCase().includes(q)).map((c) => ({ id: c.id, title: `${c.first_name} ${c.last_name}`, subtitle: c.email, type: 'contact' })),
      ...store.accounts.filter((a) => a.name.toLowerCase().includes(q)).map((a) => ({ id: a.id, title: a.name, subtitle: a.industry, type: 'account' })),
    ].slice(0, 15);
    return { results };
  }

  if (pathname === '/api/activities' && method === 'POST') {
    const item = {
      id: nextId(store.activities),
      entity_type: body.entity_type,
      entity_id: Number(body.entity_id),
      type: body.type || 'note',
      summary: body.summary,
      author_name: user.name,
      author_color: user.avatar_color,
      created_at: new Date().toISOString().slice(0, 10),
    };
    store.activities.unshift(item);
    saveStore(store);
    return { item };
  }

  const convertMatch = pathname.match(/^\/api\/leads\/(\d+)\/convert$/);
  if (convertMatch && method === 'POST') {
    const lead = store.leads.find((l) => l.id === Number(convertMatch[1]));
    if (!lead) throw new Error('Lead not found');
    const acc = { id: nextId(store.accounts), name: lead.company || lead.name, phone: lead.phone, owner_id: user.id, owner_name: user.name, created_at: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString().slice(0, 10) };
    store.accounts.unshift(acc);
    const parts = lead.name.split(/\s+/);
    const con = { id: nextId(store.contacts), first_name: parts[0], last_name: parts.slice(1).join(' '), email: lead.email, phone: lead.phone, account_id: acc.id, account_name: acc.name, lifecycle_stage: 'Opportunity', owner_id: user.id, owner_name: user.name, created_at: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString().slice(0, 10) };
    store.contacts.unshift(con);
    const stageObj = store.settings.deal_stages.find((s) => s.key === body.stage);
    const deal = { id: nextId(store.deals), title: body.deal_title, account_id: acc.id, account_name: acc.name, contact_id: con.id, contact_name: lead.name, stage: body.stage || 'Qualification', value: Number(body.deal_value || 0), probability: stageObj?.probability || 35, owner_id: user.id, owner_name: user.name, created_at: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString().slice(0, 10) };
    store.deals.unshift(deal);
    lead.status = 'Converted';
    saveStore(store);
    return { account_id: acc.id, contact_id: con.id, deal_id: deal.id };
  }

  const entityMatch = pathname.match(/^\/api\/(leads|accounts|contacts|deals|tasks|tickets)(?:\/(\d+))?$/);
  if (entityMatch) {
    const table = entityMatch[1];
    const id = entityMatch[2] ? Number(entityMatch[2]) : null;
    const list = store[table];
    const singular = table.slice(0, -1);

    if (!id && method === 'GET') return { items: list };
    if (id && method === 'GET') {
      const item = list.find((r) => r.id === id);
      if (!item) throw new Error('Record not found');
      const activities = store.activities.filter((a) => a.entity_type === singular && a.entity_id === id);
      return { item, activities };
    }
    if (!id && method === 'POST') {
      const customFields = {};
      for (const [k, v] of Object.entries(body || {})) {
        if (k.startsWith('cf_')) customFields[k.slice(3)] = v;
      }
      const item = {
        ...body,
        id: nextId(list),
        owner_name: user.name,
        assignee_name: user.name,
        custom_fields_json: JSON.stringify(customFields),
        created_at: new Date().toISOString().slice(0, 10),
        updated_at: new Date().toISOString().slice(0, 10),
      };
      if (table === 'deals' && !item.probability) {
        const st = store.settings.deal_stages.find((s) => s.key === item.stage);
        item.probability = st ? st.probability : 20;
      }
      list.unshift(item);
      saveStore(store);
      return { item };
    }
    if (id && (method === 'PATCH' || method === 'PUT')) {
      const idx = list.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error('Record not found');
      const updated = { ...list[idx], ...body, updated_at: new Date().toISOString().slice(0, 10) };
      if (table === 'deals' && body.stage) {
        const st = store.settings.deal_stages.find((s) => s.key === body.stage);
        if (st) updated.probability = st.probability;
      }
      list[idx] = updated;
      saveStore(store);
      return { item: updated };
    }
    if (id && method === 'DELETE') {
      store[table] = list.filter((r) => r.id !== id);
      saveStore(store);
      return { ok: true };
    }
  }

  throw new Error('Endpoint unavailable in static GitHub Pages mode');
}
