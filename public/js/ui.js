import { api } from './api.js?v=4';
import { esc, formatDate, formatMoney, initials, state } from './state.js?v=4';
import { badgeClass, getEntityFields } from './schemas.js?v=4';

export function showToast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

export function closeModal() {
  document.getElementById('modal-root').innerHTML = '';
}

export function openModal({ title, bodyHtml, submitLabel = 'Save', onSubmit }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3 style="margin:0;font-size:16px">${esc(title)}</h3>
          <button class="btn btn-ghost btn-sm" id="modal-close-btn">✕</button>
        </div>
        <form id="modal-form">
          <div class="modal-body">${bodyHtml}</div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Cancel</button>
            <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>
          </div>
        </form>
      </div>
    </div>
  `;

  root.querySelector('#modal-close-btn').onclick = closeModal;
  root.querySelector('#modal-cancel-btn').onclick = closeModal;
  root.querySelector('#modal-backdrop').onclick = (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  };
  root.querySelector('#modal-form').onsubmit = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    await onSubmit(Object.fromEntries(formData.entries()), e.target);
  };
}

export function openEntityFormModal(entity, existingItem, onSaved) {
  const fields = getEntityFields(entity);
  const labelMap = {
    leads: 'Lead',
    deals: 'Deal',
    contacts: 'Contact',
    accounts: 'Account',
    tasks: 'Task',
    tickets: 'Ticket',
  };
  const title = existingItem ? `Edit ${labelMap[entity]}` : `New ${labelMap[entity]}`;

  let existingCustom = {};
  try {
    existingCustom = existingItem?.custom_fields_json ? JSON.parse(existingItem.custom_fields_json) : {};
  } catch {
    existingCustom = {};
  }

  const bodyHtml = `
    <div class="form-grid">
      ${fields
        .map((f) => {
          const val = f.customKey
            ? (existingCustom[f.customKey] ?? '')
            : (existingItem?.[f.key] ?? (f.key === 'owner_id' || f.key === 'assigned_to' ? state.user.id : ''));
          const fullClass = f.full ? 'full' : '';
          const reqAttr = f.required ? 'required' : '';
          if (f.type === 'select') {
            const opts = f.options
              .map((o) => {
                const ov = typeof o === 'object' ? o.value : o;
                const ol = typeof o === 'object' ? o.label : o;
                const selected = String(val) === String(ov) ? 'selected' : '';
                return `<option value="${esc(ov)}" ${selected}>${esc(ol)}</option>`;
              })
              .join('');
            return `
              <div class="form-field ${fullClass}">
                <label class="form-label">${esc(f.label)}</label>
                <select class="select" name="${esc(f.key)}" ${reqAttr}>${opts}</select>
              </div>
            `;
          }
          if (f.type === 'textarea') {
            return `
              <div class="form-field ${fullClass}">
                <label class="form-label">${esc(f.label)}</label>
                <textarea class="textarea" rows="3" name="${esc(f.key)}">${esc(val)}</textarea>
              </div>
            `;
          }
          return `
            <div class="form-field ${fullClass}">
              <label class="form-label">${esc(f.label)}</label>
              <input class="input" type="${esc(f.type)}" name="${esc(f.key)}" value="${esc(val)}"
                ${f.min !== undefined ? `min="${f.min}"` : ''}
                ${f.max !== undefined ? `max="${f.max}"` : ''}
                ${reqAttr} />
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  openModal({
    title,
    bodyHtml,
    submitLabel: existingItem ? 'Save Changes' : `Create ${labelMap[entity]}`,
    onSubmit: async (payload) => {
      try {
        if (existingItem) {
          await api.patch(`/api/${entity}/${existingItem.id}`, payload);
          showToast(`${labelMap[entity]} updated`);
        } else {
          await api.post(`/api/${entity}`, payload);
          showToast(`${labelMap[entity]} created`);
        }
        closeModal();
        if (onSaved) await onSaved();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
  });
}

export function closeDrawer() {
  document.getElementById('drawer-root').innerHTML = '';
}

export async function openEntityDrawer(entity, id, onChanged) {
  const root = document.getElementById('drawer-root');
  const singularMap = {
    leads: 'lead',
    deals: 'deal',
    contacts: 'contact',
    accounts: 'account',
    tasks: 'task',
    tickets: 'ticket',
  };
  const singular = singularMap[entity] || entity;

  try {
    const { item, activities } = await api.get(`/api/${entity}/${id}`);
    const displayTitle =
      item.title ||
      item.subject ||
      item.name ||
      `${item.first_name || ''} ${item.last_name || ''}`.trim();

    let customEntries = [];
    try {
      const parsedCf = item.custom_fields_json ? JSON.parse(item.custom_fields_json) : {};
      customEntries = Object.entries(parsedCf)
        .filter(([, v]) => v !== '' && v !== null && v !== undefined)
        .map(([k, v]) => `<div class="kv-key">${esc(k.replace(/_/g, ' '))}</div><div>${esc(v)}</div>`);
    } catch {
      customEntries = [];
    }

    const detailRows = Object.entries(item)
      .filter(([k]) => !['id', 'owner_id', 'assigned_to', 'created_by', 'account_id', 'contact_id', 'custom_fields_json'].includes(k))
      .map(([k, v]) => {
        if (v === null || v === '') return '';
        let formatted = esc(v);
        if (['value', 'estimated_value', 'annual_revenue'].includes(k)) formatted = formatMoney(v);
        else if (['created_at', 'updated_at', 'expected_close_date', 'due_date'].includes(k)) {
          formatted = formatDate(v);
        } else if (['status', 'stage', 'priority', 'lifecycle_stage'].includes(k)) {
          formatted = `<span class="badge ${badgeClass(v)}">${esc(v)}</span>`;
        }
        return `<div class="kv-key">${esc(k.replace(/_/g, ' '))}</div><div>${formatted}</div>`;
      })
      .concat(customEntries)
      .join('');

    root.innerHTML = `
      <div class="drawer-backdrop" id="drawer-backdrop">
        <div class="drawer-panel">
          <div class="drawer-header">
            <div>
              <span class="badge badge-slate" style="margin-bottom:6px;text-transform:uppercase">${esc(singular)} #${item.id}</span>
              <h3 style="margin:0;font-size:18px">${esc(displayTitle)}</h3>
            </div>
            <button class="btn btn-ghost btn-sm" id="drawer-close-btn">✕</button>
          </div>
          <div class="drawer-body">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
              <button class="btn btn-secondary btn-sm" id="drawer-edit-btn">Edit</button>
              ${
                entity === 'leads' && item.status !== 'Converted'
                  ? `<button class="btn btn-success btn-sm" id="drawer-convert-btn">Convert to Deal</button>`
                  : ''
              }
              <button class="btn btn-danger btn-sm" id="drawer-del-btn">Delete</button>
            </div>

            <div class="kv-grid">${detailRows}</div>

            <hr style="border:none;border-top:1px solid var(--border-color);margin:18px 0" />

            <h4 style="margin:0 0 10px">Activity & Follow-up Log</h4>
            <form id="activity-log-form" style="display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;gap:8px">
                <select class="select" name="type" style="width:130px">
                  <option value="note">Note</option>
                  <option value="call">Call</option>
                  <option value="email">Email</option>
                  <option value="meeting">Meeting</option>
                </select>
                <input class="input" name="summary" placeholder="Log call summary, email, or meeting notes..." required style="flex:1" />
              </div>
              <div style="display:flex;justify-content:flex-end">
                <button type="submit" class="btn btn-primary btn-sm">Add Log</button>
              </div>
            </form>

            <div class="timeline" id="drawer-timeline">
              ${
                activities.length
                  ? activities
                      .map(
                        (a) => `
                <div class="timeline-item">
                  <div class="avatar-circle" style="background:${esc(a.author_color || '#2563eb')}">${esc(initials(a.author_name || 'Sys'))}</div>
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px">
                      <strong>${esc(a.author_name || 'System')} · <span style="text-transform:uppercase">${esc(a.type)}</span></strong>
                      <span style="color:var(--text-muted)">${esc(formatDate(a.created_at))}</span>
                    </div>
                    <div style="margin-top:3px;color:var(--text-secondary)">${esc(a.summary)}</div>
                  </div>
                </div>`
                      )
                      .join('')
                  : '<div class="empty-state" style="padding:18px">No activities logged yet.</div>'
              }
            </div>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#drawer-close-btn').onclick = closeDrawer;
    root.querySelector('#drawer-backdrop').onclick = (e) => {
      if (e.target.id === 'drawer-backdrop') closeDrawer();
    };

    root.querySelector('#drawer-edit-btn').onclick = () => {
      openEntityFormModal(entity, item, async () => {
        await openEntityDrawer(entity, id, onChanged);
        if (onChanged) await onChanged();
      });
    };

    const convertBtn = root.querySelector('#drawer-convert-btn');
    if (convertBtn) {
      convertBtn.onclick = () => {
        openLeadConvertModal(item, async () => {
          closeDrawer();
          if (onChanged) await onChanged();
        });
      };
    }

    root.querySelector('#drawer-del-btn').onclick = async () => {
      if (!confirm(`Delete this ${singular}?`)) return;
      try {
        await api.del(`/api/${entity}/${id}`);
        showToast(`${singular} deleted`);
        closeDrawer();
        if (onChanged) await onChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    root.querySelector('#activity-log-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.post('/api/activities', {
          entity_type: singular,
          entity_id: id,
          type: fd.get('type'),
          summary: fd.get('summary'),
        });
        showToast('Activity logged');
        await openEntityDrawer(entity, id, onChanged);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  } catch (err) {
    showToast(err.message, 'error');
  }
}

export function openLeadConvertModal(lead, onConverted) {
  openModal({
    title: `Convert Lead: ${lead.name}`,
    submitLabel: 'Convert to Account, Contact & Deal',
    bodyHtml: `
      <p style="margin-top:0;color:var(--text-secondary)">
        This creates (or links) an <strong>Account</strong> for <strong>${esc(lead.company || lead.name)}</strong>,
        a <strong>Contact</strong> for <strong>${esc(lead.name)}</strong>, and an active <strong>Deal</strong> in your pipeline.
      </p>
      <div class="form-grid">
        <div class="form-field full">
          <label class="form-label">Deal Title</label>
          <input class="input" name="deal_title" value="${esc(`${lead.company || lead.name} Deal`)}" required />
        </div>
        <div class="form-field">
          <label class="form-label">Deal Value</label>
          <input class="input" type="number" name="deal_value" value="${esc(lead.estimated_value || 0)}" min="0" />
        </div>
        <div class="form-field">
          <label class="form-label">Initial Pipeline Stage</label>
          <select class="select" name="stage">
            <option value="Discovery">Discovery</option>
            <option value="Qualification" selected>Qualification</option>
            <option value="Proposal">Proposal Sent</option>
          </select>
        </div>
      </div>
    `,
    onSubmit: async (payload) => {
      try {
        await api.post(`/api/leads/${lead.id}/convert`, payload);
        showToast('Lead converted into Account, Contact & Deal');
        closeModal();
        if (onConverted) await onConverted();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
  });
}
