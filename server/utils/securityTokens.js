// Security token helpers used by email verification and other one-time flows.

const crypto = require('crypto');

const generateOpaqueToken = (byteLength = 32) => {
  if (!Number.isInteger(byteLength) || byteLength < 16) {
    throw new TypeError('Token byte length must be an integer of at least 16.');
  }

  return crypto.randomBytes(byteLength).toString('hex');
};

const hashToken = (token) => {
  if (typeof token !== 'string' || token.length === 0) {
    throw new TypeError('Token must be a non-empty string.');
  }

  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
};

const generateHashedToken = (byteLength = 32) => {
  const token = generateOpaqueToken(byteLength);
  return {
    token,
    tokenHash: hashToken(token),
  };
};

module.exports = {
  generateOpaqueToken,
  hashToken,
  generateHashedToken,
};
