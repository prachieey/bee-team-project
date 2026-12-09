// controllers/authController.js
// Authentication: signup, email verification, login, logout, getMe

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const User   = require('../models/User');
const { generateHashedToken, hashToken } = require('../utils/securityTokens');
const { getEmailConfig, sendVerificationEmail } = require('../services/emailService');

const EMAIL_VERIFICATION_TTL_HOURS = 24;
const EMAIL_VERIFICATION_TTL_MS = EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
const verificationLocks = new Map();

const genericResendResponse = (res) => res.status(202).json({
  success: true,
  message: 'If an account requires verification, a verification email will be sent.',
});

const normalizeEmail = (email) => (
  typeof email === 'string' ? email.toLowerCase().trim() : ''
);

const isUserEmailVerified = (user) => (
  Boolean(user && (user.isVerified === true || user.emailVerifiedAt))
);

const resolveFrontendOrigin = () => {
  const isProduction = process.env.NODE_ENV === 'production';

  const rawCandidates = [
    process.env.FRONTEND_URL,
    ...(process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : []),
  ]
    .map((entry) => (typeof entry === 'string' ? entry.trim().replace(/\/+$/, '') : ''))
    .filter(Boolean);

  if (rawCandidates.length === 0) {
    if (isProduction) {
      throw new Error('Email verification configuration is invalid: FRONTEND_URL is required in production.');
    }
    return 'http://localhost:5173';
  }

  return rawCandidates[0];
};

const buildVerificationUrl = (token) => {
  const configuredOrigin = resolveFrontendOrigin();
  let clientOrigin;

  try {
    clientOrigin = new URL(configuredOrigin);
  } catch (_err) {
    throw new Error('Email verification configuration is invalid.');
  }

  const isHttp = clientOrigin.protocol === 'http:';
  const isHttps = clientOrigin.protocol === 'https:';
  const isLocalhost = ['localhost', '127.0.0.1'].includes(clientOrigin.hostname);
  const isProduction = process.env.NODE_ENV === 'production';

  if (
    !clientOrigin.hostname
    || (!isHttp && !isHttps)
    || clientOrigin.username
    || clientOrigin.password
    || (clientOrigin.pathname !== '/' && clientOrigin.pathname !== '')
    || clientOrigin.search
    || clientOrigin.hash
    || (isProduction && !isHttps)
    || (isProduction && isLocalhost)
    || (!isProduction && isHttp && !isLocalhost)
  ) {
    throw new Error('Email verification configuration is invalid.');
  }

  try {
    const verificationUrl = new URL('/verify-email', clientOrigin.origin);
    verificationUrl.searchParams.set('token', token);
    return verificationUrl.toString();
  } catch (_err) {
    throw new Error('Email verification configuration is invalid.');
  }
};

const sendEmailVerificationUnlocked = async (user, { isNewUser = false } = {}) => {
  if (!user?._id || !user.email || !user.name) {
    throw new TypeError('A valid user is required for email verification.');
  }

  const { token, tokenHash } = generateHashedToken();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);
  const sentAt = new Date();
  const verificationUrl = buildVerificationUrl(token);

  const previousTokenHash = user.emailVerificationTokenHash ?? null;
  const previousExpiresAt = user.emailVerificationExpiresAt ?? null;
  const previousSentAt = user.emailVerificationSentAt ?? null;

  if (!isNewUser) {
    const updateFilter = {
      _id: user._id,
      emailVerifiedAt: null,
      isVerified: { $ne: true },
      isActive: { $ne: false },
    };

    if (user.emailVerificationTokenHash !== undefined) {
      updateFilter.emailVerificationTokenHash = user.emailVerificationTokenHash;
    }
    if (user.emailVerificationSentAt !== undefined) {
      updateFilter.emailVerificationSentAt = user.emailVerificationSentAt;
    }

    const updateResult = await User.updateOne(
      updateFilter,
      {
        $set: {
          isVerified: false,
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: expiresAt,
          emailVerificationSentAt: sentAt,
        },
      }
    );

    if (updateResult.matchedCount !== 1) {
      throw new Error('Unable to prepare email verification.');
    }
  } else {
    await User.updateOne(
      { _id: user._id, emailVerifiedAt: null, isVerified: { $ne: true } },
      {
        $set: {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: expiresAt,
          emailVerificationSentAt: sentAt,
        },
      }
    );
  }

  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      verificationUrl,
      expiresInHours: EMAIL_VERIFICATION_TTL_HOURS,
    });
  } catch (err) {
    console.error('[AuthController] Verification email delivery failed:', {
      userId: String(user._id),
      isNewUser,
      code: err?.code || undefined,
      responseCode: err?.responseCode || undefined,
      message: err?.message || 'Unknown email delivery error',
    });

    if (!isNewUser) {
      try {
        if (previousTokenHash) {
          await User.updateOne(
            { _id: user._id, emailVerificationTokenHash: tokenHash },
            {
              $set: {
                emailVerificationTokenHash: previousTokenHash,
                emailVerificationExpiresAt: previousExpiresAt,
                emailVerificationSentAt: previousSentAt,
              },
            }
          );
        } else {
          await User.updateOne(
            { _id: user._id, emailVerificationTokenHash: tokenHash },
            {
              $unset: {
                emailVerificationTokenHash: 1,
                emailVerificationExpiresAt: 1,
                emailVerificationSentAt: 1,
              },
            }
          );
        }
      } catch (_cleanupErr) {
        // Preserve the generic delivery error and never expose database details.
      }
    }

    const deliveryError = new Error('Unable to send email verification.');
    deliveryError.code = err?.code;
    throw deliveryError;
  }

  return { expiresAt };
};

