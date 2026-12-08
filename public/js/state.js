export const state = {
  user: null,
  settings: {
    company_name: 'AmpEdge Solution',
    crm_title: 'AmpEdge CRM',
    subdomain_url: 'https://crm.ampedgesolution.com',
    logo_url: './assets/ampedge-logo.png',
    currency_symbol: '₹',
    deal_stages: [],
  },
  users: [],
  accounts: [],
  contacts: [],
  currentView: 'dashboard',
  dealsMode: 'kanban',
};

export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(amount) {
  const sym = state.settings?.currency_symbol || '₹';
  const num = Number(amount || 0);
  return `${sym}${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}
