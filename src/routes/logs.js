const express = require('express');
const db = require('../db/pool');
const { authenticate, requirePermission } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

const PAGE_SIZE = 25;
const pageOf = (req) => Math.max(1, parseInt(req.query.page, 10) || 1);

// GET /api/logs/audit?page=1&action=user.  (audit:read)
router.get('/audit', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const page = pageOf(req);
    const action = String(req.query.action || '').trim().slice(0, 50);
    const like = `${action.replace(/[%_\\]/g, '\\$&')}%`;
    const { rows } = await db.query(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.metadata, a.ip_address, a.created_at,
              u.email AS actor_email, COUNT(*) OVER() AS total
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
       WHERE ($1 = '' OR a.action ILIKE $2)
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $3 OFFSET $4`,
      [action, like, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );
    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        action: r.action,
        actor: r.actor_email,
        targetType: r.target_type,
        targetId: r.target_id,
        metadata: r.metadata,
        ip: r.ip_address,
        createdAt: r.created_at,
      })),
      total: rows[0] ? Number(rows[0].total) : 0,
      page,
      pageSize: PAGE_SIZE,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/logs/logins?page=1&success=false  (audit:read) - everyone's login attempts
router.get('/logins', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const page = pageOf(req);
    const filter = req.query.success === 'true' ? true : req.query.success === 'false' ? false : null;
    const { rows } = await db.query(
      `SELECT id, email, success, reason, ip_address, user_agent, created_at, COUNT(*) OVER() AS total
       FROM login_history
       WHERE ($1::boolean IS NULL OR success = $1)
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [filter, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );
    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        email: r.email,
        success: r.success,
        reason: r.reason,
        ip: r.ip_address,
        userAgent: r.user_agent,
        createdAt: r.created_at,
      })),
      total: rows[0] ? Number(rows[0].total) : 0,
      page,
      pageSize: PAGE_SIZE,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/logs/my-logins  - any signed-in user can see their own recent activity
router.get('/my-logins', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, success, reason, ip_address, user_agent, created_at
       FROM login_history WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 15`,
      [req.user.id]
    );
    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        success: r.success,
        reason: r.reason,
        ip: r.ip_address,
        userAgent: r.user_agent,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
