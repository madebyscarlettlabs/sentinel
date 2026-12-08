const db = require('../db/pool');

async function logAudit({ actorId = null, action, targetType = null, targetId = null, metadata = null, ip = null }) {
  try {
    await db.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [actorId, action, targetType, targetId, metadata ? JSON.stringify(metadata) : null, ip]
    );
  } catch (err) {
    // Never let logging failures break the request.
    console.error('Audit log failed:', err.message);
  }
}

async function logLogin({ userId = null, email, success, reason = null, ip = null, userAgent = null }) {
  try {
    await db.query(
      `INSERT INTO login_history (user_id, email, success, reason, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, email, success, reason, ip, userAgent]
    );
  } catch (err) {
    console.error('Login history failed:', err.message);
  }
}

module.exports = { logAudit, logLogin };
