import { api } from '../api.js';
import { esc, formatDate, formatMoney, initials } from '../state.js';
import { badgeClass } from '../schemas.js';
import { openEntityDrawer, showToast } from '../ui.js';

export async function renderDashboard(container, navigate) {
  const data = await api.get('/api/dashboard');
  const { kpis, stages, recentActivities, upcomingTasks } = data;
  const maxStageVal = Math.max(1, ...stages.map((s) => Number(s.value || 0)));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Executive Overview</h1>
        <p class="page-subtitle">Live sales pipeline, customer follow-ups, and support queue</p>
      </div>
      <div class="toolbar-group">
        <button class="btn btn-secondary btn-sm" id="dash-go-deals">Open Kanban Pipeline</button>
        <button class="btn btn-primary btn-sm" id="dash-go-leads">Manage Leads</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Open Pipeline</div>
        <div class="kpi-value">${esc(formatMoney(kpis.openPipelineValue))}</div>
        <div class="kpi-sub">Weighted forecast: <strong>${esc(formatMoney(kpis.weightedForecast))}</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Closed Won Revenue</div>
        <div class="kpi-value" style="color:var(--success)">${esc(formatMoney(kpis.wonRevenue))}</div>
        <div class="kpi-sub">Win rate: <strong>${kpis.winRate}%</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Leads</div>
        <div class="kpi-value">${kpis.leads}</div>
        <div class="kpi-sub">${kpis.accounts} accounts · ${kpis.contacts} contacts</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tasks & Support Cases</div>
        <div class="kpi-value">${kpis.openTasks} / ${kpis.openTickets}</div>
        <div class="kpi-sub">Open tasks / active support tickets</div>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Pipeline Stage Funnel</h3>
          <span class="badge badge-blue">${stages.reduce((a, s) => a + s.count, 0)} Deals</span>
        </div>
        <div class="card-body">
          <div class="funnel-list">
            ${stages
              .map((s) => {
                const pct = Math.round((Number(s.value || 0) / maxStageVal) * 100);
                return `
                  <div>
                    <div class="funnel-row-head">
                      <span><strong>${esc(s.label)}</strong> (${s.count})</span>
                      <span>${esc(formatMoney(s.value))}</span>
                    </div>
                    <div class="funnel-track">
                      <div class="funnel-fill" style="width:${pct}%;background:${esc(s.color)}"></div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Upcoming Follow-Up Tasks</h3>
          <button class="btn btn-ghost btn-sm" id="dash-all-tasks">View all →</button>
        </div>
        <div class="card-body" style="padding:10px 18px">
          ${
            upcomingTasks.length
              ? upcomingTasks
                  .map(
                    (t) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--border-color)">
                <div style="min-width:0">
                  <div class="clickable-title" data-task-id="${t.id}">${esc(t.title)}</div>
                  <div style="font-size:12px;color:var(--text-muted)">
                    Due ${esc(formatDate(t.due_date))} · ${esc(t.assignee_name || 'Unassigned')}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                  <span class="badge ${badgeClass(t.priority)}">${esc(t.priority)}</span>
                  <button class="btn btn-secondary btn-sm" data-complete-task="${t.id}">Done</button>
                </div>
              </div>
            `
                  )
                  .join('')
              : '<div class="empty-state">All caught up! No pending tasks.</div>'
          }
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-header">
        <h3 class="card-title">Recent Team Activity</h3>
      </div>
      <div class="card-body">
        ${
          recentActivities.length
            ? `<div class="timeline" style="margin-top:0">
              ${recentActivities
                .map(
                  (a) => `
                <div class="timeline-item">
                  <div class="avatar-circle" style="background:${esc(a.author_color || '#2563eb')}">${esc(initials(a.author_name || 'Sys'))}</div>
                  <div style="flex:1">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px">
                      <span><strong>${esc(a.author_name || 'System')}</strong> logged <strong>${esc(a.type)}</strong> on <span class="badge badge-slate">${esc(a.entity_type)} #${a.entity_id}</span></span>
                      <span style="color:var(--text-muted)">${esc(formatDate(a.created_at))}</span>
                    </div>
                    <div style="margin-top:3px;color:var(--text-secondary)">${esc(a.summary)}</div>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>`
            : '<div class="empty-state">No activity recorded yet.</div>'
        }
      </div>
    </div>
  `;

  container.querySelector('#dash-go-deals').onclick = () => navigate('deals');
  container.querySelector('#dash-go-leads').onclick = () => navigate('leads');
  container.querySelector('#dash-all-tasks').onclick = () => navigate('tasks');

  container.querySelectorAll('[data-task-id]').forEach((el) => {
    el.onclick = () =>
      openEntityDrawer('tasks', el.dataset.taskId, () => renderDashboard(container, navigate));
  });

  container.querySelectorAll('[data-complete-task]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api.patch(`/api/tasks/${btn.dataset.completeTask}`, { status: 'Done' });
        showToast('Task marked as Done');
        await renderDashboard(container, navigate);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  });
}
