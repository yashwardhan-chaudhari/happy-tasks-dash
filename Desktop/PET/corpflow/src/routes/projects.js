const express = require('express');
const pool = require('../db/pool');
const { authenticate, requireRole } = require('../middleware/auth');
const { mapProject } = require('../middleware/mappers');

const router = express.Router();
router.use(authenticate);

/**
 * GET /projects
 * Role-based access:
 *   admin   — all projects in the tenant
 *   manager — all projects in the tenant (they manage teams)
 *   user    — only projects they are assigned to as a member
 *
 * SECURITY: ALL queries filter by tenant_id from the verified JWT.
 */
router.get('/', async (req, res) => {
  try {
    let projects;

    if (req.user.role === 'user') {
      // Users see only projects they are assigned to
      // ✅ JOIN through project_members ensures tenant boundary on both sides
      const result = await pool.query(
        `SELECT p.* FROM projects p
         INNER JOIN project_members pm ON pm.project_id = p.id
         WHERE p.tenant_id = $1 AND pm.user_id = $2
         ORDER BY p.created_at DESC`,
        [req.user.tenantId, req.user.id]
      );
      projects = result.rows;
    } else {
      // admin and manager see all projects in the tenant
      const result = await pool.query(
        'SELECT * FROM projects WHERE tenant_id = $1 ORDER BY created_at DESC',
        [req.user.tenantId]
      );
      projects = result.rows;
    }

    res.json(projects.map(mapProject));
  } catch (err) {
    console.error('GET /projects error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /projects/:id
 * Returns a single project.
 * Users can only see projects they are members of.
 */
router.get('/:id', async (req, res) => {
  const projectId = parseInt(req.params.id);

  try {
    if (req.user.role === 'user') {
      // ✅ User must be a member to view the project
      const result = await pool.query(
        `SELECT p.* FROM projects p
         INNER JOIN project_members pm ON pm.project_id = p.id
         WHERE p.id = $1 AND p.tenant_id = $2 AND pm.user_id = $3`,
        [projectId, req.user.tenantId, req.user.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Project not found' });
      }

      return res.json(mapProject(result.rows[0]));
    }

    // admin or manager
    // ✅ tenant_id in WHERE clause prevents cross-tenant project access
    const result = await pool.query(
      'SELECT * FROM projects WHERE id = $1 AND tenant_id = $2',
      [projectId, req.user.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json(mapProject(result.rows[0]));
  } catch (err) {
    console.error('GET /projects/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /projects
 * Admin or manager can create projects.
 */
router.post('/', requireRole('admin', 'manager'), async (req, res) => {
  const { title, description } = req.body;

  if (!title) {
    return res.status(400).json({ error: 'title is required' });
  }

  try {
    // ✅ tenant_id comes from JWT — cannot be spoofed via request body
    const result = await pool.query(
      `INSERT INTO projects (tenant_id, title, description, owner_id)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.user.tenantId, title, description || null, req.user.id]
    );

    res.status(201).json(mapProject(result.rows[0]));
  } catch (err) {
    console.error('POST /projects error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /projects/:id/members
 * Add a user to a project. Admin or manager only.
 * Verifies the user being added belongs to the same tenant.
 */
router.post('/:id/members', requireRole('admin', 'manager'), async (req, res) => {
  const projectId = parseInt(req.params.id);
  const { userId } = req.body;

  try {
    // ✅ Verify the project belongs to this tenant
    const projectCheck = await pool.query(
      'SELECT id FROM projects WHERE id = $1 AND tenant_id = $2',
      [projectId, req.user.tenantId]
    );

    if (projectCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }

    // ✅ Verify the user being added belongs to this same tenant
    // This is Move 03 — tenant boundary enforcement on relationships.
    // A project in Tenant A must never reference a user from Tenant B.
    const userCheck = await pool.query(
      'SELECT id FROM users WHERE id = $1 AND tenant_id = $2',
      [userId, req.user.tenantId]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found in your organisation' });
    }

    await pool.query(
      'INSERT INTO project_members (tenant_id, project_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [req.user.tenantId, projectId, userId]
    );

    res.status(201).json({ message: 'Member added successfully' });
  } catch (err) {
    console.error('POST /projects/:id/members error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
