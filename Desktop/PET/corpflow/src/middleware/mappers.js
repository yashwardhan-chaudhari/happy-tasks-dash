/**
 * Response mappers — NEVER send raw DB rows to clients.
 *
 * SECURITY RULE: Every route that returns user or project data must pass
 * the DB row through a mapper before calling res.json().
 *
 * The mapper removes sensitive fields based on the requesting user's role.
 * This is the Move 05 and Move 06 implementation.
 */

/**
 * Maps a user DB row to a safe response object.
 *
 * Role-based access:
 *   admin   — sees all fields including salary
 *   manager — sees id, name, email, role (NO salary)
 *   user    — sees id, name, email, role (NO salary)
 *
 * @param {Object} dbRow - Raw user row from database
 * @param {string} requestingRole - Role of the user making the request
 * @returns {Object} Safe user object for API response
 */
function mapUser(dbRow, requestingRole) {
  const base = {
    id: dbRow.id,
    tenantId: dbRow.tenant_id,
    name: dbRow.name,
    email: dbRow.email,
    role: dbRow.role,
    createdAt: dbRow.created_at,
  };

  // salary is ONLY included for admin role
  if (requestingRole === 'admin') {
    base.salary = dbRow.salary;
  }

  return base;
}

/**
 * Maps a billing_details DB row to a safe response object.
 *
 * Role-based access:
 *   admin   — sees all billing fields
 *   manager — denied entirely (routes should reject at middleware level)
 *   user    — denied entirely
 *
 * @param {Object} dbRow - Raw billing row from database
 * @param {string} requestingRole - Role of the user making the request
 * @returns {Object|null} Safe billing object, or null if unauthorized
 */
function mapBilling(dbRow, requestingRole) {
  if (requestingRole !== 'admin') {
    return null; // Should not be reached if route is guarded with requireRole('admin')
  }

  return {
    id: dbRow.id,
    tenantId: dbRow.tenant_id,
    cardLast4: dbRow.card_last4,
    bankAccount: dbRow.bank_account,
    billingEmail: dbRow.billing_email,
    plan: dbRow.plan,
    createdAt: dbRow.created_at,
  };
}

/**
 * Maps a project DB row to a safe response object.
 * Projects have no sensitive fields — all roles see the same structure.
 *
 * @param {Object} dbRow - Raw project row from database
 * @returns {Object} Safe project object for API response
 */
function mapProject(dbRow) {
  return {
    id: dbRow.id,
    tenantId: dbRow.tenant_id,
    title: dbRow.title,
    description: dbRow.description,
    ownerId: dbRow.owner_id,
    status: dbRow.status,
    createdAt: dbRow.created_at,
  };
}

module.exports = { mapUser, mapBilling, mapProject };
