-- ❌ ORIGINAL BROKEN SCHEMA — DO NOT USE IN PRODUCTION
-- This file is kept for reference to show the pre-refactor state.
-- See schema.sql for the fixed, tenant-isolated version.

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(100),
  salary DECIMAL(10,2),     -- 🚨 Sensitive. No protection.
  role VARCHAR(20)           -- 'admin', 'manager', 'user'
);

CREATE TABLE projects (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200),
  owner_id INTEGER REFERENCES users(id)
  -- 🚨 No tenant_id. Any user can see any project.
);

CREATE TABLE billing_details (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  card_last4 VARCHAR(4),     -- 🚨 No tenant scope, no role protection
  bank_account VARCHAR(50),  -- 🚨 Exposed to all roles
  billing_email VARCHAR(100)
);

-- Problems with this schema (see AUDIT.md for full list):
-- 1. No tenants table. No tenant_id on any table.
-- 2. SELECT * FROM users returns ALL users across ALL companies.
-- 3. salary field visible to every role with no restriction.
-- 4. billing_details financial data exposed to all authenticated users.
-- 5. No indexes — full table scans at scale.
-- 6. Foreign keys don't enforce tenant boundaries.
-- 7. Email uniqueness is global, not per-tenant.
