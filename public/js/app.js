import { api } from './api.js?v=3';
import { isStaticPagesHost } from './local-backend.js?v=3';
import { esc, initials, state } from './state.js?v=3';
import { openEntityDrawer, openEntityFormModal, showToast } from './ui.js?v=3';
import { renderDashboard } from './views/dashboard.js?v=3';
import { renderDeals } from './views/deals.js?v=3';
import { renderRecordsView } from './views/records.js?v=3';
import { renderSettings } from './views/settings.js?v=3';

const NAV_ICONS = {
  dashboard: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  leads: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  deals: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
  contacts: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  accounts: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/></svg>',
  tasks: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  tickets: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: NAV_ICONS.dashboard, section: 'Workspace' },
  { id: 'leads', label: 'Leads', icon: NAV_ICONS.leads, section: 'Sales' },
  { id: 'deals', label: 'Deals Pipeline', icon: NAV_ICONS.deals, section: 'Sales' },
  { id: 'contacts', label: 'Contacts', icon: NAV_ICONS.contacts, section: 'Customers' },
  { id: 'accounts', label: 'Accounts', icon: NAV_ICONS.accounts, section: 'Customers' },
  { id: 'tasks', label: 'Tasks', icon: NAV_ICONS.tasks, section: 'Operations' },
  { id: 'tickets', label: 'Support Cases', icon: NAV_ICONS.tickets, section: 'Operations' },
  { id: 'settings', label: 'Settings', icon: NAV_ICONS.settings, section: 'Admin' },
];

const TYPE_TO_VIEW = {
  lead: 'leads',
  deal: 'deals',
  contact: 'contacts',
  account: 'accounts',
  task: 'tasks',
  ticket: 'tickets',
};

async function refreshLookups() {
  const [settingsRes, usersRes, accountsRes, contactsRes] = await Promise.all([
    api.get('/api/settings'),
    api.get('/api/users'),
    api.get('/api/accounts'),
    api.get('/api/contacts'),
  ]);
  state.settings = settingsRes.settings;
  state.users = usersRes.items;
  state.accounts = accountsRes.items;
  state.contacts = contactsRes.items;
  document.title = `${state.settings.crm_title} — ${state.settings.company_name}`;
}

function renderBrandMark(title, logoUrl) {
  if (logoUrl) {
    return `<div class="brand-mark"><img src="${esc(logoUrl)}" alt="${esc(title)}" /></div>`;
  }
  return `<div class="brand-mark">${esc(initials(title))}</div>`;
}

