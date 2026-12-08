require('dotenv').config();

const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

if (
  process.env.NODE_ENV === 'production' &&
  (process.env.JWT_ACCESS_SECRET.startsWith('change-me') || process.env.JWT_ACCESS_SECRET.length < 32)
) {
  throw new Error('JWT_ACCESS_SECRET must be a long random value in production');
}

module.exports = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  maxFailedAttempts: Number(process.env.MAX_FAILED_ATTEMPTS || 5),
  lockoutMinutes: Number(process.env.LOCKOUT_MINUTES || 15),
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  // How many reverse proxies sit in front of the API (needed for correct client IPs / rate limits).
  trustProxy: Number(process.env.TRUST_PROXY || 1),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 30),
  // Password reset + email
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  resetTokenMinutes: Number(process.env.RESET_TOKEN_MINUTES || 30),
  emailProvider: process.env.EMAIL_PROVIDER || 'console', // 'console' | 'resend'
  resendApiKey: process.env.RESEND_API_KEY || '',
  emailFrom: process.env.EMAIL_FROM || 'Sentinel <onboarding@resend.dev>',
};
