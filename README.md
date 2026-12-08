# AmpEdge CRM — AmpEdge Solution

A self-hosted, full-stack CRM inspired by **Salesforce**, **Zoho CRM**, and **Bitrix24**, built for **AmpEdge Solution**'s internal customer operations and ready to deploy on your own subdomain (for example, `https://crm.ampedgesolution.com`).

## Features Implemented

- **Executive Dashboard:** Open pipeline value, weighted revenue forecast, closed-won revenue, win rate, interactive stage funnel, upcoming follow-ups, and team activity stream.
- **Leads & 1-Click Conversion:** Lead capture, source tracking, lead scoring (0–100), and Salesforce/Zoho-style conversion into an Account, Contact, and Deal.
- **Deals Kanban Pipeline & List View:** Drag-and-drop deals across stages (`Discovery`, `Qualification`, `Proposal`, `Negotiation`, `Closed Won`, `Closed Lost`) with automatic probability updates and stage totals.
- **Contacts & Accounts:** Relational company directory linked to contacts, deals, and support cases.
- **Tasks & Support Cases:** Priority queues, status filtering, 1-click completion, and customer ticket management.
- **Slide-Over Detail Drawer & Activity Timeline:** Inspect any record and log Calls, Emails, Meetings, and Notes.
- **Role-Based Auth & CSV Exports:** Salted PBKDF2 passwords, HMAC-signed `HttpOnly` session cookies, Admin/Manager/Rep roles, workspace branding settings, and CSV export per module.

## Quick Start (Local)

Requires **Node.js 22.13+** (tested on Node 24 with built-in `node:sqlite` — zero external npm packages required).

```bash
cp .env.example .env
node server.js
```

Open `http://localhost:4000` in your browser.

### Admin Authentication
- The permanent Admin account is configured via `.env` (`ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`) and uses PBKDF2-SHA256 salted hashing.
- Demo accounts and quick-login buttons have been removed for production security.

## Subdomain Deployment (`crm.yourcompany.com`)

1. Point an `A` or `CNAME` DNS record for `crm.yourcompany.com` to your server IP.
2. Copy `.env.example` to `.env`, set `APP_URL=https://crm.yourcompany.com`, `TRUST_PROXY=true`, and generate a strong `SESSION_SECRET`.
3. Run the app with `node server.js` (or `docker build -f deploy/Dockerfile -t company-crm .`).
4. Place `deploy/Caddyfile` (auto-HTTPS) or `deploy/nginx-subdomain.conf` in front of port `4000`.

## Running Tests

```bash
node --test tests/*.test.js
```
