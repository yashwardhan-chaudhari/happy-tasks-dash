# SECURITY.md — CorpFlow Security Design Decisions

> This document records every security-relevant design decision made during the
> multi-tenant refactor of the CorpFlow schema. It corresponds to Move 07 of the
> Seven Moves checklist.

---

## 1. Sensitive Fields

### What is sensitive and why

| Table            | Field           | Sensitivity | Reason                                                                 |
|------------------|-----------------|-------------|------------------------------------------------------------------------|
| `users`          | `salary`        | HIGH        | Personal financial data. Legal exposure if leaked across employees.    |
| `billing_details`| `card_last4`    | HIGH        | Payment card data. Triggers PCI-DSS obligations if mishandled.         |
| `billing_details`| `bank_account`  | HIGH        | Bank account identifiers. Direct financial fraud vector.               |
| `billing_details`| `billing_email` | MEDIUM      | Can be used for phishing or account takeover.                          |
| `users`          | `password_hash` | HIGH        | Never returned in any API response under any circumstance.             |
| `users`          | `email`         | MEDIUM      | PII under GDPR. Returned to admin/manager only.                        |

### How sensitive fields are protected

Sensitive fields are never removed from the database. They live in the schema as normal columns.
Protection is enforced in **two layers**:

**Layer 1 — Role check at the route level** (`requireRole` middleware)  
Routes for billing data require `role = 'admin'` before the handler even runs.
A 403 is returned before any database query is executed.

**Layer 2 — Response mapper before `res.json()`** (`src/middleware/mappers.js`)  
Every route that returns user data calls `mapUser(row, requestingRole)` before sending.
If `requestingRole !== 'admin'`, the `salary` field is omitted from the returned object.
This means even if a route guard is accidentally bypassed, the field still won't appear in the response.

---

## 2. Tenant Boundary Queries

### How tenant isolation works

The `tenant_id` column exists on every tenant-specific table:
- `users.tenant_id`
- `projects.tenant_id`
- `project_members.tenant_id`
- `billing_details.tenant_id`

Every query that reads tenant data includes `WHERE tenant_id = $1` where `$1` is
`req.user.tenantId` — a value that comes from the **verified JWT**, not from request parameters.

**Why the JWT matters:** If `tenant_id` came from the request body (e.g. `req.body.tenantId`),
a malicious user could set it to any value and access any tenant's data. By embedding it in
a server-signed JWT, the tenant boundary cannot be spoofed without the server's secret.

### Query patterns — before and after

```sql
-- ❌ BEFORE: No tenant filter. Returns all users from all tenants.
SELECT * FROM users;

-- ✅ AFTER: Tenant-scoped. Returns only users from the requesting tenant.
SELECT * FROM users WHERE tenant_id = $1;
```

```sql
-- ❌ BEFORE: Cross-tenant project lookup possible.
SELECT * FROM projects WHERE id = $1;

-- ✅ AFTER: tenant_id in WHERE means a project ID from another tenant returns 0 rows.
SELECT * FROM projects WHERE id = $1 AND tenant_id = $2;
```

---

## 3. Cross-Tenant Risks and Mitigations

### Risk 1 — JOIN without tenant boundary check

**Risk:** A JOIN between `projects` and `users` that only filters one side:
```sql
-- ❌ DANGEROUS: tenant filter on projects but not on the users join
SELECT p.*, u.name
FROM projects p
JOIN users u ON u.id = p.owner_id
WHERE p.tenant_id = $1;
```
A user from Tenant B with an `id` that happens to match a foreign key in Tenant A's project
table would be returned in the response.

**Mitigation:** All JOINs that cross table boundaries include a tenant condition on the joined
table, or rely on the fact that `owner_id` can only reference a user in the same tenant
(enforced at insert time in `POST /projects/:id/members`).

### Risk 2 — Member assignment across tenants