// Serializes token replacement and delivery per user within this process.
// Multi-instance deployments need a shared rate-limit store and distributed lock.
const sendEmailVerification = async (user, options = {}) => {
  const lockKey = String(user?._id || '');
  const previous = verificationLocks.get(lockKey) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => sendEmailVerificationUnlocked(user, options));
  verificationLocks.set(lockKey, current);

  try {
    return await current;
  } finally {
    if (verificationLocks.get(lockKey) === current) {
      verificationLocks.delete(lockKey);
    }
  }
};

// ── Helper: sign JWT and attach as HTTP-only cookie ─────────────────────────
const sendTokenResponse = (user, statusCode, res) => {
  const role = user.role || 'user';
  const isActive = user.isActive !== false;

  const token = jwt.sign(
    { id: user._id, role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

  const isProd = process.env.NODE_ENV === 'production';
  const cookieOptions = {
    httpOnly: true,                      // Not accessible via document.cookie
    secure: isProd,                      // HTTPS only in production (required for SameSite=None)
    sameSite: isProd ? 'none' : 'lax',   // Cross-site cookies for Vercel frontend + Render backend
    maxAge: 7 * 24 * 60 * 60 * 1000,     // 7 days in milliseconds
  };

  res
    .status(statusCode)
    .cookie('token', token, cookieOptions)
    .json({
      success: true,
      token,
      user: {
        _id:       user._id,
        name:      user.name,
        email:     user.email,
        role,
        isActive,
        isVerified: isUserEmailVerified(user),
        emailVerifiedAt: user.emailVerifiedAt,
        createdAt: user.createdAt,
      },
    });
};

// ── POST /api/auth/signup ────────────────────────────────────────────────────
const signup = async (req, res, next) => {
  try {
    const { name, email, password, confirmPassword } = req.body;
    const normalizedEmail = normalizeEmail(email);

    // Manual validation
    const errors = [];
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      errors.push('Name must be at least 2 characters');
    }
    if (!normalizedEmail || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      errors.push('Valid email is required');
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      errors.push('Password must be at least 6 characters');
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      errors.push('Passwords do not match');
    }
    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join('. ') });
    }

    // Check duplicate email
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      if (!isUserEmailVerified(existing)) {
        return res.status(409).json({
          success: false,
          code: 'EMAIL_EXISTS_UNVERIFIED',
          message: 'An account with this email already exists. Please verify your email or request a new verification link.',
        });
      }
      return res.status(409).json({ success: false, message: 'Email already registered.' });
    }

    // Validate email service & frontend URL configuration before persisting the user
    try {
      getEmailConfig();
      buildVerificationUrl('config-validation-token');
    } catch (configErr) {
      console.error('[AuthController] Signup aborted due to email/URL configuration error:', {
        message: configErr?.message,
      });
      return res.status(503).json({
        success: false,
        message: 'Email verification service is temporarily unavailable. Please try again later.',
      });
    }

    // Hash password with bcryptjs (salt rounds = 12)
    const passwordHash = await bcrypt.hash(password, 12);

    // Always force role: 'user', isActive: true, and isVerified: false
    const user = await User.create({
      name:     name.trim(),
      email:    normalizedEmail,
      passwordHash,
      role:     'user',
      isActive: true,
      isVerified: false,
      emailVerifiedAt: null,
    });

    try {
      await sendEmailVerification(user, { isNewUser: true });
    } catch (_err) {
      // Roll back newly created user so failed SMTP delivery never leaves orphaned unverified accounts
      try {
        await User.deleteOne({ _id: user._id, isVerified: false, emailVerifiedAt: null });
      } catch (rollbackErr) {
        console.error('[AuthController] Failed to roll back user after verification email error:', {
          userId: String(user._id),
          message: rollbackErr?.message,
        });
      }

      return res.status(503).json({
        success: false,
        message: 'We could not send your verification email right now. Please try again later.',
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Account created. Please check your email to verify your account before logging in.',
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        isActive: user.isActive !== false,
        isVerified: false,
        emailVerifiedAt: null,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, message: 'Email already registered.' });
    }
    next(err);
  }
};

