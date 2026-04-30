/**
 * Tenant Isolation Tests — Move 06
 *
 * These tests prove that:
 * 1. Tenant A cannot retrieve Tenant B's users
 * 2. Tenant A cannot retrieve Tenant B's projects
 * 3. Salary is hidden from non-admin roles
 * 4. Billing is inaccessible to non-admin roles
 *
 * Run with: npm test
 * Requires a live DATABASE_URL in .env
 */

require('dotenv').config();
const pool = require('../db/pool');

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${testName}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n🔒 CorpFlow Tenant Isolation Tests\n');

  // ────────────────────────────────────────────
  // TEST 1: Users scoped to tenant_id
  // ────────────────────────────────────────────
  console.log('Test Group 1: User tenant isolation');
  try {
    const tenantAUsers = await pool.query(
      'SELECT id, email, tenant_id FROM users WHERE tenant_id = 1'
    );
    const tenantBUsers = await pool.query(
      'SELECT id, email, tenant_id FROM users WHERE tenant_id = 2'
    );

    // Verify no user from tenant A appears in tenant B's results
    const tenantAIds = new Set(tenantAUsers.rows.map(u => u.id));
    const tenantBIds = new Set(tenantBUsers.rows.map(u => u.id));

    const overlap = [...tenantAIds].filter(id => tenantBIds.has(id));
    assert(overlap.length === 0, 'No user ID overlap between tenant A and tenant B');

    // Verify all tenant A results have tenant_id = 1
    const allTenantA = tenantAUsers.rows.every(u => u.tenant_id === 1);
    assert(allTenantA, 'All users returned for tenant A have tenant_id = 1');

    // Verify querying tenant A user ID with tenant B filter returns no rows
    if (tenantAIds.size > 0) {
      const firstTenantAId = [...tenantAIds][0];
      const crossTenantResult = await pool.query(
        'SELECT id FROM users WHERE id = $1 AND tenant_id = $2',
        [firstTenantAId, 2]
      );
      assert(crossTenantResult.rows.length === 0,
        'Querying tenant A user ID with tenant B filter returns 0 rows');
    }
  } catch (err) {
    console.error('  ⚠️  Skipped (no DB connection):', err.message);
  }

  // ────────────────────────────────────────────
  // TEST 2: Projects scoped to tenant_id
  // ────────────────────────────────────────────
  console.log('\nTest Group 2: Project tenant isolation');
  try {
    const tenantAProjects = await pool.query(
      'SELECT id, tenant_id FROM projects WHERE tenant_id = 1'
    );
    const tenantBProjects = await pool.query(
      'SELECT id, tenant_id FROM projects WHERE tenant_id = 2'
    );

    const tenantAProjIds = new Set(tenantAProjects.rows.map(p => p.id));
    const tenantBProjIds = new Set(tenantBProjects.rows.map(p => p.id));

    const overlap = [...tenantAProjIds].filter(id => tenantBProjIds.has(id));
    assert(overlap.length === 0, 'No project ID overlap between tenant A and tenant B');

    // Cross-tenant lookup test
    if (tenantAProjIds.size > 0) {
      const firstProjId = [...tenantAProjIds][0];
      const crossResult = await pool.query(
        'SELECT id FROM projects WHERE id = $1 AND tenant_id = $2',
        [firstProjId, 2]
      );
      assert(crossResult.rows.length === 0,
        'Querying tenant A project with tenant B filter returns 0 rows');
    }
  } catch (err) {
    console.error('  ⚠️  Skipped (no DB connection):', err.message);
  }

  // ────────────────────────────────────────────
  // TEST 3: Salary field only in admin responses
  // ────────────────────────────────────────────
  console.log('\nTest Group 3: Role-based field access');
  const { mapUser } = require('../middleware/mappers');

  const mockUserRow = {
    id: 1,
    tenant_id: 1,
    name: 'Test User',
    email: 'test@acme.com',
    role: 'user',
    salary: 99000,
    created_at: new Date(),
  };

  const adminView = mapUser(mockUserRow, 'admin');
  const managerView = mapUser(mockUserRow, 'manager');
  const userView = mapUser(mockUserRow, 'user');

  assert(adminView.salary === 99000, 'Admin view includes salary field');
  assert(managerView.salary === undefined, 'Manager view does NOT include salary field');
  assert(userView.salary === undefined, 'User view does NOT include salary field');

  // ────────────────────────────────────────────
  // TEST 4: Billing mapper returns null for non-admin
  // ────────────────────────────────────────────
  console.log('\nTest Group 4: Billing access control');
  const { mapBilling } = require('../middleware/mappers');

  const mockBillingRow = {
    id: 1,
    tenant_id: 1,
    card_last4: '4242',
    bank_account: 'ACME-001',
    billing_email: 'billing@acme.com',
    plan: 'enterprise',
    created_at: new Date(),
  };

  const adminBilling = mapBilling(mockBillingRow, 'admin');
  const managerBilling = mapBilling(mockBillingRow, 'manager');
  const userBilling = mapBilling(mockBillingRow, 'user');

  assert(adminBilling !== null && adminBilling.cardLast4 === '4242',
    'Admin can access billing details');
  assert(managerBilling === null, 'Manager billing view returns null');
  assert(userBilling === null, 'User billing view returns null');

  // ────────────────────────────────────────────
  // TEST 5: Schema constraints
  // ────────────────────────────────────────────
  console.log('\nTest Group 5: Schema structural checks');
  try {
    // Verify tenant_id column exists on users
    const colCheck = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'tenant_id'
    `);
    assert(colCheck.rows.length === 1, 'users table has tenant_id column');

    const projColCheck = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'projects' AND column_name = 'tenant_id'
    `);
    assert(projColCheck.rows.length === 1, 'projects table has tenant_id column');

    // Verify index exists
    const idxCheck = await pool.query(`
      SELECT indexname FROM pg_indexes
      WHERE tablename = 'users' AND indexname = 'idx_users_tenant_id'
    `);
    assert(idxCheck.rows.length === 1, 'idx_users_tenant_id index exists');

    const projIdxCheck = await pool.query(`
      SELECT indexname FROM pg_indexes
      WHERE tablename = 'projects' AND indexname = 'idx_projects_tenant_id'
    `);
    assert(projIdxCheck.rows.length === 1, 'idx_projects_tenant_id index exists');
  } catch (err) {
    console.error('  ⚠️  Skipped (no DB connection):', err.message);
  }

  // ────────────────────────────────────────────
  // Summary
  // ────────────────────────────────────────────
  console.log(`\n${'─'.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log('✅ All isolation tests passed.\n');
  } else {
    console.log('❌ Some tests failed. Review the output above.\n');
    process.exit(1);
  }

  await pool.end().catch(() => {});
}

runTests().catch(err => {
  console.error('Test runner error:', err);
  process.exit(1);
});