**Risk:** An admin at Tenant A adds a user from Tenant B as a project member.
This would cause `project_members` to hold a cross-tenant relationship, and subsequent
JOIN queries would return data from outside the tenant boundary.

**Mitigation:** `POST /projects/:id/members` explicitly verifies both the project and the
target user belong to `req.user.tenantId` before inserting:
```js
// Verify user being added belongs to this same tenant
const userCheck = await pool.query(
  'SELECT id FROM users WHERE id = $1 AND tenant_id = $2',
  [userId, req.user.tenantId]
);
if (userCheck.rows.length === 0) return 404;
```

### Risk 3 — Email-based user lookup without tenant scope

**Risk:** If user lookup for authentication were done by email alone:
```sql
SELECT * FROM users WHERE email = $1;
```
A user with email `carol@company.com` at Tenant A would return the same row as
`carol@company.com` at Tenant B if both exist — potentially authenticating the
wrong user or granting cross-tenant session tokens.

**Mitigation:** The login query always includes both `email` and `tenant_id`:
```sql
SELECT * FROM users WHERE email = $1 AND tenant_id = $2;
```
The tenant is resolved first by `tenantSlug` from the login body,
making cross-tenant email collisions impossible.

### Risk 4 — Raw row responses leaking fields

**Risk:** `res.json(rows)` or `res.json(rows[0])` sends every column including
`salary`, `password_hash`, and billing fields to whoever called the route.

**Mitigation:** Every route passes data through a mapper (`mapUser`, `mapProject`, `mapBilling`)
before calling `res.json()`. `password_hash` is never included in any mapper output.

---

## 4. Indexes and Their Security Connection

Performance and security are linked for multi-tenant schemas.

Without indexes on `tenant_id`, a tenant-scoped query causes a full table scan.
At scale, this opens a **denial-of-service vector**: an attacker (or a noisy tenant)
can issue queries that consume enough DB CPU to degrade service for all tenants.

Indexes added:
```sql
CREATE INDEX idx_users_tenant_id ON users(tenant_id);
CREATE INDEX idx_users_tenant_email ON users(tenant_id, email);
CREATE INDEX idx_projects_tenant_id ON projects(tenant_id);
CREATE INDEX idx_projects_tenant_owner ON projects(tenant_id, owner_id);
CREATE INDEX idx_project_members_tenant_id ON project_members(tenant_id);
CREATE INDEX idx_billing_tenant_id ON billing_details(tenant_id);
```

The composite `(tenant_id, email)` index on users means the login query
(`WHERE email = $1 AND tenant_id = $2`) is served by a single index seek
rather than a scan, even at millions of users.

---

## 5. Role Definitions

| Role    | Users visible         | Projects visible              | Salary | Billing |
|---------|----------------------|-------------------------------|--------|---------|
| admin   | All in tenant        | All in tenant                 | ✅ Yes | ✅ Yes  |
| manager | All in tenant        | All in tenant                 | ❌ No  | ❌ No   |
| user    | Own profile only     | Assigned projects only        | ❌ No  | ❌ No   |

Role values are enforced at the database level with a CHECK constraint:
```sql
role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'manager', 'user'))
```
This prevents invalid roles from being inserted even if the application layer validation
is bypassed.

---

## 6. What This Schema Does NOT Cover (Future Work)

- **Row-Level Security (RLS):** PostgreSQL RLS could enforce tenant isolation at the DB driver
  level, making it impossible to query without a tenant filter even in raw psql sessions.
  This is the strongest possible isolation but adds deployment complexity.
- **Audit logging:** Changes to salary, billing, and role fields are not currently logged.
  An audit trail table should record who changed what and when.
- **Field encryption at rest:** Salary and billing fields are stored in plaintext.
  Sensitive columns should be encrypted with a per-tenant key using `pgcrypto` or application-level encryption.
- **Rate limiting:** No per-tenant query rate limiting currently implemented.

---

*Security documentation written by: Yashwardhan Chaudhari*  
*As part of: Kalvium Project Engineering — Challenge 4.13*
