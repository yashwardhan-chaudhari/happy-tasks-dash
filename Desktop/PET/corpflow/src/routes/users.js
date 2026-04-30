const express = require('express');
const pool = require('../db/pool');
const { authenticate, requireRole } = require('../middleware/auth');
const { mapUser } = require('../middleware/mappers');

const router = express.Router();
router.use(authenticate);

/**
 * GET /users
 * Role-based access:
 *   admin   — all users in the tenant
 *   manager — all users in the tenant (salary filtered out in mapper)
 *   user    — own profile only
 *
 * SECURITY: ALL queries include WHERE tenant_id = $1 from req.user.tenantId (from JWT).
 * A user cannot request a different tenant's data because tenantId comes from the
 * verified token, not from request parameters.
 */
router.get('/', async (req, res) => {
  try {
    let users;

    if (req.user.role === 'user') {
      // Users see only their own profile
      const result = await pool.query(
        'SELECT * FROM users WHERE tenant_id = $1 AND id = $2',
        [req.user.tenantId, req.user.id]
      );
      users = result.rows;
    } else {
      // admin and manager see all users in the tenant
      // ✅ tenant_id filter is ALWAYS present
      const result = await pool.query(
        'SELECT * FROM users WHERE tenant_id = $1 ORDER BY created_at DESC',
        [req.user.tenantId]
      );
      users = result.rows;
    }

    // ✅ Map response — sensitive fields filtered by role BEFORE sending
    const safeUsers = users.map(u => mapUser(u, req.user.role));
    res.json(safeUsers);
  } catch (err) {
    console.error('GET /users error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /users/:id
 * Returns a single user.
 * - admin/manager: can request any user in their tenant
 * - user: can only request their own profile
 */
router.get('/:id', async (req, res) => {
  const targetId = parseInt(req.params.id);

  // Non-admin/manager users can only view their own profile
  if (req.user.role === 'user' && targetId !== req.user.id) {
    return res.status(403).json({ error: 'You can only view your own profile' });
  }

  try {
    // ✅ tenant_id in WHERE clause ensures cross-tenant lookup is impossible
    const result = await pool.query(
      'SELECT * FROM users WHERE id = $1 AND tenant_id = $2',
      [targetId, req.user.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(mapUser(result.rows[0], req.user.role));
  } catch (err) {
    console.error('GET /users/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /users
 * Admin only — create a new user in the tenant.
 */
router.post('/', requireRole('admin'), async (req, res) => {
  const bcrypt = require('bcryptjs');
  const { name, email, password, role, salary } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'name, email, password, and role are required' });
  }

  if (!['admin', 'manager', 'user'].includes(role)) {
    return res.status(400).json({ error: 'role must be admin, manager, or user' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);

    // ✅ tenant_id comes from the authenticated admin's token — not from request body
    const result = await pool.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role, salary)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.user.tenantId, name, email, passwordHash, role, salary || null]
    );

    res.status(201).json(mapUser(result.rows[0], req.user.role));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A user with this email already exists in your organisation' });
    }
    console.error('POST /users error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PATCH /users/:id/salary
 * Admin only — update a user's salary.
 */
router.patch('/:id/salary', requireRole('admin'), async (req, res) => {
  const { salary } = req.body;
  const targetId = parseInt(req.params.id);

  try {
    // ✅ tenant_id guard prevents updating users from other tenants
    const result = await pool.query(
      'UPDATE users SET salary = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *',
      [salary, targetId, req.user.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(mapUser(result.rows[0], req.user.role));
  } catch (err) {
    console.error('PATCH /users/:id/salary error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
