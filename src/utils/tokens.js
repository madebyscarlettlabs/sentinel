const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

// Short-lived access token (JWT). Sent in the Authorization header.
function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    config.jwtAccessSecret,
    { expiresIn: config.accessTokenTtl, algorithm: 'HS256' }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] });
}

// Long-lived refresh token: an opaque random string. Only its SHA-256 hash is stored.
function generateRefreshToken() {
  return crypto.randomBytes(48).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = { signAccessToken, verifyAccessToken, generateRefreshToken, hashToken };
