const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signAccessToken(payload) {
  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessExpires,
    issuer: 'kayo-business-system',
  });
}

function signRefreshToken(payload) {
  return jwt.sign(payload, env.jwtRefreshSecret, {
    expiresIn: env.jwtRefreshExpires,
    issuer: 'kayo-business-system',
  });
}

function signTwoFactorToken(payload) {
  return jwt.sign({ ...payload, stage: '2fa' }, env.jwtAccessSecret, {
    expiresIn: '10m',
    issuer: 'kayo-business-system',
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret, { issuer: 'kayo-business-system' });
}

function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret, { issuer: 'kayo-business-system' });
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  signTwoFactorToken,
  verifyAccessToken,
  verifyRefreshToken,
};
