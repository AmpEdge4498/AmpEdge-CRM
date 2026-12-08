import { api } from '../api.js?v=4';
import { esc, formatDate, formatMoney, initials } from '../state.js?v=4';
import { badgeClass } from '../schemas.js?v=4';
import { openEntityDrawer, showToast } from '../ui.js?v=4';

function animateCountUp(el, targetValue, isMoney = false, duration = 550) {
  const start = performance.now();
  const target = Number(targetValue || 0);
  if (!Number.isFinite(target) || target === 0) {
    el.textContent = isMoney ? formatMoney(0) : '0';
    return;
  }
  function step(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(target * eased);
    el.textContent = isMoney ? formatMoney(current) : current.toLocaleString('en-IN');
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function renderStageAreaChart(stages) {
  const activeStages = stages.filter((s) => s.key !== 'Closed Lost');
  const width = 540;
  const height = 190;
  const padX = 36;
  const padY = 24;
  const maxVal = Math.max(1, ...activeStages.map((s) => Number(s.value || 0)));

  const points = activeStages.map((s, idx) => {
    const x =
      activeStages.length === 1
        ? width / 2
        : padX + (idx * (width - padX * 2)) / (activeStages.length - 1);
    const y = height - padY - ((Number(s.value || 0) / maxVal) * (height - padY * 2));
    return { x: Math.round(x), y: Math.round(y), ...s };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x} ${height - padY} L ${points[0].x} ${height - padY} Z`
    : '';

  return `
    <svg viewBox="0 0 ${width} ${height + 24}" style="width:100%;height:auto;display:block">
      <defs>
        <linearGradient id="ampAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1351d8" stop-opacity="0.34" />
          <stop offset="60%" stop-color="#00c8b8" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#00c8b8" stop-opacity="0.01" />
        </linearGradient>
        <linearGradient id="ampLineGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#00c8b8" />
          <stop offset="100%" stop-color="#1351d8" />
        </linearGradient>
      </defs>

      ${[0.25, 0.5, 0.75, 1]
        .map((ratio) => {
          const y = Math.round(height - padY - ratio * (height - padY * 2));
          return `<line x1="${padX}" y1="${y}" x2="${width - padX}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 4" />`;
        })
        .join('')}

      ${areaPath ? `<path class="chart-area-fill" d="${areaPath}" fill="url(#ampAreaGrad)" />` : ''}
      ${linePath ? `<path class="chart-line-path" d="${linePath}" fill="none" stroke="url(#ampLineGrad)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}

      ${points
        .map(
          (p) => `
          <g>
            <circle class="chart-dot" cx="${p.x}" cy="${p.y}" r="4.5" fill="#ffffff" stroke="${esc(p.color)}" stroke-width="3">
              <title>${esc(p.label)}: ${esc(formatMoney(p.value))} (${p.count} deals)</title>
            </circle>
            <text x="${p.x}" y="${height + 6}" text-anchor="middle" font-size="11" fill="#64748b" font-weight="600">${esc(p.key.replace('Closed ', ''))}</text>
          </g>
        `
        )
        .join('')}
    </svg>
  `;
}

function renderWinRateDonut(winRate, wonRevenue, openPipelineValue) {
  const radius = 45;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, winRate)) / 100) * circumference;

  return `
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap">
      <svg width="124" height="124" viewBox="0 0 120 120" style="flex-shrink:0">
        <defs>
          <linearGradient id="winRingGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#00c8b8" />
            <stop offset="100%" stop-color="#1351d8" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="${radius}" fill="none" stroke="#e2e8f0" stroke-width="11" />
        <circle
          class="donut-ring-progress"
          cx="60"
          cy="60"
          r="${radius}"
          fill="none"
          stroke="url(#winRingGrad)"
          stroke-width="11"
          stroke-linecap="round"
          stroke-dasharray="${circumference.toFixed(1)}"
          stroke-dashoffset="${offset.toFixed(1)}"
          transform="rotate(-90 60 60)"
        />
        <text x="60" y="57" text-anchor="middle" font-size="22" font-weight="700" fill="#0f172a">${winRate}%</text>
        <text x="60" y="74" text-anchor="middle" font-size="10" fill="#64748b" font-weight="600">WIN RATE</text>
      </svg>

      <div style="display:flex;flex-direction:column;gap:10px;flex:1;min-width:140px">
        <div>
          <div style="font-size:11px;color:var(--text-muted)">Closed Won</div>
          <div style="font-size:17px;font-weight:700;color:var(--success)">${esc(formatMoney(wonRevenue))}</div>
        </div>
        <div>
          <div style="font-size:11px;color:var(--text-muted)">Active Pipeline</div>
          <div style="font-size:17px;font-weight:700;color:var(--primary)">${esc(formatMoney(openPipelineValue))}</div>
        </div>
      </div>
    </div>
  `;
}

export async function renderDashboard(container, navigate) {
  const data = await api.get('/api/dashboard');
  const { kpis, stages, recentActivities, upcomingTasks } = data;
  const maxStageVal = Math.max(1, ...stages.map((s) => Number(s.value || 0)));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Executive Overview</h1>
        <p class="page-subtitle">Live sales pipeline, animated forecast analytics, and customer queue</p>
      </div>
      <div class="toolbar-group">
        <button class="btn btn-secondary btn-sm" id="dash-go-deals">Open Kanban Pipeline</button>
        <button class="btn btn-primary btn-sm" id="dash-go-leads">Manage Leads</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-head">
          <div class="kpi-label">Open Pipeline</div>
          <div class="kpi-icon-badge">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
          </div>
        </div>
        <div class="kpi-value" data-count-money="${kpis.openPipelineValue}">0</div>
        <div class="kpi-sub">Weighted forecast: <strong>${esc(formatMoney(kpis.weightedForecast))}</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <div class="kpi-label">Closed Won Revenue</div>
          <div class="kpi-icon-badge" style="color:var(--success)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>
          </div>
        </div>
        <div class="kpi-value" style="color:var(--success)" data-count-money="${kpis.wonRevenue}">0</div>
        <div class="kpi-sub">Win rate: <strong>${kpis.winRate}%</strong></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <div class="kpi-label">Active Leads</div>
          <div class="kpi-icon-badge">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/></svg>
          </div>
        </div>
        <div class="kpi-value" data-count-num="${kpis.leads}">0</div>
        <div class="kpi-sub">${kpis.accounts} accounts · ${kpis.contacts} contacts</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <div class="kpi-label">Tasks & Support Cases</div>
          <div class="kpi-icon-badge" style="color:var(--purple)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          </div>
        </div>
        <div class="kpi-value">${kpis.openTasks} / ${kpis.openTickets}</div>
        <div class="kpi-sub">Open tasks / active support tickets</div>
      </div>
    </div>

    <div class="analytics-grid">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Pipeline Value Velocity</h3>
          <span class="badge badge-blue">Live Stage Curve</span>
        </div>
        <div class="card-body">
          ${renderStageAreaChart(stages)}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Conversion Gauge</h3>
          <span class="badge badge-green">Closed vs Open</span>
        </div>
        <div class="card-body">
          ${renderWinRateDonut(kpis.winRate, kpis.wonRevenue, kpis.openPipelineValue)}
        </div>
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
                  <div class="avatar-circle" style="background:${esc(a.author_color || '#1351d8')}">${esc(initials(a.author_name || 'Sys'))}</div>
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

  container.querySelectorAll('[data-count-money]').forEach((el) => {
    animateCountUp(el, el.dataset.countMoney, true);
  });
  container.querySelectorAll('[data-count-num]').forEach((el) => {
    animateCountUp(el, el.dataset.countNum, false);
  });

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
