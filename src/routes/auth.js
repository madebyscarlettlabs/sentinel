const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db/pool');
const config = require('../config');
const {
  validate, registerSchema, loginSchema, changePasswordSchema, forgotPasswordSchema, resetPasswordSchema,
} = require('../middleware/validate');
const { sendMail, resetEmail } = require('../utils/mailer');
const { authenticate } = require('../middleware/auth');
const { signAccessToken, generateRefreshToken, hashToken } = require('../utils/tokens');
const { logAudit, logLogin } = require('../utils/audit');

const router = express.Router();

// Strict limiter on credential endpoints to slow brute-force attacks.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
});

// Even stricter for reset emails, so nobody can use us to spam an inbox.
const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Math.min(10, config.rateLimitMax),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reset requests. Please try again later.' },
});

// A real bcrypt hash used to keep response time the same when the email doesn't exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const REFRESH_COOKIE = 'sentinel_rt';
const cookieOptions = () => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: config.isProduction ? 'none' : 'lax',
  path: '/api/auth',
  maxAge: config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
});

async function issueSession(res, user) {
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  await db.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, hashToken(refreshToken), expiresAt]
  );
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
  return signAccessToken(user);
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

// POST /api/auth/register  -> always creates an "employee"; admins promote later.
router.post('/register', authLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const { fullName, email, password } = req.body;
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await db.query(
      `INSERT INTO users (email, full_name, password_hash, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'employee'))
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [email, fullName, hash]
    );
    if (rows.length === 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    await logAudit({ actorId: rows[0].id, action: 'user.register', targetType: 'user', targetId: rows[0].id, ip: req.ip });
    res.status(201).json({ message: 'Account created. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  const { email, password } = req.body;
  const ip = req.ip;
  const userAgent = req.headers['user-agent'] || null;
  const genericError = { error: 'Invalid email or password' };

  try {
    const { rows } = await db.query(
      `SELECT u.id, u.email, u.full_name, u.password_hash, u.is_active,
              u.failed_login_attempts, u.locked_until, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.email = $1`,
      [email]
    );
    const user = rows[0];

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH); // equalise timing
      await logLogin({ email, success: false, reason: 'unknown_email', ip, userAgent });
      return res.status(401).json(genericError);
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      await logLogin({ userId: user.id, email, success: false, reason: 'locked', ip, userAgent });
      return res.status(423).json({ error: 'Account temporarily locked. Try again later.' });
    }

    const passwordOk = await bcrypt.compare(password, user.password_hash);

    if (!passwordOk) {
      const attempts = user.failed_login_attempts + 1;
      const shouldLock = attempts >= config.maxFailedAttempts;
      await db.query(
        `UPDATE users SET failed_login_attempts = $2,
           locked_until = CASE WHEN $3 THEN NOW() + ($4 || ' minutes')::interval ELSE locked_until END
         WHERE id = $1`,
        [user.id, shouldLock ? 0 : attempts, shouldLock, String(config.lockoutMinutes)]
      );
      await logLogin({ userId: user.id, email, success: false, reason: 'bad_password', ip, userAgent });
      if (shouldLock) {
        await logAudit({ actorId: user.id, action: 'user.locked', targetType: 'user', targetId: user.id, ip });
      }
      return res.status(401).json(genericError);
    }

    if (!user.is_active) {
      await logLogin({ userId: user.id, email, success: false, reason: 'disabled', ip, userAgent });
      return res.status(403).json({ error: 'This account has been disabled' });
    }

    await db.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);
    const accessToken = await issueSession(res, user);
    await logLogin({ userId: user.id, email, success: true, ip, userAgent });

    res.json({
      accessToken,
      user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/refresh  -> rotates the refresh token (old one is revoked).
router.post('/refresh', async (req, res, next) => {
  try {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token) return res.status(401).json({ error: 'No session' });

    const { rows } = await db.query(
      `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at,
              u.email, u.full_name, u.is_active, r.name AS role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE rt.token_hash = $1`,
      [hashToken(token)]
    );
    const row = rows[0];
    if (!row) return res.status(401).json({ error: 'Invalid session' });

    // Reuse of a revoked token suggests theft: revoke every session for this user.
    if (row.revoked_at) {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [row.user_id]);
      await logAudit({ actorId: row.user_id, action: 'token.reuse_detected', targetType: 'user', targetId: row.user_id, ip: req.ip });
      return res.status(401).json({ error: 'Session invalidated. Please sign in again.' });
    }
    if (new Date(row.expires_at) < new Date() || !row.is_active) {
      return res.status(401).json({ error: 'Session expired' });
    }

    await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
    const user = { id: row.user_id, email: row.email, full_name: row.full_name, role: row.role };
    const accessToken = await issueSession(res, user);
    res.json({
      accessToken,
      user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const token = readCookie(req, REFRESH_COOKIE);
    if (token) {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(token)]);
    }
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });
    res.json({ message: 'Signed out' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/change-password  -> signs out all other sessions
router.post('/change-password', authenticate, authLimiter, validate(changePasswordSchema), async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const ok = rows[0] && (await bcrypt.compare(currentPassword, rows[0].password_hash));
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect', fields: { currentPassword: 'Incorrect password' } });
    }
    if (await bcrypt.compare(newPassword, rows[0].password_hash)) {
      return res.status(400).json({ error: 'Choose a different password', fields: { newPassword: 'Must differ from the current password' } });
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await db.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [req.user.id, hash]);
    await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [req.user.id]);
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });
    await logAudit({ actorId: req.user.id, action: 'user.password_changed', targetType: 'user', targetId: req.user.id, ip: req.ip });
    res.json({ message: 'Password changed. Please sign in again.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password
// Always answers the same way, whether or not the email exists, so it can't be used to find accounts.
router.post('/forgot-password', forgotLimiter, validate(forgotPasswordSchema), async (req, res, next) => {
  const reply = { message: 'If an account exists for that email, a reset link has been sent.' };
  try {
    const { rows } = await db.query('SELECT id, email, full_name, is_active FROM users WHERE email = $1', [req.body.email]);
    const user = rows[0];

    if (user && user.is_active) {
      const token = generateRefreshToken(); // 96 random hex chars
      const expiresAt = new Date(Date.now() + config.resetTokenMinutes * 60 * 1000);
      // Only the newest link works.
      await db.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await db.query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [user.id, hashToken(token), expiresAt]);

      const link = `${config.appUrl}/reset-password?token=${token}`;
      // Not awaited: sending takes time, and waiting would make "account exists" answers slower
      // than "no such account" answers. Delivery problems are logged for the operator only.
      sendMail({ to: user.email, ...resetEmail({ name: user.full_name, link, minutes: config.resetTokenMinutes }) })
        .catch((mailErr) => console.error('Reset email failed:', mailErr.message));
      await logAudit({ actorId: user.id, action: 'user.password_reset_requested', targetType: 'user', targetId: user.id, ip: req.ip });
    }
    res.json(reply);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password  { token, newPassword }
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    const invalid = { error: 'This reset link is invalid or has expired. Request a new one.' };

    const { rows } = await db.query(
      `SELECT pr.id, pr.user_id, u.email, u.is_active
       FROM password_resets pr JOIN users u ON u.id = pr.user_id
       WHERE pr.token_hash = $1 AND pr.used_at IS NULL AND pr.expires_at > NOW()`,
      [hashToken(token)]
    );
    const row = rows[0];
    if (!row || !row.is_active) return res.status(400).json(invalid);

    // Mark used first and check the count, so two simultaneous requests can't both succeed.
    const claimed = await db.query('UPDATE password_resets SET used_at = NOW() WHERE id = $1 AND used_at IS NULL', [row.id]);
    if (claimed.rowCount === 0) return res.status(400).json(invalid);

    const hash = await bcrypt.hash(newPassword, 12);
    await db.query(
      `UPDATE users SET password_hash = $2, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1`,
      [row.user_id, hash]
    );
    // Sign the user out everywhere.
    await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [row.user_id]);
    await logAudit({ actorId: row.user_id, action: 'user.password_reset', targetType: 'user', targetId: row.user_id, ip: req.ip });
    res.json({ message: 'Password updated. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  const { id, email, full_name, role, permissions } = req.user;
  res.json({ user: { id, email, fullName: full_name, role, permissions } });
});

module.exports = router;
