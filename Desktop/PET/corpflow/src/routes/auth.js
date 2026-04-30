const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');

const router = express.Router();

/**
 * POST /auth/login
 * Returns a JWT containing userId, tenantId, role, email.
 * The tenantId in the JWT is the single source of truth for tenant isolation.
 */
router.post('/login', async (req, res) => {
  const { email, password, tenantSlug } = req.body;

  if (!email || !password || !tenantSlug) {
    return res.status(400).json({ error: 'email, password, and tenantSlug are required' });
  }

  try {
    // ✅ Resolve tenant by slug first
    const tenantResult = await pool.query(
      'SELECT id FROM tenants WHERE slug = $1',
      [tenantSlug]
    );

    if (tenantResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const tenantId = tenantResult.rows[0].id;

    // ✅ Look up user scoped to THIS tenant only
    // SECURITY: query uses both email AND tenant_id.
    // Without tenant_id, a user at globex.com could auth as an acme.com user with same email.
    const userResult = await pool.query(
      'SELECT id, name, email, password_hash, role, tenant_id FROM users WHERE email = $1 AND tenant_id = $2',
      [email, tenantId]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = userResult.rows[0];
    const passwordMatch = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      {
        userId: user.id,
        tenantId: user.tenant_id,  // ✅ Tenant boundary embedded in token
        role: user.role,
        email: user.email,
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
