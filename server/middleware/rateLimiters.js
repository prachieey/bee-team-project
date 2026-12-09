// Authentication rate limiters.
// The default in-memory store is suitable for a single process only;
// multi-instance production deployments need a shared rate-limit store.

const rateLimit = require('express-rate-limit');

const genericResendResponse = (_req, res) => {
  res.status(202).json({
    success: true,
    message: 'If an account requires verification, a verification email will be sent.',
  });
};

const signupRateLimitResponse = (_req, res) => {
  res.status(429).json({
    success: false,
    message: 'Too many signup attempts from this IP. Please try again later.',
  });
};

const normalizeEmailKey = (req) => {
  const email = req.body?.email;
  return `email:${typeof email === 'string' ? email.toLowerCase().trim() : ''}`;
};

const signupIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: signupRateLimitResponse,
});

const resendIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: false,
  legacyHeaders: false,
  handler: genericResendResponse,
});

const resendEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  keyGenerator: normalizeEmailKey,
  standardHeaders: false,
  legacyHeaders: false,
  handler: genericResendResponse,
});

module.exports = {
  signupIpLimiter,
  resendIpLimiter,
  resendEmailLimiter,
};
