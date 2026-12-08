import { api } from '../api.js?v=4';
import { esc, formatDate, formatMoney } from '../state.js?v=4';
import { badgeClass } from '../schemas.js?v=4';
import { openEntityDrawer, openEntityFormModal, openLeadConvertModal, showToast } from '../ui.js?v=4';

const VIEW_DEFINITIONS = {
  leads: {
    title: 'Leads',
    subtitle: 'Capture inbound inquiries, score prospects, and convert into pipeline deals',
    newLabel: '+ New Lead',
    statuses: ['All', 'New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'],
    columns: [
      { key: 'name', label: 'Lead', render: (r) => `<span class="clickable-title" data-open="${r.id}">${esc(r.name)}</span><div style="font-size:12px;color:var(--text-muted)">${esc(r.company || '—')}</div>` },
      { key: 'contact', label: 'Contact', render: (r) => `<div>${esc(r.email || '—')}</div><div style="font-size:12px;color:var(--text-muted)">${esc(r.phone || '')}</div>` },
      { key: 'source', label: 'Source', render: (r) => esc(r.source || '—') },
      { key: 'status', label: 'Status', render: (r) => `<span class="badge ${badgeClass(r.status)}">${esc(r.status)}</span>` },
      { key: 'score', label: 'Score', render: (r) => `<div class="score-wrap"><div class="score-bar"><div class="score-fill" style="width:${r.score}%"></div></div><span>${r.score}</span></div>` },
      { key: 'estimated_value', label: 'Est. Value', render: (r) => `<strong>${esc(formatMoney(r.estimated_value))}</strong>` },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          r.status !== 'Converted'
            ? `<button class="btn btn-success btn-sm" data-convert="${r.id}">Convert</button>`
            : '<span class="badge badge-slate">Converted</span>',
      },
    ],
  },
  contacts: {
    title: 'Contacts',
    subtitle: 'People across your customer accounts and active opportunities',
    newLabel: '+ New Contact',
    statuses: ['All', 'Customer', 'Opportunity', 'Partner'],
    statusKey: 'lifecycle_stage',
    columns: [
      { key: 'name', label: 'Name', render: (r) => `<span class="clickable-title" data-open="${r.id}">${esc(`${r.first_name} ${r.last_name}`.trim())}</span><div style="font-size:12px;color:var(--text-muted)">${esc(r.title || '—')}</div>` },
      { key: 'account_name', label: 'Account', render: (r) => esc(r.account_name || '—') },
      { key: 'email', label: 'Email', render: (r) => esc(r.email || '—') },
      { key: 'phone', label: 'Phone', render: (r) => esc(r.phone || '—') },
      { key: 'lifecycle_stage', label: 'Stage', render: (r) => `<span class="badge ${badgeClass(r.lifecycle_stage)}">${esc(r.lifecycle_stage)}</span>` },
      { key: 'owner_name', label: 'Owner', render: (r) => esc(r.owner_name || '—') },
    ],
  },
  accounts: {
    title: 'Accounts & Companies',
    subtitle: 'Organizations you sell to and support',
    newLabel: '+ New Account',
    columns: [
      { key: 'name', label: 'Company', render: (r) => `<span class="clickable-title" data-open="${r.id}">${esc(r.name)}</span><div style="font-size:12px;color:var(--text-muted)">${esc(r.industry || '—')}</div>` },
      { key: 'phone', label: 'Phone', render: (r) => esc(r.phone || '—') },
      { key: 'employees', label: 'Team Size', render: (r) => esc(r.employees || 0) },
      { key: 'annual_revenue', label: 'Annual Revenue', render: (r) => `<strong>${esc(formatMoney(r.annual_revenue))}</strong>` },
      { key: 'relations', label: 'Linked', render: (r) => `${r.contact_count || 0} contacts · ${r.deal_count || 0} deals` },
      { key: 'owner_name', label: 'Owner', render: (r) => esc(r.owner_name || '—') },
    ],
  },
  tasks: {
    title: 'Tasks & Follow-Ups',
    subtitle: 'Track calls, demos, and deliverables across the sales and support team',
    newLabel: '+ New Task',
    statuses: ['All', 'Open', 'In Progress', 'Done'],
    columns: [
      { key: 'title', label: 'Task', render: (r) => `<span class="clickable-title" data-open="${r.id}">${esc(r.title)}</span>` },
      { key: 'due_date', label: 'Due Date', render: (r) => esc(formatDate(r.due_date)) },
      { key: 'priority', label: 'Priority', render: (r) => `<span class="badge ${badgeClass(r.priority)}">${esc(r.priority)}</span>` },
      { key: 'status', label: 'Status', render: (r) => `<span class="badge ${badgeClass(r.status)}">${esc(r.status)}</span>` },
      { key: 'assignee_name', label: 'Assigned To', render: (r) => esc(r.assignee_name || '—') },
      {
        key: 'actions',
        label: 'Quick Update',
        render: (r) =>
          r.status !== 'Done'
            ? `<button class="btn btn-secondary btn-sm" data-mark-done="${r.id}">Mark Done</button>`
            : '<span class="badge badge-green">Completed</span>',
      },
    ],
  },
  tickets: {
    title: 'Customer Support Cases',
    subtitle: 'Post-sale onboarding, billing, and issue resolution queue',
    newLabel: '+ New Ticket',
    statuses: ['All', 'Open', 'In Progress', 'Waiting on Customer', 'Resolved'],
    columns: [
      { key: 'subject', label: 'Case Subject', render: (r) => `<span class="clickable-title" data-open="${r.id}">${esc(r.subject)}</span><div style="font-size:12px;color:var(--text-muted)">${esc(r.category)}</div>` },
      { key: 'account_name', label: 'Account', render: (r) => esc(r.account_name || '—') },
      { key: 'priority', label: 'Priority', render: (r) => `<span class="badge ${badgeClass(r.priority)}">${esc(r.priority)}</span>` },
      { key: 'status', label: 'Status', render: (r) => `<span class="badge ${badgeClass(r.status)}">${esc(r.status)}</span>` },
      { key: 'assignee_name', label: 'Owner', render: (r) => esc(r.assignee_name || '—') },
      { key: 'updated_at', label: 'Updated', render: (r) => esc(formatDate(r.updated_at)) },
    ],
  },
};

