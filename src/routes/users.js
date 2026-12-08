const express = require('express');
const { z } = require('zod');
const db = require('../db/pool');
const { authenticate, requirePermission } = require('../middleware/auth');
const { logAudit } = require('../utils/audit');

const router = express.Router();
router.use(authenticate);

const uuid = z.string().uuid();

// GET /api/users?search=&page=1  (users:read)
router.get('/', requirePermission('users:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const search = String(req.query.search || '').trim().slice(0, 100);
    const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`;

    const { rows } = await db.query(
      `SELECT u.id, u.email, u.full_name, u.is_active, u.locked_until, u.created_at, r.name AS role,
              COUNT(*) OVER() AS total
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE ($1 = '' OR u.email ILIKE $2 OR u.full_name ILIKE $2)
       ORDER BY u.created_at DESC
       LIMIT $3 OFFSET $4`,
      [search, like, limit, (page - 1) * limit]
    );
    res.json({
      users: rows.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        isActive: u.is_active,
        locked: !!(u.locked_until && new Date(u.locked_until) > new Date()),
        createdAt: u.created_at,
      })),
      total: rows[0] ? Number(rows[0].total) : 0,
      page,
      pageSize: limit,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/roles  (users:read)
router.get('/roles', requirePermission('users:read'), async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id, name, description FROM roles ORDER BY id');
    res.json({ roles: rows });
  } catch (err) {
    next(err);
  }
});

// Number of other active admins, used to stop the last admin being removed.
async function otherActiveAdmins(excludeId) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n FROM users u JOIN roles r ON r.id = u.role_id
     WHERE r.name = 'admin' AND u.is_active = TRUE AND u.id <> $1`,
    [excludeId]
  );
  return rows[0].n;
}

async function getUser(id) {
  const { rows } = await db.query(
    'SELECT u.id, u.email, u.is_active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1',
    [id]
  );
  return rows[0];
}

// PATCH /api/users/:id/status  { isActive: boolean }  (users:write)
router.patch('/:id/status', requirePermission('users:write'), async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.id);
    const body = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!id.success || !body.success) return res.status(400).json({ error: 'Invalid request' });

    const target = await getUser(id.data);
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (!body.data.isActive) {
      if (target.id === req.user.id) {
        return res.status(400).json({ error: 'You cannot disable your own account' });
      }
      if (target.role === 'admin' && (await otherActiveAdmins(target.id)) === 0) {
        return res.status(400).json({ error: 'You cannot disable the last active admin' });
      }
    }

    await db.query('UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1', [target.id, body.data.isActive]);
    if (!body.data.isActive) {
      // Kick the user out everywhere.
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [target.id]);
    }
    await logAudit({
      actorId: req.user.id,
      action: body.data.isActive ? 'user.enabled' : 'user.disabled',
      targetType: 'user',
      targetId: target.id,
      metadata: { email: target.email },
      ip: req.ip,
    });
    res.json({ message: 'Updated' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/:id/role  { role: 'manager' }  (roles:assign)
router.patch('/:id/role', requirePermission('roles:assign'), async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.id);
    const body = z.object({ role: z.string().min(1).max(50) }).safeParse(req.body);
    if (!id.success || !body.success) return res.status(400).json({ error: 'Invalid request' });

    const target = await getUser(id.data);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const roleRow = await db.query('SELECT id, name FROM roles WHERE name = $1', [body.data.role]);
    if (roleRow.rowCount === 0) return res.status(400).json({ error: 'Unknown role' });
    const newRole = roleRow.rows[0];

    if (target.role === newRole.name) return res.json({ message: 'No change' });

    if (target.role === 'admin') {
      if (target.id === req.user.id) {
        return res.status(400).json({ error: 'You cannot remove your own admin role' });
      }
      if ((await otherActiveAdmins(target.id)) === 0) {
        return res.status(400).json({ error: 'You cannot demote the last active admin' });
      }
    }

    await db.query('UPDATE users SET role_id = $2, updated_at = NOW() WHERE id = $1', [target.id, newRole.id]);
    await logAudit({
      actorId: req.user.id,
      action: 'user.role_changed',
      targetType: 'user',
      targetId: target.id,
      metadata: { email: target.email, from: target.role, to: newRole.name },
      ip: req.ip,
    });
    res.json({ message: 'Role updated' });
  } catch (err) {
    next(err);
  }
});

// POST /api/users/:id/unlock  (users:write)
router.post('/:id/unlock', requirePermission('users:write'), async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Invalid request' });
    const target = await getUser(id.data);
    if (!target) return res.status(404).json({ error: 'User not found' });

    await db.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [target.id]);
    await logAudit({ actorId: req.user.id, action: 'user.unlocked', targetType: 'user', targetId: target.id, metadata: { email: target.email }, ip: req.ip });
    res.json({ message: 'Unlocked' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
