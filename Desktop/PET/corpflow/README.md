# CorpFlow — Multi-Tenant SaaS Workforce Management API

> **Kalvium Project Engineering | Challenge 4.13**  
> Refactored from a broken single-tenant schema to a fully isolated multi-tenant architecture with RBAC.

---

## Live Deployment

> **Deploy URL:** *(Add after deploying to Render/Railway)*  
> Health check: `GET /health`

---

## What Changed

The original CorpFlow schema had **no tenant isolation** — a single missing WHERE clause would expose
every company's salary data, billing details, and project information to any authenticated user.

This refactor implements all Seven Moves:

| Move | What Was Done |
|------|---------------|
| 1 — Pre-Refactor Audit | See [AUDIT.md](./AUDIT.md) — 9 structural problems documented before any code change |
| 2 — Tenant Identification | `tenants` table added; `tenant_id NOT NULL` on all tenant-specific tables |
| 3 — Tenant Boundaries | Foreign key inserts verified against `tenant_id`; cross-tenant assignment blocked at API layer |
| 4 — Sensitive Fields | `salary`, `card_last4`, `bank_account`, `billing_email` marked and restricted |
| 5 — Role-Based Access | 3-role model (admin/manager/user) enforced at route + mapper level |
| 6 — Secure API Responses | All routes use `mapUser`/`mapProject`/`mapBilling` — no raw DB rows sent to clients |
| 7 — Indexes + Security Docs | 6 composite indexes added; see [SECURITY.md](./SECURITY.md) |

---

## Architecture

```
corpflow/
├── schema.sql              ← Fixed tenant-isolated schema with indexes
├── schema.original.sql     ← Original broken schema (reference only)
├── AUDIT.md                ← Pre-refactor audit (committed before any changes)
├── SECURITY.md             ← Security design decisions
└── src/
    ├── index.js            ← Express app entry point
    ├── db/
    │   ├── pool.js         ← PostgreSQL connection pool
    │   └── init.js         ← DB initialization script
    ├── middleware/
    │   ├── auth.js         ← JWT authentication + role guards
    │   └── mappers.js      ← Role-based response field filtering
    ├── routes/
    │   ├── auth.js         ← POST /auth/login
    │   ├── users.js        ← GET/POST /users (tenant-scoped)
    │   ├── projects.js     ← GET/POST /projects (tenant-scoped)
    │   └── billing.js      ← GET/PATCH /billing (admin only)
    └── tests/
        └── isolation.test.js ← Tenant isolation verification tests
```

---

## Setup

```bash
# 1. Clone and install
cd corpflow
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your PostgreSQL DATABASE_URL and JWT_SECRET

# 3. Initialize the database
npm run db:init

# 4. Start the server
npm start

# 5. Run isolation tests
npm test
```

---

## API Endpoints

### Auth
```
POST /auth/login
Body: { email, password, tenantSlug }
Returns: { token, user }
```

### Users
```
GET  /users          → Role-scoped user list (tenant-isolated)
GET  /users/:id      → Single user (tenant-isolated)
POST /users          → Create user (admin only)
PATCH /users/:id/salary → Update salary (admin only)
```

### Projects
```
GET  /projects        → Role-scoped project list (tenant-isolated)
GET  /projects/:id    → Single project (tenant-isolated)
POST /projects        → Create project (admin or manager)
POST /projects/:id/members → Add member (admin or manager, same-tenant user only)
```

### Billing
```
GET   /billing  → Billing details (admin only)
PATCH /billing  → Update billing (admin only)
```

---

## Role-Based Access Summary

| Resource          | admin | manager | user (self only) |
|-------------------|-------|---------|-----------------|
| All users         | ✅    | ✅      | ❌              |
| Own profile       | ✅    | ✅      | ✅              |
| Salary field      | ✅    | ❌      | ❌              |
| All projects      | ✅    | ✅      | ❌              |
| Assigned projects | ✅    | ✅      | ✅              |
| Billing details   | ✅    | ❌      | ❌              |

---

## Deployment (Render)

1. Go to [render.com](https://render.com) → New Web Service
2. Connect your GitHub repo
3. Set root directory to `corpflow`
4. Build command: `npm install`
5. Start command: `npm start`
6. Add environment variables from `.env.example` in the Render dashboard
7. Add your PostgreSQL `DATABASE_URL` (Render provides free PostgreSQL)

---

## Key Security Principle

> *"Security is not a feature you add to a schema. It is a property of the schema's design."*

The tenant boundary is enforced structurally — `tenant_id NOT NULL` means the query
**cannot reach another tenant's data** even if application-level guards fail.
The schema fails safely by design.

See [SECURITY.md](./SECURITY.md) for full documentation of risks and mitigations.
