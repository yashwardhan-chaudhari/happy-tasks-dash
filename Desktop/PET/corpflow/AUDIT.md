# CorpFlow Pre-Refactor Audit

> **This file was written BEFORE any schema changes were made.**
> It serves as the contract for the refactor work in this branch.

---

## What CorpFlow Does

CorpFlow is a B2B SaaS workforce management API. It allows companies (tenants) to manage
employees, projects, and billing. Multiple companies share the same database instance.

---

## Problem 1 — `users` table has no `tenant_id` column

**Table:** `users`  
**Line:** Schema definition  
**Problem:** There is no `tenant_id` column. A query like `SELECT * FROM users WHERE email = $1`
returns matching rows from any company, not just the requesting company's data.  
**Consequence:** Client A can read Client B's employee salary records and personal information.
One missing WHERE clause causes a full cross-tenant data breach.

---

## Problem 2 — `projects` table has no `tenant_id` column

**Table:** `projects`  
**Line:** Schema definition  
**Problem:** Projects have no tenant scoping. `SELECT * FROM projects` returns every project
across all tenants.  
**Consequence:** A manager at Company A can see — and potentially modify — projects belonging
to Company B and Company C.

---

## Problem 3 — `billing_details` table has no `tenant_id` column

**Table:** `billing_details`  
**Line:** Schema definition  
**Problem:** Billing records (card numbers, bank details, invoice data) have no tenant anchor.  
**Consequence:** Financial data for every company is accessible to any authenticated user with
any tenant's credentials.

---

## Problem 4 — `salary` field is visible to all roles

**Table:** `users`  
**Column:** `salary DECIMAL(10,2)`  
**Problem:** The salary column is returned in every `SELECT *` query regardless of who is asking.  
**Consequence:** A regular employee can query `/users` and see their manager's salary, their
CEO's salary, and everyone else's salary across the entire table.

---

## Problem 5 — `billing_details` sensitive fields are unprotected

**Table:** `billing_details`  
**Columns:** `card_last4`, `bank_account`, `billing_email`  
**Problem:** No role filtering — any authenticated user can retrieve full billing records.  
**Consequence:** Financial data exposed to non-admin roles.

---

## Problem 6 — No role-based access control in API responses

**All routes returning user or project data**  
**Problem:** API routes return raw database rows (`res.json(rows)`). No field filtering is
applied before sending the response.  
**Consequence:** Sensitive fields (salary, billing data) appear in every API response body
regardless of whether the requesting user's role should have access.

---

## Problem 7 — No composite indexes on tenant-scoped columns

**Tables:** `users`, `projects`, `billing_details`  
**Problem:** No indexes exist on `tenant_id` (which doesn't exist yet) or on columns used in
tenant-scoped WHERE clauses.  
**Consequence:** At 100 tenants × 10,000 rows each, every tenant-scoped query will full-scan
1,000,000 rows to return 10 records. Query performance collapses at scale.

---

## Problem 8 — Foreign keys do not enforce tenant boundaries

**Foreign key:** `projects.owner_id → users.id`  
**Problem:** A project can reference any user in the database, regardless of tenant. There is
no constraint preventing a project in Tenant A from being owned by a user in Tenant B.  
**Consequence:** Cross-tenant data corruption is possible through normal insert operations.

---

## Problem 9 — Email uniqueness is global, not per-tenant

**Table:** `users`  
**Constraint:** `UNIQUE(email)` (implicit from most broken schemas)  
**Problem:** Two separate companies cannot have employees with the same email address.  
**Consequence:** Onboarding fails for legitimate users, and email lookups may inadvertently
return results across tenant boundaries.

---

## Sensitive Fields Inventory

The following fields require restricted access (admin-only unless stated):

| Table            | Field           | Sensitivity Level | Allowed Roles     |
|------------------|-----------------|-------------------|-------------------|
| users            | salary          | HIGH              | admin only        |
| billing_details  | card_last4      | HIGH              | admin only        |
| billing_details  | bank_account    | HIGH              | admin only        |
| billing_details  | billing_email   | MEDIUM            | admin only        |
| users            | email           | MEDIUM            | admin, manager (own team) |
| users            | role            | LOW               | admin, manager    |

---

## Role Access Matrix (Pre-Refactor vs Required)

| Resource                  | Current State         | Required State                                  |
|---------------------------|-----------------------|-------------------------------------------------|
| All users (any tenant)    | ✅ visible to all     | ❌ must be scoped to own tenant only             |
| salary field              | ✅ visible to all     | ❌ admin only                                    |
| billing_details           | ✅ visible to all     | ❌ admin only                                    |
| Projects (any tenant)     | ✅ visible to all     | ❌ scoped: admin=all, manager=team, user=assigned|
| Other users' profiles     | ✅ visible to all     | ❌ user sees own only                            |

---

## Fix Contract

Everything listed above will be fixed in this branch. The schema changes required are:

1. Add `tenants` table as the root anchor
2. Add `tenant_id NOT NULL` foreign key to `users`, `projects`, `billing_details`
3. Change email uniqueness to `UNIQUE(email, tenant_id)`
4. Add role CHECK constraint: `('admin', 'manager', 'user')`
5. Add composite indexes: `(tenant_id)` on all tenant-specific tables, `(tenant_id, email)` on users
6. Update all API routes to filter by `tenant_id` from authenticated user context
7. Map API responses to role-appropriate objects before sending (remove salary/billing for non-admins)
8. Write SECURITY.md documenting all decisions

---

*Audit written: before any schema changes*  
*Author: Yashwardhan Chaudhari*
