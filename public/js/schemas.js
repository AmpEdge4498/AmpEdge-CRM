import { state } from './state.js?v=4';

export const STATUS_BADGE = {
  New: 'badge-blue',
  Contacted: 'badge-purple',
  Qualified: 'badge-green',
  Unqualified: 'badge-slate',
  Converted: 'badge-green',
  Discovery: 'badge-purple',
  Qualification: 'badge-blue',
  Proposal: 'badge-amber',
  Negotiation: 'badge-purple',
  'Closed Won': 'badge-green',
  'Closed Lost': 'badge-red',
  Open: 'badge-blue',
  'In Progress': 'badge-amber',
  'Waiting on Customer': 'badge-purple',
  Done: 'badge-green',
  Resolved: 'badge-green',
  Low: 'badge-slate',
  Medium: 'badge-blue',
  High: 'badge-amber',
  Urgent: 'badge-red',
  Customer: 'badge-green',
  Opportunity: 'badge-amber',
  Partner: 'badge-purple',
};

export function badgeClass(value) {
  return STATUS_BADGE[value] || 'badge-slate';
}

export function getEntityFields(entity) {
  const userOpts = state.users.map((u) => ({ value: u.id, label: `${u.name} (${u.role})` }));
  const accountOpts = [
    { value: '', label: '— None —' },
    ...state.accounts.map((a) => ({ value: a.id, label: a.name })),
  ];
  const contactOpts = [
    { value: '', label: '— None —' },
    ...state.contacts.map((c) => ({ value: c.id, label: `${c.first_name} ${c.last_name}`.trim() })),
  ];
  const stageOpts = (state.settings.deal_stages || []).map((s) => ({
    value: s.key,
    label: `${s.label} (${s.probability}%)`,
  }));

  const map = {
    leads: [
      { key: 'name', label: 'Lead Name', type: 'text', required: true },
      { key: 'company', label: 'Company', type: 'text' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'text' },
      {
        key: 'source',
        label: 'Lead Source',
        type: 'select',
        options: ['Website', 'Referral', 'LinkedIn', 'Cold Call', 'Partner', 'Event'],
      },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'],
      },
      { key: 'score', label: 'Lead Score (0–100)', type: 'number', min: 0, max: 100 },
      { key: 'estimated_value', label: 'Estimated Value', type: 'number', min: 0 },
      { key: 'owner_id', label: 'Owner', type: 'select', options: userOpts },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    deals: [
      { key: 'title', label: 'Deal Title', type: 'text', required: true, full: true },
      { key: 'account_id', label: 'Account', type: 'select', options: accountOpts },
      { key: 'contact_id', label: 'Primary Contact', type: 'select', options: contactOpts },
      { key: 'stage', label: 'Stage', type: 'select', options: stageOpts },
      { key: 'value', label: 'Deal Value', type: 'number', min: 0 },
      { key: 'probability', label: 'Probability (%)', type: 'number', min: 0, max: 100 },
      { key: 'expected_close_date', label: 'Expected Close Date', type: 'date' },
      { key: 'owner_id', label: 'Owner', type: 'select', options: userOpts },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    contacts: [
      { key: 'first_name', label: 'First Name', type: 'text', required: true },
      { key: 'last_name', label: 'Last Name', type: 'text' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'title', label: 'Job Title', type: 'text' },
      { key: 'account_id', label: 'Account', type: 'select', options: accountOpts },
      {
        key: 'lifecycle_stage',
        label: 'Lifecycle Stage',
        type: 'select',
        options: ['Customer', 'Opportunity', 'Partner'],
      },
      { key: 'owner_id', label: 'Owner', type: 'select', options: userOpts },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    accounts: [
      { key: 'name', label: 'Company Name', type: 'text', required: true },
      { key: 'industry', label: 'Industry', type: 'text' },
      { key: 'website', label: 'Website', type: 'text' },
      { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'employees', label: 'Employees', type: 'number', min: 0 },
      { key: 'annual_revenue', label: 'Annual Revenue', type: 'number', min: 0 },
      { key: 'owner_id', label: 'Account Owner', type: 'select', options: userOpts },
      { key: 'address', label: 'Address', type: 'text', full: true },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    tasks: [
      { key: 'title', label: 'Task Title', type: 'text', required: true, full: true },
      { key: 'due_date', label: 'Due Date', type: 'date' },
      { key: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High'] },
      { key: 'status', label: 'Status', type: 'select', options: ['Open', 'In Progress', 'Done'] },
      { key: 'assigned_to', label: 'Assigned To', type: 'select', options: userOpts },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    tickets: [
      { key: 'subject', label: 'Ticket Subject', type: 'text', required: true, full: true },
      { key: 'account_id', label: 'Account', type: 'select', options: accountOpts },
      { key: 'contact_id', label: 'Contact', type: 'select', options: contactOpts },
      {
        key: 'priority',
        label: 'Priority',
        type: 'select',
        options: ['Low', 'Medium', 'High', 'Urgent'],
      },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['Open', 'In Progress', 'Waiting on Customer', 'Resolved'],
      },
      {
        key: 'category',
        label: 'Category',
        type: 'select',
        options: ['Support', 'Onboarding', 'Billing', 'Access Request', 'Bug'],
      },
      { key: 'assigned_to', label: 'Assigned To', type: 'select', options: userOpts },
      { key: 'description', label: 'Description', type: 'textarea', full: true },
    ],
  };

  const base = map[entity] || [];
  const custom = (state.settings.custom_fields || [])
    .filter((cf) => cf.entity === entity)
    .map((cf) => ({
      key: `cf_${cf.key}`,
      customKey: cf.key,
      label: cf.label,
      type: cf.type || 'text',
    }));
  return [...base, ...custom];
}