function renderLogin(branding = {}) {
  const app = document.getElementById('app');
  const title = branding.crm_title || 'AmpEdge CRM';
  const company = branding.company_name || 'AmpEdge Solution';

  app.innerHTML = `
    <div class="login-page">
      <div class="login-card">
        <div style="text-align:center;margin-bottom:20px">
          ${
            branding.logo_url
              ? `<img src="${esc(branding.logo_url)}" alt="${esc(company)}" style="max-width:210px;max-height:110px;object-fit:contain;margin-bottom:8px" />`
              : `<div style="display:inline-flex;margin-bottom:8px">${renderBrandMark(title, '')}</div>`
          }
          <h2 style="margin:0;font-size:20px">${esc(title)}</h2>
          <div style="font-size:12px;color:var(--text-muted)">${esc(company)} · Powering the Edge of Tomorrow</div>
        </div>

        <form id="login-form" style="display:flex;flex-direction:column;gap:12px">
          <div class="form-field">
            <label class="form-label">Work Email</label>
            <input class="input" type="email" name="email" placeholder="you@company.com" required />
          </div>
          <div class="form-field">
            <label class="form-label">Password</label>
            <input class="input" type="password" name="password" placeholder="••••••••" required />
          </div>
          <div class="form-field" id="twofa-field" hidden>
            <label class="form-label">2FA Authenticator or Recovery Code</label>
            <input class="input" type="text" name="totp_code" maxlength="12" placeholder="123456 or ABCD-1234" />
          </div>
          <button type="submit" class="btn btn-primary" style="margin-top:4px;padding:10px">Sign In to CRM</button>
        </form>

        <form id="email-otp-form" style="display:none;flex-direction:column;gap:12px">
          <div style="background:var(--primary-soft);border:1px solid #bfdbfe;border-radius:8px;padding:10px 12px;font-size:13px;color:var(--text-primary)">
            We sent a 6-digit verification code to <strong id="otp-masked-email"></strong>. Enter it below to access the CRM.
          </div>
          <div id="otp-preview-notice" hidden style="background:var(--warning-soft);border:1px solid var(--warning);border-radius:8px;padding:10px 12px;font-size:12px;color:#92400e"></div>
          <div class="form-field">
            <label class="form-label">Email Verification OTP (6 digits)</label>
            <input class="input" type="text" name="otp_code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="123456" style="font-size:18px;letter-spacing:4px;text-align:center;font-weight:700" required />
          </div>
          <button type="submit" class="btn btn-primary" style="padding:10px">Verify OTP & Enter CRM</button>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <button type="button" class="btn btn-secondary btn-sm" id="resend-otp-btn">Resend OTP</button>
            <button type="button" class="btn btn-ghost btn-sm" id="back-to-login-btn">← Back</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = app.querySelector('#login-form');
  const otpForm = app.querySelector('#email-otp-form');
  const twofaField = app.querySelector('#twofa-field');
  const maskedEmailEl = app.querySelector('#otp-masked-email');
  const previewNoticeEl = app.querySelector('#otp-preview-notice');
  let activeChallengeToken = '';

  function showEmailOtpStep(res) {
    activeChallengeToken = res.challenge_token;
    maskedEmailEl.textContent = res.masked_email || form.email.value;
    if (res.preview_otp) {
      previewNoticeEl.hidden = false;
      previewNoticeEl.innerHTML = `<strong>Email Delivery Not Connected Yet:</strong> Preview OTP is <code>${esc(res.preview_otp)}</code>. Connect EmailJS (in Settings) or SMTP (<code>.env</code>) for automatic inbox delivery.`;
    } else {
      previewNoticeEl.hidden = true;
      previewNoticeEl.textContent = '';
    }
    form.style.display = 'none';
    otpForm.style.display = 'flex';
    otpForm.otp_code.value = '';
    otpForm.otp_code.focus();
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        email: form.email.value,
        password: form.password.value,
      };
      if (!twofaField.hidden && form.totp_code.value.trim()) {
        payload.totp_code = form.totp_code.value.trim();
      }
      const res = await api.post('/api/auth/login', payload);
      if (res.requires_2fa) {
        twofaField.hidden = false;
        form.totp_code.required = true;
        form.totp_code.focus();
        showToast('Enter your 6-digit authenticator code to continue');
        return;
      }
      if (res.requires_email_otp) {
        showEmailOtpStep(res);
        showToast(res.preview_otp ? 'Email OTP generated (connect EmailJS/SMTP for inbox delivery)' : 'OTP sent to your email');
        return;
      }
      state.user = res.user;
      await refreshLookups();
      renderAppShell();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  otpForm.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/auth/verify-email-otp', {
        challenge_token: activeChallengeToken,
        otp_code: otpForm.otp_code.value.trim(),
      });
      state.user = res.user;
      await refreshLookups();
      renderAppShell();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  app.querySelector('#resend-otp-btn').onclick = async () => {
    try {
      const res = await api.post('/api/auth/resend-email-otp', {
        challenge_token: activeChallengeToken,
      });
      showEmailOtpStep(res);
      showToast('A fresh OTP has been dispatched');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  app.querySelector('#back-to-login-btn').onclick = () => {
    activeChallengeToken = '';
    otpForm.style.display = 'none';
    form.style.display = 'flex';
  };
}

function renderSidebarNav() {
  let lastSection = '';
  return NAV_ITEMS.map((item) => {
    const sectionHtml =
      item.section !== lastSection
        ? `<div class="nav-section-label">${esc(item.section)}</div>`
        : '';
    lastSection = item.section;
    const active = state.currentView === item.id ? 'active' : '';
    return `
      ${sectionHtml}
      <button class="nav-item ${active}" data-nav="${item.id}">
        <span class="nav-icon">${item.icon}</span>
        <span>${esc(item.label)}</span>
      </button>
    `;
  }).join('');
}

async function renderCurrentView() {
  const body = document.getElementById('view-container');
  body.innerHTML = '<div class="empty-state">Loading workspace...</div>';

  // Highlight active nav item
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === state.currentView);
  });

  const navigate = (view) => {
    state.currentView = view;
    document.getElementById('sidebar')?.classList.remove('open');
    renderCurrentView();
  };

  try {
    if (state.currentView === 'dashboard') {
      await renderDashboard(body, navigate);
    } else if (state.currentView === 'deals') {
      await renderDeals(body, refreshLookups);
    } else if (state.currentView === 'settings') {
      await renderSettings(body, async () => {
        await refreshLookups();
        renderAppShell();
      });
    } else {
      await renderRecordsView(state.currentView, body, refreshLookups);
    }
    body.classList.remove('view-enter');
    void body.offsetWidth;
    body.classList.add('view-enter');
  } catch (err) {
    body.innerHTML = `<div class="card"><div class="card-body">Error loading view: ${esc(err.message)}</div></div>`;
  }
}

function renderAppShell() {
  const app = document.getElementById('app');
  const hostDisplay = window.location.host || state.settings.subdomain_url;

  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand">
          ${renderBrandMark(state.settings.crm_title, state.settings.logo_url)}
          <div class="brand-meta">
            <div class="brand-title">${esc(state.settings.crm_title)}</div>
            <div class="brand-company">${esc(state.settings.company_name)}</div>
          </div>
        </div>
        <nav class="sidebar-nav">${renderSidebarNav()}</nav>
        <div class="sidebar-footer">
          <div class="subdomain-pill" title="${esc(state.settings.subdomain_url)}">
            <span class="status-dot"></span>
            <span>${esc(hostDisplay)}</span>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button class="mobile-menu-btn" id="mobile-menu-btn">☰</button>
            <div class="global-search-wrap">
              <span class="search-icon">🔍</span>
              <input class="global-search-input" id="global-search-input" placeholder="Search leads, deals, contacts, accounts, cases (Ctrl+K)..." />
              <div class="search-dropdown" id="search-dropdown" hidden></div>
            </div>
          </div>

          <div class="topbar-actions">
            <select class="select" id="quick-create-select" aria-label="Quick create">
              <option value="">+ Quick Create</option>
              <option value="leads">New Lead</option>
              <option value="deals">New Deal</option>
              <option value="contacts">New Contact</option>
              <option value="accounts">New Account</option>
              <option value="tasks">New Task</option>
              <option value="tickets">New Support Ticket</option>
            </select>

            <div class="user-chip">
              <div class="avatar-circle" style="background:${esc(state.user.avatar_color)}">${esc(initials(state.user.name))}</div>
              <div style="line-height:1.2">
                <div style="font-size:12px;font-weight:600">${esc(state.user.name)}</div>
                <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase">${esc(state.user.role)}</div>
              </div>
            </div>

            <button class="btn btn-secondary btn-sm" id="logout-btn">Logout</button>
          </div>
        </header>

        ${
          state.settings.require_2fa && !state.user.totp_enabled
            ? `<div style="background:var(--warning-soft);border-bottom:1px solid var(--warning);padding:10px 22px;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px;color:#92400e">
                <span><strong>2FA Required by Admin Policy:</strong> Enable two-factor authentication on your account to stay compliant.</span>
                <button class="btn btn-primary btn-sm" id="banner-enable-2fa">Set Up 2FA</button>
              </div>`
            : ''
        }

        <main class="content-body" id="view-container"></main>
      </div>
    </div>
  `;

  app.querySelector('#mobile-menu-btn').onclick = () => {
    app.querySelector('#sidebar').classList.toggle('open');
  };

  const banner2fa = app.querySelector('#banner-enable-2fa');
  if (banner2fa) {
    banner2fa.onclick = () => {
      state.currentView = 'settings';
      renderCurrentView();
    };
  }

  app.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => {
      state.currentView = btn.dataset.nav;
      app.querySelector('#sidebar').classList.remove('open');
      renderCurrentView();
    };
  });

  app.querySelector('#quick-create-select').onchange = (e) => {
    const entity = e.target.value;
    e.target.value = '';
    if (!entity) return;
    openEntityFormModal(entity, null, async () => {
      await refreshLookups();
      state.currentView = entity;
      await renderCurrentView();
    });
  };

  app.querySelector('#logout-btn').onclick = async () => {
    await api.post('/api/auth/logout');
    state.user = null;
    const branding = await api.get('/api/settings');
    renderLogin(branding);
  };

  // Global search
  const searchInput = app.querySelector('#global-search-input');
  const dropdown = app.querySelector('#search-dropdown');
  let searchTimer = null;

  searchInput.oninput = () => {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (!q) {
      dropdown.hidden = true;
      return;
    }
    searchTimer = setTimeout(async () => {
      const { results } = await api.get(`/api/search?q=${encodeURIComponent(q)}`);
      if (!results.length) {
        dropdown.innerHTML = '<div class="search-result-item">No matching records found</div>';
      } else {
        dropdown.innerHTML = results
          .map(
            (r) => `
          <div class="search-result-item" data-res-type="${esc(r.type)}" data-res-id="${r.id}">
            <div>
              <div style="font-weight:600">${esc(r.title)}</div>
              <div style="font-size:12px;color:var(--text-muted)">${esc(r.subtitle || '')}</div>
            </div>
            <span class="badge badge-blue" style="text-transform:uppercase">${esc(r.type)}</span>
          </div>
        `
          )
          .join('');
        dropdown.querySelectorAll('[data-res-id]').forEach((row) => {
          row.onclick = () => {
            dropdown.hidden = true;
            searchInput.value = '';
            const entity = TYPE_TO_VIEW[row.dataset.resType];
            if (entity) {
              openEntityDrawer(entity, row.dataset.resId, renderCurrentView);
            }
          };
        });
      }
      dropdown.hidden = false;
    }, 180);
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search-wrap')) {
      dropdown.hidden = true;
    }
    const exportLink = e.target.closest('a[href^="/api/export/"]');
    if (exportLink && isStaticPagesHost()) {
      e.preventDefault();
      const entity = exportLink.getAttribute('href').split('/').pop();
      api.get(`/api/${entity}`).then(({ items }) => {
        if (!items?.length) return showToast('No rows to export', 'error');
        const cols = Object.keys(items[0]);
        const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const csv = [cols.join(','), ...items.map((r) => cols.map((c) => escCsv(r[c])).join(','))].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${entity}-export.csv`;
        a.click();
        URL.revokeObjectURL(url);
      });
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      searchInput.focus();
    }
  });

  renderCurrentView();
}

async function bootstrap() {
  try {
    const me = await api.get('/api/auth/me');
    state.user = me.user;
    await refreshLookups();
    renderAppShell();
  } catch {
    const branding = await api.get('/api/settings').catch(() => ({}));
    renderLogin(branding);
  }
}

bootstrap();
