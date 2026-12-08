const { DEAL_STAGES } = require('../db');
const { sendJson, sendError, cleanStr } = require('../utils');

async function handleDashboardRoutes(ctx) {
  const { res, db, pathname, method, user, url } = ctx;
  if (!user) {
    if (pathname === '/api/dashboard' || pathname === '/api/search') {
      return sendError(res, 401, 'Not authenticated');
    }
    return false;
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    const deals = db.prepare('SELECT stage, value, probability FROM deals').all();
    let openPipelineValue = 0;
    let weightedForecast = 0;
    let wonRevenue = 0;
    let wonCount = 0;
    let lostCount = 0;

    const stageStats = new Map(
      DEAL_STAGES.map((s) => [s.key, { ...s, count: 0, value: 0 }])
    );

    for (const d of deals) {
      const bucket = stageStats.get(d.stage);
      if (bucket) {
        bucket.count += 1;
        bucket.value += Number(d.value || 0);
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
    const winRate = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : 0;

    const counts = {
      leads: db.prepare("SELECT COUNT(*) AS c FROM leads WHERE status != 'Converted'").get().c,
      accounts: db.prepare('SELECT COUNT(*) AS c FROM accounts').get().c,
      contacts: db.prepare('SELECT COUNT(*) AS c FROM contacts').get().c,
      openTasks: db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE status != 'Done'").get().c,
      openTickets: db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE status != 'Resolved'").get().c,
    };

    const recentActivities = db
      .prepare(`
        SELECT a.*, u.name AS author_name, u.avatar_color AS author_color
        FROM activities a
        LEFT JOIN users u ON u.id = a.created_by
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT 10
      `)
      .all();

    const upcomingTasks = db
      .prepare(`
        SELECT t.*, u.name AS assignee_name
        FROM tasks t
        LEFT JOIN users u ON u.id = t.assigned_to
        WHERE t.status != 'Done'
        ORDER BY CASE WHEN t.due_date = '' THEN '9999-12-31' ELSE t.due_date END ASC, t.id DESC
        LIMIT 8
      `)
      .all();

    return sendJson(res, 200, {
      kpis: {
        openPipelineValue,
        weightedForecast: Math.round(weightedForecast),
        wonRevenue,
        winRate,
        ...counts,
      },
      stages: Array.from(stageStats.values()),
      recentActivities,
      upcomingTasks,
    });
  }

  if (pathname === '/api/search' && method === 'GET') {
    const q = cleanStr(url.searchParams.get('q') || '', 120);
    if (!q) return sendJson(res, 200, { results: [] });
    const like = `%${q}%`;

    const leads = db
      .prepare("SELECT id, name AS title, company AS subtitle, status AS meta, 'lead' AS type FROM leads WHERE name LIKE ? OR company LIKE ? OR email LIKE ? LIMIT 5")
      .all(like, like, like);
    const deals = db
      .prepare("SELECT id, title, stage AS subtitle, CAST(value AS TEXT) AS meta, 'deal' AS type FROM deals WHERE title LIKE ? LIMIT 5")
      .all(like);
    const contacts = db
      .prepare("SELECT id, trim(first_name || ' ' || last_name) AS title, email AS subtitle, title AS meta, 'contact' AS type FROM contacts WHERE first_name LIKE ? OR last_name LIKE ? OR email LIKE ? LIMIT 5")
      .all(like, like, like);
    const accounts = db
      .prepare("SELECT id, name AS title, industry AS subtitle, website AS meta, 'account' AS type FROM accounts WHERE name LIKE ? OR industry LIKE ? LIMIT 5")
      .all(like, like);
    const tickets = db
      .prepare("SELECT id, subject AS title, status AS subtitle, priority AS meta, 'ticket' AS type FROM tickets WHERE subject LIKE ? LIMIT 5")
      .all(like);

    return sendJson(res, 200, {
      results: [...leads, ...deals, ...contacts, ...accounts, ...tickets].slice(0, 15),
    });
  }

  return false;
}

module.exports = { handleDashboardRoutes };
