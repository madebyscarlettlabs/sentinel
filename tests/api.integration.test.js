// End-to-end API tests: they start the real Express app and talk to a real PostgreSQL database.
//
// SETUP (once): create an EMPTY database named like "sentinel_test" and add this to backend/.env:
//   TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/sentinel_test
// Then run:  npm test
//
// SAFETY: the tests wipe the users tables, so they refuse to run unless the database name contains
// "test" and differs from DATABASE_URL. Without TEST_DATABASE_URL they are simply skipped.

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('node:assert');
const { test, before, after } = require('node:test');

function testDbName(url) {
  try { return new URL(url).pathname.slice(1); } catch { return ''; }
}

const TEST_DB = process.env.TEST_DATABASE_URL;
const enabled =
  !!TEST_DB && /test/i.test(testDbName(TEST_DB)) && TEST_DB !== process.env.DATABASE_URL;

if (!enabled) {
  test('API integration tests (skipped: set TEST_DATABASE_URL to a database whose name contains "test")', { skip: true }, () => {});
} else {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = TEST_DB;
  process.env.JWT_ACCESS_SECRET = 'integration-test-secret';
  process.env.RATE_LIMIT_MAX = '1000';
  process.env.MAX_FAILED_ATTEMPTS = '5';
  process.env.LOCKOUT_MINUTES = '15';

  const bcrypt = require('bcryptjs');
  const app = require('../src/app');
  const db = require('../src/db/pool');
  const { outbox } = require('../src/utils/mailer');

  const PW = 'Str0ng!Passw0rd';
  const uid = () => crypto.randomBytes(4).toString('hex');
  let server;
  let base;

  // ---- helpers -------------------------------------------------------------------------------
  async function call(method, url, { body, token, cookie } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    let data = null;
    try { data = await res.json(); } catch { /* no body */ }
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    const cookie_ = setCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('sentinel_rt='));
    return { status: res.status, data, cookie: cookie_, headers: res.headers };
  }

  async function register(prefix = 'user') {
    const email = `${prefix}-${uid()}@test.local`;
    const r = await call('POST', '/api/auth/register', { body: { fullName: 'Test Person', email, password: PW } });
    assert.strictEqual(r.status, 201, JSON.stringify(r.data));
    return email;
  }

  async function login(email, password = PW) {
    const r = await call('POST', '/api/auth/login', { body: { email, password } });
    return { ...r, token: r.data && r.data.accessToken };
  }

  async function registerAndLogin(prefix) {
    const email = await register(prefix);
    const r = await login(email);
    assert.strictEqual(r.status, 200);
    return { email, token: r.token, cookie: r.cookie, id: r.data.user.id };
  }

  async function makeAdmin() {
    const email = `admin-${uid()}@test.local`;
    const hash = await bcrypt.hash(PW, 4); // low cost: fast tests
    await db.query(
      `INSERT INTO users (email, full_name, password_hash, role_id)
       VALUES ($1, 'Test Admin', $2, (SELECT id FROM roles WHERE name = 'admin'))`,
      [email, hash]
    );
    const r = await login(email);
    assert.strictEqual(r.status, 200);
    return { email, token: r.token, id: r.data.user.id };
  }

  async function setRoleSql(email, role) {
    await db.query('UPDATE users SET role_id = (SELECT id FROM roles WHERE name = $2) WHERE email = $1', [email, role]);
  }

  // ---- lifecycle -----------------------------------------------------------------------------
  before(async () => {
    await db.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
    await db.query('TRUNCATE users CASCADE'); // clean slate (cascades to tokens, logs, resets)
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
      if (server.closeAllConnections) server.closeAllConnections();
    });
    await db.pool.end();
  });

  // ---- basics & security headers ------------------------------------------------------------
  test('health check works and security headers are set', async () => {
    const r = await call('GET', '/api/health');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.status, 'ok');
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(r.headers.get('x-powered-by'), null);
  });

  test('malformed JSON gets 400, unknown route gets 404', async () => {
    const bad = await call('POST', '/api/auth/login', { body: '{not json' });
    assert.strictEqual(bad.status, 400);
    const missing = await call('GET', '/api/nope');
    assert.strictEqual(missing.status, 404);
  });

  // ---- registration & login ------------------------------------------------------------------
  test('register, login and fetch own profile', async () => {
    const email = await register();
    const l = await login(email);
    assert.strictEqual(l.status, 200);
    assert.ok(l.token);
    assert.ok(l.cookie, 'refresh cookie should be set');
    assert.ok(!('passwordHash' in l.data.user) && !('password_hash' in l.data.user));

    const me = await call('GET', '/api/auth/me', { token: l.token });
    assert.strictEqual(me.status, 200);
    assert.strictEqual(me.data.user.email, email);
    assert.strictEqual(me.data.user.role, 'employee');
    assert.deepStrictEqual(me.data.user.permissions, []);
  });

  test('registration rejects duplicates, weak passwords and bad emails', async () => {
    const email = await register();
    const dup = await call('POST', '/api/auth/register', { body: { fullName: 'Again', email, password: PW } });
    assert.strictEqual(dup.status, 409);

    const weak = await call('POST', '/api/auth/register', { body: { fullName: 'Weak', email: `w-${uid()}@test.local`, password: 'password' } });
    assert.strictEqual(weak.status, 400);
    assert.ok(weak.data.fields.password);

    const badEmail = await call('POST', '/api/auth/register', { body: { fullName: 'Bad', email: 'nope', password: PW } });
    assert.strictEqual(badEmail.status, 400);
  });

  test('registration cannot be used to grab a role', async () => {
    const email = `sneaky-${uid()}@test.local`;
    const r = await call('POST', '/api/auth/register', { body: { fullName: 'Sneaky', email, password: PW, role: 'admin', roleId: 1 } });
    assert.strictEqual(r.status, 201);
    const l = await login(email);
    assert.strictEqual(l.data.user.role, 'employee');
  });

  test('wrong password and unknown email give the same answer', async () => {
    const email = await register();
    const wrong = await login(email, 'Wr0ng!Password1');
    const unknown = await login(`ghost-${uid()}@test.local`, PW);
    assert.strictEqual(wrong.status, 401);
    assert.strictEqual(unknown.status, 401);
    assert.strictEqual(wrong.data.error, unknown.data.error);
  });

  test('account locks after repeated failures, even for the right password', async () => {
    const email = await register();
    for (let i = 0; i < 5; i++) {
      const r = await login(email, 'Wr0ng!Password1');
      assert.strictEqual(r.status, 401);
    }
    const locked = await login(email, PW);
    assert.strictEqual(locked.status, 423);
  });

  test('every login attempt is recorded in login history', async () => {
    const u = await registerAndLogin();
    await login(u.email, 'Wr0ng!Password1');
    const { rows } = await db.query('SELECT success, reason FROM login_history WHERE email = $1 ORDER BY id', [u.email]);
    assert.deepStrictEqual(rows.map((r) => r.success), [true, false]);
    assert.strictEqual(rows[1].reason, 'bad_password');
  });

  // ---- access control ------------------------------------------------------------------------
  test('protected routes need a valid token', async () => {
    assert.strictEqual((await call('GET', '/api/users')).status, 401);
    assert.strictEqual((await call('GET', '/api/users', { token: 'garbage.token.here' })).status, 401);
    assert.strictEqual((await call('GET', '/api/auth/me')).status, 401);
  });

  test('employees are forbidden from admin endpoints', async () => {
    const u = await registerAndLogin();
    for (const url of ['/api/users', '/api/users/roles', '/api/logs/audit', '/api/logs/logins']) {
      const r = await call('GET', url, { token: u.token });
      assert.strictEqual(r.status, 403, url);
    }
    const patch = await call('PATCH', `/api/users/${u.id}/role`, { token: u.token, body: { role: 'admin' } });
    assert.strictEqual(patch.status, 403);
  });

  test('admin can list and search users', async () => {
    const admin = await makeAdmin();
    const email = await register('findme');
    const all = await call('GET', '/api/users', { token: admin.token });
    assert.strictEqual(all.status, 200);
    assert.ok(all.data.users.some((u) => u.email === email));
    const found = await call('GET', `/api/users?search=${encodeURIComponent(email)}`, { token: admin.token });
    assert.strictEqual(found.data.users.length, 1);
    assert.ok(!('passwordHash' in found.data.users[0]));
  });

  test('admin changes a role; it applies immediately and is audited', async () => {
    const admin = await makeAdmin();
    const u = await registerAndLogin();

    const change = await call('PATCH', `/api/users/${u.id}/role`, { token: admin.token, body: { role: 'manager' } });
    assert.strictEqual(change.status, 200);

    // Same access token, new permissions: they are loaded from the database on every request.
    const me = await call('GET', '/api/auth/me', { token: u.token });
    assert.strictEqual(me.data.user.role, 'manager');
    assert.ok(me.data.user.permissions.includes('users:read'));

    const audit = await call('GET', '/api/logs/audit?action=user.role_changed', { token: admin.token });
    const entry = audit.data.entries.find((e) => e.metadata && e.metadata.email === u.email);
    assert.ok(entry, 'role change should be in the audit log');
    assert.strictEqual(entry.metadata.from, 'employee');
    assert.strictEqual(entry.metadata.to, 'manager');
    assert.strictEqual(entry.actor, admin.email);
  });

  test('managers can read but not change users', async () => {
    const u = await registerAndLogin('mgr');
    await setRoleSql(u.email, 'manager');
    assert.strictEqual((await call('GET', '/api/users', { token: u.token })).status, 200);
    assert.strictEqual((await call('GET', '/api/logs/audit', { token: u.token })).status, 200);
    const other = await register();
    const { rows } = await db.query('SELECT id FROM users WHERE email = $1', [other]);
    assert.strictEqual((await call('PATCH', `/api/users/${rows[0].id}/role`, { token: u.token, body: { role: 'admin' } })).status, 403);
    assert.strictEqual((await call('PATCH', `/api/users/${rows[0].id}/status`, { token: u.token, body: { isActive: false } })).status, 403);
  });

  test('admins cannot lock themselves out', async () => {
    const admin = await makeAdmin();
    const off = await call('PATCH', `/api/users/${admin.id}/status`, { token: admin.token, body: { isActive: false } });
    assert.strictEqual(off.status, 400);
    const demote = await call('PATCH', `/api/users/${admin.id}/role`, { token: admin.token, body: { role: 'employee' } });
    assert.strictEqual(demote.status, 400);
  });

  test('role and status endpoints validate their input', async () => {
    const admin = await makeAdmin();
    const u = await registerAndLogin();
    assert.strictEqual((await call('PATCH', `/api/users/${u.id}/role`, { token: admin.token, body: { role: 'superuser' } })).status, 400);
    assert.strictEqual((await call('PATCH', '/api/users/not-a-uuid/role', { token: admin.token, body: { role: 'manager' } })).status, 400);
    assert.strictEqual((await call('PATCH', `/api/users/${u.id}/status`, { token: admin.token, body: { isActive: 'yes' } })).status, 400);
    const missing = '00000000-0000-4000-8000-000000000000';
    assert.strictEqual((await call('PATCH', `/api/users/${missing}/role`, { token: admin.token, body: { role: 'manager' } })).status, 404);
  });

  test('disabling a user ends all of their access', async () => {
    const admin = await makeAdmin();
    const u = await registerAndLogin();
    const off = await call('PATCH', `/api/users/${u.id}/status`, { token: admin.token, body: { isActive: false } });
    assert.strictEqual(off.status, 200);

    assert.strictEqual((await call('GET', '/api/auth/me', { token: u.token })).status, 401);
    assert.strictEqual((await call('POST', '/api/auth/refresh', { cookie: u.cookie })).status, 401);
    assert.strictEqual((await login(u.email)).status, 403);

    const on = await call('PATCH', `/api/users/${u.id}/status`, { token: admin.token, body: { isActive: true } });
    assert.strictEqual(on.status, 200);
    assert.strictEqual((await login(u.email)).status, 200);
  });

  test('admin can unlock a locked account', async () => {
    const admin = await makeAdmin();
    const email = await register();
    for (let i = 0; i < 5; i++) await login(email, 'Wr0ng!Password1');
    assert.strictEqual((await login(email)).status, 423);
    const { rows } = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    assert.strictEqual((await call('POST', `/api/users/${rows[0].id}/unlock`, { token: admin.token })).status, 200);
    assert.strictEqual((await login(email)).status, 200);
  });

  test('users can see their own sign-ins and nobody else\'s', async () => {
    const a = await registerAndLogin();
    const b = await registerAndLogin();
    const mine = await call('GET', '/api/logs/my-logins', { token: a.token });
    assert.strictEqual(mine.status, 200);
    assert.strictEqual(mine.data.entries.length, 1);
    assert.ok(b.email !== a.email);
  });

  // ---- sessions ------------------------------------------------------------------------------
  test('refresh rotates the token and detects reuse of an old one', async () => {
    const u = await registerAndLogin();
    const r1 = await call('POST', '/api/auth/refresh', { cookie: u.cookie });
    assert.strictEqual(r1.status, 200);
    assert.ok(r1.data.accessToken);
    assert.ok(r1.cookie && r1.cookie !== u.cookie, 'a new refresh token should be issued');

    // Replaying the already-used token looks like theft: every session for the user is revoked.
    const replay = await call('POST', '/api/auth/refresh', { cookie: u.cookie });
    assert.strictEqual(replay.status, 401);
    const newer = await call('POST', '/api/auth/refresh', { cookie: r1.cookie });
    assert.strictEqual(newer.status, 401);
  });

  test('refresh without a cookie fails; logout revokes the session', async () => {
    assert.strictEqual((await call('POST', '/api/auth/refresh')).status, 401);
    const u = await registerAndLogin();
    assert.strictEqual((await call('POST', '/api/auth/logout', { cookie: u.cookie })).status, 200);
    assert.strictEqual((await call('POST', '/api/auth/refresh', { cookie: u.cookie })).status, 401);
  });

  test('refresh tokens are stored hashed, never in plain text', async () => {
    const u = await registerAndLogin();
    const plain = u.cookie.split('=')[1];
    const { rows } = await db.query('SELECT 1 FROM refresh_tokens WHERE token_hash = $1', [plain]);
    assert.strictEqual(rows.length, 0);
  });

  // ---- passwords -----------------------------------------------------------------------------
  test('change password: checks current password, then signs out other sessions', async () => {
    const u = await registerAndLogin();
    const NEW = 'An0ther!Passw0rd';

    const wrong = await call('POST', '/api/auth/change-password', { token: u.token, body: { currentPassword: 'Wr0ng!Password1', newPassword: NEW } });
    assert.strictEqual(wrong.status, 400);
    const same = await call('POST', '/api/auth/change-password', { token: u.token, body: { currentPassword: PW, newPassword: PW } });
    assert.strictEqual(same.status, 400);
    const weak = await call('POST', '/api/auth/change-password', { token: u.token, body: { currentPassword: PW, newPassword: 'short' } });
    assert.strictEqual(weak.status, 400);

    const ok = await call('POST', '/api/auth/change-password', { token: u.token, body: { currentPassword: PW, newPassword: NEW } });
    assert.strictEqual(ok.status, 200);

    assert.strictEqual((await call('POST', '/api/auth/refresh', { cookie: u.cookie })).status, 401);
    assert.strictEqual((await login(u.email, PW)).status, 401);
    assert.strictEqual((await login(u.email, NEW)).status, 200);
  });

  test('forgot password answers identically for known and unknown emails', async () => {
    const known = await register();
    outbox.length = 0;
    const a = await call('POST', '/api/auth/forgot-password', { body: { email: known } });
    const sentForKnown = outbox.length;
    const b = await call('POST', '/api/auth/forgot-password', { body: { email: `ghost-${uid()}@test.local` } });
    assert.strictEqual(a.status, 200);
    assert.strictEqual(b.status, 200);
    assert.deepStrictEqual(a.data, b.data);
    assert.strictEqual(sentForKnown, 1);
    assert.strictEqual(outbox.length, 1, 'no email should be sent for an unknown address');
  });

  test('full password reset flow: single use, strong password, signs out sessions', async () => {
    const u = await registerAndLogin();
    const NEW = 'Reset!Passw0rd9';
    outbox.length = 0;
    await call('POST', '/api/auth/forgot-password', { body: { email: u.email } });
    assert.strictEqual(outbox.length, 1);
    assert.strictEqual(outbox[0].to, u.email);
    const token = (outbox[0].text.match(/token=([a-f0-9]+)/) || [])[1];
    assert.ok(token, 'email should contain a reset link');

    // Stored hashed
    const { rows } = await db.query('SELECT 1 FROM password_resets WHERE token_hash = $1', [token]);
    assert.strictEqual(rows.length, 0);

    assert.strictEqual((await call('POST', '/api/auth/reset-password', { body: { token, newPassword: 'weak' } })).status, 400);
    assert.strictEqual((await call('POST', '/api/auth/reset-password', { body: { token: 'f'.repeat(96), newPassword: NEW } })).status, 400);

    const ok = await call('POST', '/api/auth/reset-password', { body: { token, newPassword: NEW } });
    assert.strictEqual(ok.status, 200);

    assert.strictEqual((await login(u.email, PW)).status, 401);
    assert.strictEqual((await login(u.email, NEW)).status, 200);
    assert.strictEqual((await call('POST', '/api/auth/refresh', { cookie: u.cookie })).status, 401);

    const reuse = await call('POST', '/api/auth/reset-password', { body: { token, newPassword: 'Third!Passw0rd7' } });
    assert.strictEqual(reuse.status, 400);
  });

  test('a newer reset link replaces the older one; expired links are refused', async () => {
    const email = await register();
    outbox.length = 0;
    await call('POST', '/api/auth/forgot-password', { body: { email } });
    await call('POST', '/api/auth/forgot-password', { body: { email } });
    const [first, second] = outbox.map((m) => m.text.match(/token=([a-f0-9]+)/)[1]);
    assert.notStrictEqual(first, second);

    const NEW = 'Newer!Passw0rd5';
    assert.strictEqual((await call('POST', '/api/auth/reset-password', { body: { token: first, newPassword: NEW } })).status, 400);

    // Force the newer link to be expired.
    await db.query(`UPDATE password_resets SET expires_at = NOW() - INTERVAL '1 minute' WHERE used_at IS NULL AND user_id = (SELECT id FROM users WHERE email = $1)`, [email]);
    assert.strictEqual((await call('POST', '/api/auth/reset-password', { body: { token: second, newPassword: NEW } })).status, 400);
  });

  test('reset clears a lockout', async () => {
    const email = await register();
    for (let i = 0; i < 5; i++) await login(email, 'Wr0ng!Password1');
    assert.strictEqual((await login(email)).status, 423);
    outbox.length = 0;
    await call('POST', '/api/auth/forgot-password', { body: { email } });
    const token = outbox[0].text.match(/token=([a-f0-9]+)/)[1];
    assert.strictEqual((await call('POST', '/api/auth/reset-password', { body: { token, newPassword: 'Unlock!Passw0rd3' } })).status, 200);
    assert.strictEqual((await login(email, 'Unlock!Passw0rd3')).status, 200);
  });
}
