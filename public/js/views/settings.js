import { api } from '../api.js?v=3';
import { esc, initials, state } from '../state.js?v=3';
import { badgeClass } from '../schemas.js?v=3';
import { closeModal, openModal, showToast } from '../ui.js?v=3';

export async function renderSettings(container, onBrandingUpdated) {
  const isAdmin = state.user.role === 'admin';
  const [{ settings }, { items: users }, auditData] = await Promise.all([
    api.get('/api/settings'),
    api.get('/api/users'),
    isAdmin ? api.get('/api/security/audit-logs') : Promise.resolve(null),
  ]);

  const customFields = settings.custom_fields || [];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Workspace, Security & Subdomain Settings</h1>
        <p class="page-subtitle">Manage AmpEdge Solution branding, 2FA security, custom fields, team permissions, and audit logs</p>
      </div>
    </div>

    ${
      auditData?.posture?.default_session_secret
        ? `<div class="card" style="border-color:var(--warning);background:var(--warning-soft);margin-bottom:16px">
            <div class="card-body" style="padding:12px 16px;color:#92400e">
              <strong>Security Reminder:</strong> Set a strong random <code>SESSION_SECRET</code> in your <code>.env</code> before exposing this CRM on a public subdomain.
            </div>
          </div>`
        : ''
    }

    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Branding, Subdomain & 2FA Policy</h3>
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
              <label class="form-label">Company Logo URL / Path</label>
              <input class="input" name="logo_url" value="${esc(settings.logo_url || '')}" placeholder="/assets/ampedge-logo.png" ${isAdmin ? '' : 'disabled'} />
            </div>
            <div class="form-field full">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" name="require_2fa" ${settings.require_2fa ? 'checked' : ''} ${isAdmin ? '' : 'disabled'} />
                <span class="form-label" style="margin:0">Require 2FA Authenticator for all team members</span>
              </label>
            </div>
            <div class="form-field full">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" name="require_email_otp" ${settings.require_email_otp !== false ? 'checked' : ''} ${isAdmin ? '' : 'disabled'} />
                <span class="form-label" style="margin:0">Require 6-digit Email OTP after password on every login</span>
              </label>
            </div>
            <div class="form-field full" style="background:var(--bg-subtle);padding:12px;border-radius:8px;border:1px solid var(--border-color)">
              <div style="font-size:12px;font-weight:700;margin-bottom:8px">Email OTP Delivery (EmailJS for GitHub Pages / SMTP for Node.js)</div>
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">
                ${
                  auditData?.posture?.smtp_configured
                    ? '✓ Server SMTP configured — OTP emails are sent directly from Node.js.'
                    : 'To receive real OTP emails on GitHub Pages, create a free template on emailjs.com with variables <code>to_email</code>, <code>to_name</code>, <code>otp_code</code> and paste your IDs below (or set <code>SMTP_PASS</code> in Node <code>.env</code>).'
                }
              </div>
              <div class="form-grid">
                <div class="form-field">
                  <label class="form-label">EmailJS Service ID</label>
                  <input class="input" name="emailjs_service_id" value="${esc(settings.emailjs_config?.service_id || '')}" placeholder="service_xxxxxx" ${isAdmin ? '' : 'disabled'} />
                </div>
                <div class="form-field">
                  <label class="form-label">EmailJS Template ID</label>
                  <input class="input" name="emailjs_template_id" value="${esc(settings.emailjs_config?.template_id || '')}" placeholder="template_xxxxxx" ${isAdmin ? '' : 'disabled'} />
                </div>
                <div class="form-field full">
                  <label class="form-label">EmailJS Public Key</label>
                  <input class="input" name="emailjs_public_key" value="${esc(settings.emailjs_config?.public_key || '')}" placeholder="public_key_xxxxxx" ${isAdmin ? '' : 'disabled'} />
                </div>
              </div>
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
          <h3 class="card-title">Account Security & 2FA</h3>
          <span class="badge ${state.user.totp_enabled ? 'badge-green' : 'badge-amber'}">
            ${state.user.totp_enabled ? '2FA Enabled' : '2FA Not Set'}
          </span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px">
          <div style="font-size:13px;color:var(--text-secondary)">
            Protect <strong>${esc(state.user.email)}</strong> with an authenticator app + 8 one-time recovery codes, strong password rotation, and session revocation.
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            ${
              state.user.totp_enabled
                ? '<button class="btn btn-danger btn-sm" id="disable-2fa-btn">Disable 2FA</button>'
                : '<button class="btn btn-primary btn-sm" id="setup-2fa-btn">Enable 2FA Authenticator</button>'
            }
            <button class="btn btn-secondary btn-sm" id="change-pw-btn">Change Password</button>
            <button class="btn btn-danger btn-sm" id="logout-all-btn">Sign Out All Devices</button>
          </div>
          ${
            isAdmin && auditData
              ? `<div style="background:var(--bg-subtle);border:1px solid var(--border-color);border-radius:8px;padding:10px 12px;font-size:12px;display:grid;gap:4px">
                  <div><strong>Security Posture:</strong></div>
                  <div>✓ Brute-force lockout (5 attempts) & IP rate limiting active</div>
                  <div>✓ Strict CSP, CSRF Origin check, and HttpOnly cookies active</div>
                  <div>${auditData.posture.default_session_secret ? '⚠ Set custom SESSION_SECRET in .env' : '✓ Cryptographic SESSION_SECRET configured'}</div>
                </div>`
              : ''
          }
          <hr style="border:none;border-top:1px solid var(--border-color);margin:2px 0" />
          <div style="font-size:12px;font-weight:600;color:var(--text-secondary)">Data Backups (CSV Export)</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <a class="btn btn-secondary btn-sm" href="/api/export/leads">Leads</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/deals">Deals</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/contacts">Contacts</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/accounts">Accounts</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/tasks">Tasks</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/tickets">Tickets</a>
          </div>
        </div>
      </div>
    </div>

    ${
      isAdmin
        ? `<div class="card" style="margin-top:16px">
            <div class="card-header">
              <h3 class="card-title">Custom CRM Fields</h3>
              <button class="btn btn-primary btn-sm" id="add-cf-btn">+ Add Custom Field</button>
            </div>
            <div class="card-body">
              ${
                customFields.length
                  ? `<div style="display:flex;flex-wrap:wrap;gap:8px">
                      ${customFields
                        .map(
                          (cf, idx) => `
                        <div class="user-chip" style="padding:5px 10px">
                          <span class="badge badge-blue" style="text-transform:uppercase">${esc(cf.entity)}</span>
                          <strong>${esc(cf.label)}</strong>
                          <span style="font-size:11px;color:var(--text-muted)">(${esc(cf.type)})</span>
                          <button class="btn btn-ghost btn-sm" data-del-cf="${idx}" style="padding:0 4px">✕</button>
                        </div>`
                        )
                        .join('')}
                    </div>`
                  : '<div style="color:var(--text-muted);font-size:13px">No custom fields added yet. Add company-specific fields (e.g. GSTIN, City, Renewal Date) for Leads, Deals, Contacts, or Accounts.</div>'
              }
            </div>
          </div>`
        : ''
    }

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
              <th>2FA</th>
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
                <td><span class="badge ${u.totp_enabled ? 'badge-green' : 'badge-slate'}">${u.totp_enabled ? 'Protected' : 'Off'}</span></td>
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

    ${
      isAdmin && auditData
        ? `<div class="card" style="margin-top:16px">
            <div class="card-header">
              <h3 class="card-title">Security Audit Log</h3>
              <span class="badge badge-blue">2FA: ${auditData.posture.users_with_2fa}/${auditData.posture.total_active_users} active users</span>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Event</th>
                    <th>Account</th>
                    <th>IP Address</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    auditData.logs.length
                      ? auditData.logs
                          .map(
                            (l) => `
                      <tr>
                        <td style="white-space:nowrap">${esc(l.created_at)}</td>
                        <td><span class="badge ${l.event.includes('FAIL') || l.event.includes('LOCK') ? 'badge-red' : 'badge-blue'}">${esc(l.event)}</span></td>
                        <td>${esc(l.email || '—')}</td>
                        <td><code>${esc(l.ip_address || '—')}</code></td>
                        <td>${esc(l.detail || '')}</td>
                      </tr>`
                          )
                          .join('')
                      : '<tr><td colspan="5" class="empty-state">No security events recorded yet.</td></tr>'
                  }
                </tbody>
              </table>
            </div>
          </div>`
        : ''
    }
  `;

  container.querySelector('#change-pw-btn').onclick = () => {
    openModal({
      title: 'Change Password',
      submitLabel: 'Update Password',
      bodyHtml: `
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Current Password</label>
            <input class="input" type="password" name="current_password" required />
          </div>
          <div class="form-field full">
            <label class="form-label">New Strong Password (8+ chars, A-Z, a-z, 0-9, symbol)</label>
            <input class="input" type="password" name="new_password" minlength="8" required />
          </div>
        </div>
      `,
      onSubmit: async (payload) => {
        try {
          const res = await api.post('/api/auth/change-password', payload);
          state.user = res.user;
          showToast('Password updated and sessions rotated');
          closeModal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      },
    });
  };

  container.querySelector('#logout-all-btn').onclick = async () => {
    if (!confirm('Sign out every active browser/device session for your account?')) return;
    try {
      await api.post('/api/auth/logout-all');
      window.location.reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const setup2faBtn = container.querySelector('#setup-2fa-btn');
  if (setup2faBtn) {
    setup2faBtn.onclick = async () => {
      try {
        const { secret, otpauth_uri } = await api.post('/api/auth/2fa/setup');
        openModal({
          title: 'Enable 2FA Authenticator',
          submitLabel: 'Verify & Enable 2FA',
          bodyHtml: `
            <p style="margin-top:0;color:var(--text-secondary)">
              Add this secret key manually in Google Authenticator, Authy, or Microsoft Authenticator, then enter the 6-digit code below.
            </p>
            <div style="background:var(--bg-subtle);padding:10px 12px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:12px">
              <div style="font-size:11px;color:var(--text-muted)">Secret Key (Base32)</div>
              <code style="font-size:14px;font-weight:700;word-break:break-all">${esc(secret)}</code>
              <div style="font-size:11px;color:var(--text-muted);margin-top:8px">URI</div>
              <code style="font-size:11px;word-break:break-all">${esc(otpauth_uri)}</code>
            </div>
            <div class="form-field">
              <label class="form-label">6-Digit Verification Code</label>
              <input class="input" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="123456" required />
            </div>
          `,
          onSubmit: async (payload) => {
            try {
              const res = await api.post('/api/auth/2fa/enable', payload);
              state.user = res.user;
              showToast('2FA enabled on your account');
              closeModal();
              if (res.recovery_codes?.length) {
                openModal({
                  title: 'Save Your 2FA Backup Recovery Codes',
                  submitLabel: 'I Have Saved These Codes',
                  bodyHtml: `
                    <p style="margin-top:0;color:var(--text-secondary)">
                      Store these <strong>8 one-time recovery codes</strong> safely. You can use any code at login if you lose access to your authenticator app.
                    </p>
                    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;background:var(--bg-subtle);padding:12px;border-radius:8px;border:1px solid var(--border-color);font-family:var(--font-mono);font-size:13px">
                      ${res.recovery_codes.map((c) => `<div>${esc(c)}</div>`).join('')}
                    </div>
                  `,
                  onSubmit: async () => {
                    closeModal();
                    await renderSettings(container, onBrandingUpdated);
                  },
                });
              } else {
                await renderSettings(container, onBrandingUpdated);
              }
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  }

  const disable2faBtn = container.querySelector('#disable-2fa-btn');
  if (disable2faBtn) {
    disable2faBtn.onclick = () => {
      openModal({
        title: 'Disable 2FA',
        submitLabel: 'Confirm Disable',
        bodyHtml: `
          <div class="form-field">
            <label class="form-label">Confirm Password</label>
            <input class="input" type="password" name="password" required />
          </div>
        `,
        onSubmit: async (payload) => {
          try {
            const res = await api.post('/api/auth/2fa/disable', payload);
            state.user = res.user;
            showToast('2FA disabled');
            closeModal();
            await renderSettings(container, onBrandingUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    };
  }

  if (isAdmin) {
    container.querySelector('#settings-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.require_2fa = e.target.require_2fa.checked;
      payload.require_email_otp = e.target.require_email_otp.checked;
      payload.emailjs_config = {
        service_id: payload.emailjs_service_id || '',
        template_id: payload.emailjs_template_id || '',
        public_key: payload.emailjs_public_key || '',
      };
      delete payload.emailjs_service_id;
      delete payload.emailjs_template_id;
      delete payload.emailjs_public_key;
      try {
        const res = await api.patch('/api/settings', payload);
        state.settings = res.settings;
        showToast('Workspace settings saved');
        if (onBrandingUpdated) await onBrandingUpdated();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    container.querySelector('#add-cf-btn').onclick = () => {
      openModal({
        title: 'Add Custom CRM Field',
        submitLabel: 'Add Field',
        bodyHtml: `
          <div class="form-grid">
            <div class="form-field">
              <label class="form-label">Module</label>
              <select class="select" name="entity">
                <option value="leads">Leads</option>
                <option value="deals">Deals</option>
                <option value="contacts">Contacts</option>
                <option value="accounts">Accounts</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label">Field Type</label>
              <select class="select" name="type">
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
              </select>
            </div>
            <div class="form-field full">
              <label class="form-label">Field Label (e.g. GSTIN, City, Renewal Date)</label>
              <input class="input" name="label" required />
            </div>
          </div>
        `,
        onSubmit: async (payload) => {
          try {
            const nextFields = [...customFields, payload];
            const res = await api.patch('/api/settings', { custom_fields: nextFields });
            state.settings = res.settings;
            showToast('Custom field added');
            closeModal();
            await renderSettings(container, onBrandingUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    };

    container.querySelectorAll('[data-del-cf]').forEach((btn) => {
      btn.onclick = async () => {
        const idx = Number(btn.dataset.delCf);
        const nextFields = customFields.filter((_, i) => i !== idx);
        try {
          const res = await api.patch('/api/settings', { custom_fields: nextFields });
          state.settings = res.settings;
          showToast('Custom field removed');
          await renderSettings(container, onBrandingUpdated);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    });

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
              <label class="form-label">Strong Password (8+ chars, A-Z, a-z, 0-9, symbol)</label>
              <input class="input" type="password" name="password" minlength="8" required />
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
          showToast(active ? 'User disabled & sessions revoked' : 'User enabled');
          await renderSettings(container, onBrandingUpdated);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    });
  }
}
