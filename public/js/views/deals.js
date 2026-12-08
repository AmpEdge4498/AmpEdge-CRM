import { api } from '../api.js?v=3';
import { esc, formatDate, formatMoney, state } from '../state.js?v=3';
import { badgeClass } from '../schemas.js?v=3';
import { openEntityDrawer, openEntityFormModal, showToast } from '../ui.js?v=3';

export async function renderDeals(container, refreshLookups) {
  const { items } = await api.get('/api/deals');
  const stages = state.settings.deal_stages || [];
  let searchQuery = '';

  function draw() {
    const filtered = searchQuery
      ? items.filter((d) =>
          [d.title, d.account_name, d.contact_name, d.stage]
            .filter(Boolean)
            .some((v) => v.toLowerCase().includes(searchQuery.toLowerCase()))
        )
      : items;

    const totalOpen = filtered
      .filter((d) => d.stage !== 'Closed Won' && d.stage !== 'Closed Lost')
      .reduce((sum, d) => sum + Number(d.value || 0), 0);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Deals & Sales Pipeline</h1>
          <p class="page-subtitle">Open value: <strong>${esc(formatMoney(totalOpen))}</strong> across ${filtered.length} deals</p>
        </div>
        <div class="toolbar-group">
          <div class="segmented">
            <button id="mode-kanban" class="${state.dealsMode === 'kanban' ? 'active' : ''}">Kanban</button>
            <button id="mode-list" class="${state.dealsMode === 'list' ? 'active' : ''}">List</button>
          </div>
          <button class="btn btn-primary" id="new-deal-btn">+ New Deal</button>
        </div>
      </div>

      <div class="toolbar">
        <input class="input" id="deals-filter-input" placeholder="Filter deals by title, account, or stage..." value="${esc(searchQuery)}" style="min-width:260px" />
        <a class="btn btn-secondary btn-sm" href="/api/export/deals">Export CSV</a>
      </div>

      <div id="deals-content"></div>
    `;

    const content = container.querySelector('#deals-content');
    if (state.dealsMode === 'kanban') {
      content.innerHTML = `
        <div class="kanban-board">
          ${stages
            .map((s) => {
              const colDeals = filtered.filter((d) => d.stage === s.key);
              const colSum = colDeals.reduce((acc, d) => acc + Number(d.value || 0), 0);
              return `
                <div class="kanban-col" data-stage="${esc(s.key)}">
                  <div class="kanban-col-head">
                    <div class="kanban-col-title">
                      <span style="width:9px;height:9px;border-radius:50%;background:${esc(s.color)};display:inline-block"></span>
                      ${esc(s.label)}
                      <span class="badge badge-slate">${colDeals.length}</span>
                    </div>
                    <div class="kanban-col-sum">${esc(formatMoney(colSum))}</div>
                  </div>
                  <div class="kanban-cards">
                    ${colDeals
                      .map(
                        (d) => `
                      <div class="deal-card" draggable="true" data-deal-id="${d.id}">
                        <div class="deal-card-title">${esc(d.title)}</div>
                        <div class="deal-card-meta">${esc(d.account_name || 'No account')} · ${esc(d.owner_name || '')}</div>
                        <div class="deal-card-foot">
                          <strong>${esc(formatMoney(d.value))}</strong>
                          <span class="badge badge-slate">${d.probability}% · ${esc(formatDate(d.expected_close_date))}</span>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

      let draggedId = null;
      content.querySelectorAll('.deal-card').forEach((card) => {
        card.addEventListener('dragstart', () => {
          draggedId = card.dataset.dealId;
          card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
          card.classList.remove('dragging');
        });
        card.addEventListener('click', () => {
          openEntityDrawer('deals', card.dataset.dealId, async () => {
            await refreshLookups();
            await renderDeals(container, refreshLookups);
          });
        });
      });

      content.querySelectorAll('.kanban-col').forEach((col) => {
        col.addEventListener('dragover', (e) => {
          e.preventDefault();
          col.classList.add('drag-over');
        });
        col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
        col.addEventListener('drop', async (e) => {
          e.preventDefault();
          col.classList.remove('drag-over');
          if (!draggedId) return;
          const nextStage = col.dataset.stage;
          const deal = items.find((d) => String(d.id) === String(draggedId));
          if (!deal || deal.stage === nextStage) return;
          try {
            const res = await api.patch(`/api/deals/${deal.id}`, { stage: nextStage });
            Object.assign(deal, res.item);
            showToast(`Moved to ${nextStage}`);
            draw();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } else {
      content.innerHTML = `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Deal Title</th>
                  <th>Account</th>
                  <th>Stage</th>
                  <th>Value</th>
                  <th>Prob.</th>
                  <th>Close Date</th>
                  <th>Owner</th>
                </tr>
              </thead>
              <tbody>
                ${
                  filtered.length
                    ? filtered
                        .map(
                          (d) => `
                  <tr>
                    <td><span class="clickable-title" data-open-deal="${d.id}">${esc(d.title)}</span></td>
                    <td>${esc(d.account_name || '—')}</td>
                    <td><span class="badge ${badgeClass(d.stage)}">${esc(d.stage)}</span></td>
                    <td><strong>${esc(formatMoney(d.value))}</strong></td>
                    <td>${d.probability}%</td>
                    <td>${esc(formatDate(d.expected_close_date))}</td>
                    <td>${esc(d.owner_name || '—')}</td>
                  </tr>`
                        )
                        .join('')
                    : '<tr><td colspan="7" class="empty-state">No deals match your filter.</td></tr>'
                }
              </tbody>
            </table>
          </div>
        </div>
      `;

      content.querySelectorAll('[data-open-deal]').forEach((el) => {
        el.onclick = () =>
          openEntityDrawer('deals', el.dataset.openDeal, async () => {
            await refreshLookups();
            await renderDeals(container, refreshLookups);
          });
      });
    }

    container.querySelector('#mode-kanban').onclick = () => {
      state.dealsMode = 'kanban';
      draw();
    };
    container.querySelector('#mode-list').onclick = () => {
      state.dealsMode = 'list';
      draw();
    };
    container.querySelector('#new-deal-btn').onclick = () => {
      openEntityFormModal('deals', null, async () => {
        await refreshLookups();
        await renderDeals(container, refreshLookups);
      });
    };
    const filterInput = container.querySelector('#deals-filter-input');
    filterInput.oninput = (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const nextInput = container.querySelector('#deals-filter-input');
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    };
  }

  draw();
}
