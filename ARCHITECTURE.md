# Company CRM Architecture (`PulseCRM`)

A self-hosted, single-tenant CRM built for internal company customer management, inspired by Salesforce (relational objects + lead conversion + service cases), Zoho CRM (clean tabular views + scoring + activity timelines), and Bitrix24 (Kanban deal pipelines + task-driven follow-ups).

## Directory Structure

```text
company-crm/
├── server.js                 # HTTP server entrypoint, static serving, API router
├── src/
│   ├── config.js             # Environment & subdomain configuration
│   ├── db.js                 # SQLite (node:sqlite) schema, migrations & seed data
│   ├── auth.js               # PBKDF2 password hashing, HMAC-SHA256 session cookies, RBAC
│   ├── utils.js              # Request parsing, validation, response helpers, CSV export
│   └── routes/
│       ├── auth.js           # Login, logout, current user, team user management
│       ├── dashboard.js      # KPIs, pipeline breakdown, activity feed
│       ├── entities.js       # Leads, Accounts, Contacts, Deals, Tasks, Tickets, Activities
│       └── settings.js       # Workspace branding, pipeline stages, CSV export
├── public/
│   ├── index.html            # Single-page app shell
│   ├── css/
│   │   ├── tokens.css        # Design tokens (colors, spacing, elevation, typography)
│   │   ├── layout.css        # App shell, sidebar, topbar, drawer, responsive rules
│   │   └── components.css    # Tables, Kanban board, cards, badges, forms, modals
│   └── js/
│       ├── api.js            # Fetch client with auth handling
│       ├── state.js          # Reactive client store & router
│       ├── ui.js             # Toast, modal, drawer, and formatting helpers
│       └── views/            # Modular views: dashboard, leads, deals, contacts, accounts, tasks, tickets, settings
├── deploy/
│   ├── nginx-subdomain.conf  # Reverse proxy config for crm.yourcompany.com + SSL
│   ├── Caddyfile             # Zero-config HTTPS subdomain reverse proxy
│   └── Dockerfile            # Containerized deployment for VPS / Cloud Run / Railway
└── tests/
    └── api.test.js           # Automated API & workflow tests (node:test)
```

## Relational Data Model (SQLite)

- `users`: `id`, `name`, `email`, `password_hash`, `role` (`admin` | `manager` | `rep`), `avatar_color`, `is_active`, `created_at`
- `accounts`: `id`, `name`, `industry`, `website`, `phone`, `employees`, `annual_revenue`, `owner_id`, `address`, `notes`, `created_at`
- `contacts`: `id`, `first_name`, `last_name`, `email`, `phone`, `title`, `account_id`, `lifecycle_stage`, `owner_id`, `notes`, `created_at`
- `leads`: `id`, `name`, `company`, `email`, `phone`, `source`, `status`, `score`, `estimated_value`, `owner_id`, `converted_account_id`, `converted_contact_id`, `converted_deal_id`, `notes`, `created_at`
- `deals`: `id`, `title`, `account_id`, `contact_id`, `stage`, `value`, `probability`, `expected_close_date`, `owner_id`, `notes`, `created_at`, `updated_at`
- `tasks`: `id`, `title`, `due_date`, `priority`, `status`, `entity_type`, `entity_id`, `assigned_to`, `created_by`, `notes`, `created_at`
- `tickets`: `id`, `subject`, `account_id`, `contact_id`, `priority`, `status`, `category`, `assigned_to`, `description`, `created_at`, `updated_at`
- `activities`: `id`, `entity_type`, `entity_id`, `type` (`note` | `call` | `email` | `meeting` | `system`), `summary`, `created_by`, `created_at`
- `settings`: `key`, `value` (company name, CRM title, subdomain URL, currency symbol)

## Subdomain Deployment Strategy

Designed to run behind Nginx or Caddy on a dedicated subdomain (e.g. `https://crm.yourcompany.com`) with `TRUST_PROXY=true`, secure `HttpOnly; SameSite=Lax` cookies, and persistent SQLite volume mounting (`./data/crm.db`).
