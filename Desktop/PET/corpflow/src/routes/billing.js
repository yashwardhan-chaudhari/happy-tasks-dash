const express = require('express');
const pool = require('../db/pool');
const { authenticate, requireRole } = require('../middleware/auth');
const { mapBilling } = require('../middleware/mappers');

const router = express.Router();
router.use(authenticate);

/**
 * GET /billing
 * Admin ONLY — returns billing details for the authenticated tenant.
 *
 * SECURITY: requireRole('admin') guard + tenant_id filter ensures
 * only admins of this tenant can access their own billing data.
 */
router.get('/', requireRole('admin'), async (req, res) => {
  try {
    // ✅ tenant_id from JWT — only this tenant's billing record
    const result = await pool.query(
      'SELECT * FROM billing_details WHERE tenant_id = $1',
      [req.user.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No billing details found' });
    }

    res.json(mapBilling(result.rows[0], req.user.role));
  } catch (err) {
    console.error('GET /billing error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PATCH /billing
 * Admin ONLY — update billing details for the tenant.
 */
router.patch('/', requireRole('admin'), async (req, res) => {
  const { card_last4, bank_account, billing_email, plan } = req.body;

  try {
    const result = await pool.query(
      `UPDATE billing_details
       SET card_last4 = COALESCE($1, card_last4),
           bank_account = COALESCE($2, bank_account),
           billing_email = COALESCE($3, billing_email),
           plan = COALESCE($4, plan)
       WHERE tenant_id = $5
       RETURNING *`,
      [card_last4, bank_account, billing_email, plan, req.user.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No billing details found' });
    }

    res.json(mapBilling(result.rows[0], req.user.role));
  } catch (err) {
    console.error('PATCH /billing error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
