import { api } from './api.js';
import { esc, initials, state } from './state.js';
import { openEntityDrawer, openEntityFormModal, showToast } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderDeals } from './views/deals.js';
import { renderRecordsView } from './views/records.js';
import { renderSettings } from './views/settings.js';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: '📊', section: 'Workspace' },
  { id: 'leads', label: 'Leads', icon: '🎯', section: 'Sales' },
  { id: 'deals', label: 'Deals Pipeline', icon: '💼', section: 'Sales' },
  { id: 'contacts', label: 'Contacts', icon: '👤', section: 'Customers' },
  { id: 'accounts', label: 'Accounts', icon: '🏢', section: 'Customers' },
  { id: 'tasks', label: 'Tasks', icon: '✅', section: 'Operations' },
  { id: 'tickets', label: 'Support Cases', icon: '🎫', section: 'Operations' },
  { id: 'settings', label: 'Settings', icon: '⚙️', section: 'Admin' },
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
            <input class="input" type="email" name="email" placeholder="admin@company.com" required />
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

        <div class="demo-box">
          <div style="font-size:12px;color:var(--text-muted)">Quick Demo Logins (seeded accounts):</div>
          <div class="demo-btn-row">
            <button type="button" class="btn btn-secondary btn-sm" data-demo="admin@company.com|Admin@123">Admin</button>
            <button type="button" class="btn btn-secondary btn-sm" data-demo="manager@company.com|Manager@123">Manager</button>
            <button type="button" class="btn btn-secondary btn-sm" data-demo="rep@company.com|Rep@123">Sales Rep</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const form = app.querySelector('#login-form');
  const twofaField = app.querySelector('#twofa-field');
  app.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.onclick = () => {
      const [email, pass] = btn.dataset.demo.split('|');
      form.email.value = email;
      form.password.value = pass;
      form.requestSubmit();
    };
  });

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
        showToast('Enter your 6-digit authenticator code to finish signing in');
        return;
      }
      state.user = res.user;
      await refreshLookups();
      renderAppShell();
    } catch (err) {
      showToast(err.message, 'error');
    }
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
