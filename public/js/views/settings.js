import { api } from '../api.js';
import { esc, initials, state } from '../state.js';
import { badgeClass } from '../schemas.js';
import { closeModal, openModal, showToast } from '../ui.js';

export async function renderSettings(container, onBrandingUpdated) {
  const [{ settings }, { items: users }] = await Promise.all([
    api.get('/api/settings'),
    api.get('/api/users'),
  ]);
  const isAdmin = state.user.role === 'admin';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Workspace & Subdomain Settings</h1>
        <p class="page-subtitle">Configure company branding, subdomain URL, team access, and CSV backups</p>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Branding & Subdomain Configuration</h3>
          ${isAdmin ? '<span class="badge badge-green">Admin Editable</span>' : '<span class="badge badge-slate">Read Only</span>'}
        </div>
        <div class="card-body">
          <form id="settings-form" class="form-grid">
            <div class="form-field">
              <label class="form-label">CRM Product Title</label>
              <input class="input" name="crm_title" value="${esc(settings.crm_title)}" ${isAdmin ? '' : 'disabled'} />
            </div>
            <div class="form-field">
              <label class="form-label">Company Name</label>
              <input class="input" name="company_name" value="${esc(settings.company_name)}" ${isAdmin ? '' : 'disabled'} />
            </div>
            <div class="form-field">
              <label class="form-label">Hosted Subdomain URL</label>
              <input class="input" name="subdomain_url" value="${esc(settings.subdomain_url)}" ${isAdmin ? '' : 'disabled'} />
            </div>
            <div class="form-field">
              <label class="form-label">Currency Symbol</label>
              <input class="input" name="currency_symbol" value="${esc(settings.currency_symbol)}" ${isAdmin ? '' : 'disabled'} />
            </div>
            <div class="form-field full">
              <label class="form-label">Company Logo URL / Path (e.g. /assets/logo.png)</label>
              <input class="input" name="logo_url" value="${esc(settings.logo_url || '')}" placeholder="/assets/logo.png or https://..." ${isAdmin ? '' : 'disabled'} />
            </div>
            ${
              isAdmin
                ? `<div class="form-field full" style="flex-direction:row;justify-content:flex-end;margin-top:6px">
                    <button type="submit" class="btn btn-primary">Save Workspace Settings</button>
                  </div>`
                : ''
            }
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Data Backup & CSV Exports</h3>
        </div>
        <div class="card-body">
          <p style="margin-top:0;color:var(--text-secondary)">
            Download live CSV snapshots of any CRM module for reporting or external backups.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <a class="btn btn-secondary btn-sm" href="/api/export/leads">Export Leads</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/deals">Export Deals</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/contacts">Export Contacts</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/accounts">Export Accounts</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/tasks">Export Tasks</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/tickets">Export Tickets</a>
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header">
        <h3 class="card-title">Team Members & Role Permissions</h3>
        ${isAdmin ? '<button class="btn btn-primary btn-sm" id="add-user-btn">+ Invite User</button>' : ''}
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Member</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              ${isAdmin ? '<th>Actions</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${users
              .map(
                (u) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    <div class="avatar-circle" style="background:${esc(u.avatar_color)}">${esc(initials(u.name))}</div>
                    <strong>${esc(u.name)}</strong>
                  </div>
                </td>
                <td>${esc(u.email)}</td>
                <td><span class="badge badge-purple" style="text-transform:uppercase">${esc(u.role)}</span></td>
                <td><span class="badge ${u.is_active ? badgeClass('Qualified') : badgeClass('Unqualified')}">${u.is_active ? 'Active' : 'Disabled'}</span></td>
                ${
                  isAdmin
                    ? `<td>
                        <button class="btn btn-secondary btn-sm" data-toggle-user="${u.id}" data-active="${u.is_active ? 1 : 0}">
                          ${u.is_active ? 'Disable' : 'Enable'}
                        </button>
                      </td>`
                    : ''
                }
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (isAdmin) {
    container.querySelector('#settings-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api.patch('/api/settings', Object.fromEntries(fd.entries()));
        state.settings = res.settings;
        showToast('Workspace settings saved');
        if (onBrandingUpdated) await onBrandingUpdated();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    container.querySelector('#add-user-btn').onclick = () => {
      openModal({
        title: 'Add Team Member',
        submitLabel: 'Create User',
        bodyHtml: `
          <div class="form-grid">
            <div class="form-field full">
              <label class="form-label">Full Name</label>
              <input class="input" name="name" required />
            </div>
            <div class="form-field full">
              <label class="form-label">Company Email</label>
              <input class="input" type="email" name="email" required />
            </div>
            <div class="form-field">
              <label class="form-label">Role</label>
              <select class="select" name="role">
                <option value="rep">Sales Rep</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label">Initial Password (min 6 chars)</label>
              <input class="input" type="password" name="password" minlength="6" required />
            </div>
          </div>
        `,
        onSubmit: async (payload) => {
          try {
            await api.post('/api/users', payload);
            showToast('Team member added');
            closeModal();
            await onBrandingUpdated();
            await renderSettings(container, onBrandingUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    };

    container.querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.onclick = async () => {
        const active = btn.dataset.active === '1';
        try {
          await api.patch(`/api/users/${btn.dataset.toggleUser}`, { is_active: !active });
          showToast(active ? 'User disabled' : 'User enabled');
          await renderSettings(container, onBrandingUpdated);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    });
  }
}
