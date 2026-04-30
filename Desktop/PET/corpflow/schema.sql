-- ✅ FIXED SCHEMA — TENANT-ISOLATED, ROLE-AWARE, INDEXED
-- CorpFlow SaaS Workforce Management API
-- Refactored: Multi-tenant isolation + RBAC + composite indexes

-- ============================================================
-- TENANTS — Root anchor for all tenant-specific data
-- ============================================================
CREATE TABLE tenants (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,  -- e.g. "acme-corp" used in subdomains
  created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- USERS — Every user belongs to exactly one tenant
-- ============================================================
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,  -- ✅ Isolation key
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'manager', 'user')),  -- ✅ Role enforced at DB level
  salary DECIMAL(10,2),  -- 🔒 Sensitive — admin only (filtered in API layer)
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(email, tenant_id)  -- ✅ Unique per tenant, not globally
);

-- ============================================================
-- PROJECTS — Every project belongs to exactly one tenant
-- ============================================================
CREATE TABLE projects (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,  -- ✅ Isolation key
  title VARCHAR(200) NOT NULL,
  description TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- PROJECT_MEMBERS — Track which users are assigned to which projects
-- ============================================================
CREATE TABLE project_members (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,  -- ✅ Isolation key
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(project_id, user_id)
);

-- ============================================================
-- BILLING_DETAILS — Financial data, admin-only access
-- ============================================================
CREATE TABLE billing_details (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,  -- ✅ Isolation key
  card_last4 VARCHAR(4),       -- 🔒 Sensitive — admin only
  bank_account VARCHAR(50),    -- 🔒 Sensitive — admin only
  billing_email VARCHAR(100),  -- 🔒 Sensitive — admin only
  plan VARCHAR(50) NOT NULL DEFAULT 'starter',
  created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- INDEXES — Performance for tenant-scoped queries
-- Without indexes, every tenant query scans the full table.
-- At 100 tenants × 10,000 rows = 1,000,000 rows scanned for 10 results.
-- ============================================================

-- Users: tenant isolation + email lookup
CREATE INDEX idx_users_tenant_id ON users(tenant_id);
CREATE INDEX idx_users_tenant_email ON users(tenant_id, email);

-- Projects: tenant isolation + status filtering
CREATE INDEX idx_projects_tenant_id ON projects(tenant_id);
CREATE INDEX idx_projects_tenant_owner ON projects(tenant_id, owner_id);
CREATE INDEX idx_projects_tenant_status ON projects(tenant_id, status);

-- Project members: tenant + project lookup + user lookup
CREATE INDEX idx_project_members_tenant_id ON project_members(tenant_id);
CREATE INDEX idx_project_members_project ON project_members(project_id);
CREATE INDEX idx_project_members_user ON project_members(user_id);

-- Billing: tenant isolation (one record per tenant expected, but indexed for safety)
CREATE INDEX idx_billing_tenant_id ON billing_details(tenant_id);

-- ============================================================
-- SEED DATA — Two isolated tenants for testing
-- ============================================================
INSERT INTO tenants (name, slug) VALUES
  ('Acme Corporation', 'acme-corp'),
  ('Globex Industries', 'globex-industries');

-- Acme users (tenant_id = 1)
INSERT INTO users (tenant_id, name, email, password_hash, role, salary) VALUES
  (1, 'Alice Admin', 'alice@acme.com', '$2b$10$placeholder_hash_1', 'admin', 120000.00),
  (1, 'Bob Manager', 'bob@acme.com', '$2b$10$placeholder_hash_2', 'manager', 85000.00),
  (1, 'Carol User', 'carol@acme.com', '$2b$10$placeholder_hash_3', 'user', 60000.00);

-- Globex users (tenant_id = 2) — same email as Carol to verify per-tenant uniqueness works
INSERT INTO users (tenant_id, name, email, password_hash, role, salary) VALUES
  (2, 'Dave Admin', 'dave@globex.com', '$2b$10$placeholder_hash_4', 'admin', 130000.00),
  (2, 'Eve Manager', 'eve@globex.com', '$2b$10$placeholder_hash_5', 'manager', 90000.00),
  (2, 'Carol Worker', 'carol@globex.com', '$2b$10$placeholder_hash_6', 'user', 55000.00);

-- Acme projects (tenant_id = 1, owner = Alice)
INSERT INTO projects (tenant_id, title, description, owner_id) VALUES
  (1, 'Acme Product Launch', 'Q3 product release', 1),
  (1, 'Acme Infrastructure Upgrade', 'Migrate to cloud', 2);

-- Globex projects (tenant_id = 2, owner = Dave)
INSERT INTO projects (tenant_id, title, description, owner_id) VALUES
  (2, 'Globex Platform Redesign', 'New UX overhaul', 4),
  (2, 'Globex Compliance Audit', '2024 SOC2 audit', 5);

-- Billing details
INSERT INTO billing_details (tenant_id, card_last4, bank_account, billing_email, plan) VALUES
  (1, '4242', 'ACME-BANK-001', 'billing@acme.com', 'enterprise'),
  (2, '5555', 'GLOBEX-BANK-002', 'billing@globex.com', 'pro');
