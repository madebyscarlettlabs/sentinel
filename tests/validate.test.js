// Run with: npm test  (uses Node's built-in test runner, no extra packages)
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://localhost/test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const { registerSchema, passwordSchema, changePasswordSchema, forgotPasswordSchema, resetPasswordSchema } = require('../src/middleware/validate');
const { signAccessToken, verifyAccessToken, hashToken } = require('../src/utils/tokens');

test('rejects weak passwords', () => {
  for (const pw of ['short', 'alllowercase123!', 'NoNumbersHere!', 'NoSymbols12345']) {
    assert.equal(passwordSchema.safeParse(pw).success, false, pw);
  }
});

test('accepts a strong password', () => {
  assert.equal(passwordSchema.safeParse('Str0ng!Passw0rd').success, true);
});

test('normalises email on register', () => {
  const r = registerSchema.parse({ fullName: 'Jane Doe', email: '  JANE@Example.COM ', password: 'Str0ng!Passw0rd' });
  assert.equal(r.email, 'jane@example.com');
});

test('rejects invalid email', () => {
  assert.equal(registerSchema.safeParse({ fullName: 'Jane', email: 'nope', password: 'Str0ng!Passw0rd' }).success, false);
});

test('access token round-trips and tampering fails', () => {
  const token = signAccessToken({ id: 'abc', role: 'admin' });
  assert.equal(verifyAccessToken(token).sub, 'abc');
  assert.throws(() => verifyAccessToken(token.slice(0, -2) + 'xx'));
});

test('refresh token hashing is deterministic and not reversible text', () => {
  assert.equal(hashToken('x'), hashToken('x'));
  assert.notEqual(hashToken('x'), 'x');
});

test('change-password requires a strong new password', () => {
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'x', newPassword: 'weak' }).success, false);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'x', newPassword: 'Str0ng!Passw0rd' }).success, true);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: '', newPassword: 'Str0ng!Passw0rd' }).success, false);
});

test('forgot-password normalises the email and rejects junk', () => {
  assert.equal(forgotPasswordSchema.parse({ email: ' A@B.com ' }).email, 'a@b.com');
  assert.equal(forgotPasswordSchema.safeParse({ email: 'nope' }).success, false);
});

test('reset-password needs a real-looking token and a strong password', () => {
  const token = 'a'.repeat(96);
  assert.equal(resetPasswordSchema.safeParse({ token, newPassword: 'Str0ng!Passw0rd' }).success, true);
  assert.equal(resetPasswordSchema.safeParse({ token: 'short', newPassword: 'Str0ng!Passw0rd' }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ token, newPassword: 'weak' }).success, false);
});