export async function renderRecordsView(entity, container, refreshLookups) {
  const def = VIEW_DEFINITIONS[entity];
  const { items } = await api.get(`/api/${entity}`);
  let statusFilter = 'All';
  let search = '';

  function draw() {
    const statusKey = def.statusKey || 'status';
    const filtered = items.filter((item) => {
      if (statusFilter !== 'All' && item[statusKey] !== statusFilter) return false;
      if (!search) return true;
      const needle = search.toLowerCase();
      return Object.values(item).some((v) => v && String(v).toLowerCase().includes(needle));
    });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${esc(def.title)}</h1>
          <p class="page-subtitle">${esc(def.subtitle)}</p>
        </div>
        <div class="toolbar-group">
          <a class="btn btn-secondary btn-sm" href="/api/export/${entity}">Export CSV</a>
          <button class="btn btn-primary" id="new-record-btn">${esc(def.newLabel)}</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <input class="input" id="record-search-input" placeholder="Search ${esc(def.title.toLowerCase())}..." value="${esc(search)}" style="min-width:240px" />
          ${
            def.statuses
              ? `<div class="segmented">
                  ${def.statuses
                    .map(
                      (st) =>
                        `<button class="${statusFilter === st ? 'active' : ''}" data-status-tab="${esc(st)}">${esc(st)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>
        <span class="badge badge-slate">${filtered.length} records</span>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>${def.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${
                filtered.length
                  ? filtered
                      .map(
                        (row) =>
                          `<tr>${def.columns.map((c) => `<td>${c.render(row)}</td>`).join('')}</tr>`
                      )
                      .join('')
                  : `<tr><td colspan="${def.columns.length}" class="empty-state">No ${esc(entity)} found.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#new-record-btn').onclick = () => {
      openEntityFormModal(entity, null, async () => {
        await refreshLookups();
        await renderRecordsView(entity, container, refreshLookups);
      });
    };

    const searchInput = container.querySelector('#record-search-input');
    searchInput.oninput = (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const next = container.querySelector('#record-search-input');
      next.focus();
      next.setSelectionRange(pos, pos);
    };

    container.querySelectorAll('[data-status-tab]').forEach((btn) => {
      btn.onclick = () => {
        statusFilter = btn.dataset.statusTab;
        draw();
      };
    });

    container.querySelectorAll('[data-open]').forEach((el) => {
      el.onclick = () =>
        openEntityDrawer(entity, el.dataset.open, async () => {
          await refreshLookups();
          await renderRecordsView(entity, container, refreshLookups);
        });
    });

    container.querySelectorAll('[data-convert]').forEach((btn) => {
      btn.onclick = () => {
        const lead = items.find((l) => String(l.id) === String(btn.dataset.convert));
        if (!lead) return;
        openLeadConvertModal(lead, async () => {
          await refreshLookups();
          await renderRecordsView(entity, container, refreshLookups);
        });
      };
    });

    container.querySelectorAll('[data-mark-done]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await api.patch(`/api/tasks/${btn.dataset.markDone}`, { status: 'Done' });
          showToast('Task completed');
          await renderRecordsView(entity, container, refreshLookups);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    });
  }

  draw();
}