// ── POST /api/auth/login ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    // Explicitly select passwordHash (excluded by default in schema)
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact an administrator.',
      });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (!isUserEmailVerified(user)) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address before logging in.',
      });
    }

    return sendTokenResponse(user, 200, res);
  } catch (err) {
    next(err);
  }
};

// ── GET /api/auth/verify-email/:token & POST /api/auth/verify-email ──────────
const verifyEmail = async (req, res, next) => {
  const rawToken = req.params?.token ?? req.body?.token ?? req.query?.token;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  if (!token) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_MISSING',
      message: 'A verification token is required.',
    });
  }

  try {
    const now = new Date();
    const tokenHash = hashToken(token);

    const verifiedUser = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { $gt: now },
        isVerified: { $ne: true },
        emailVerifiedAt: null,
      },
      {
        $set: {
          isVerified: true,
          emailVerifiedAt: now,
        },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
          emailVerificationSentAt: 1,
        },
      },
      { new: true, runValidators: true }
    );

    if (!verifiedUser) {
      const expiredUser = await User.findOneAndUpdate(
        {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: { $lte: now },
          isVerified: { $ne: true },
          emailVerifiedAt: null,
        },
        {
          $unset: {
            emailVerificationTokenHash: 1,
            emailVerificationExpiresAt: 1,
            emailVerificationSentAt: 1,
          },
        }
      ).select('_id');

      if (expiredUser) {
        return res.status(400).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'This verification link has expired. Please request a new verification email.',
        });
      }

      return res.status(400).json({
        success: false,
        code: 'TOKEN_INVALID',
        message: 'This verification link is invalid or has already been used.',
      });
    }

    return res.json({
      success: true,
      message: 'Email verified successfully. You can now log in.',
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/auth/resend-verification ───────────────────────────────────────
const resendVerification = async (req, res) => {
  const email = normalizeEmail(req.body?.email);

  try {
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return genericResendResponse(res);
    }

    const user = await User.findOne({ email })
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt +emailVerificationSentAt');

    if (!user || user.isActive === false || isUserEmailVerified(user)) {
      return genericResendResponse(res);
    }

    try {
      await sendEmailVerification(user, { isNewUser: false });
    } catch (err) {
      console.error('[AuthController] Resend verification failed:', {
        userId: String(user._id),
        code: err?.code || undefined,
        message: err?.message || 'Unknown error',
      });
    }

    return genericResendResponse(res);
  } catch (err) {
    console.error('[AuthController] Unexpected resend verification error:', {
      message: err?.message || 'Unknown error',
    });
    return genericResendResponse(res);
  }
};

// ── POST /api/auth/logout ────────────────────────────────────────────────────
const logout = (req, res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res
    .cookie('token', '', {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      expires: new Date(0),
    })
    .json({ success: true, message: 'Logged out successfully.' });
};

// ── GET /api/auth/me ─────────────────────────────────────────────────────────
const getMe = async (req, res, next) => {
  try {
    res.json({ success: true, user: req.user });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/auth/profile ────────────────────────────────────────────────────
const updateProfile = async (req, res, next) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Name cannot be empty.' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { name: name.trim() },
      { new: true, runValidators: true }
    );

    res.json({
      success: true,
      data: {
        _id:       updatedUser._id,
        name:      updatedUser.name,
        email:     updatedUser.email,
        role:      updatedUser.role || 'user',
        isActive:  updatedUser.isActive !== false,
        isVerified: isUserEmailVerified(updatedUser),
        createdAt: updatedUser.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  signup,
  login,
  logout,
  getMe,
  updateProfile,
  sendEmailVerification,
  verifyEmail,
  resendVerification,
  buildVerificationUrl,
};
