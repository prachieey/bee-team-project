// controllers/authController.js
// Authentication: signup, login, logout, getMe
// Demonstrates: bcryptjs hashing, JWT signing, HTTP-only cookies (Lecture 46-47)

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const User   = require('../models/User');
const { generateHashedToken, hashToken } = require('../utils/securityTokens');
const { sendVerificationEmail } = require('../services/emailService');

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const verificationLocks = new Map();

const genericResendResponse = (res) => res.status(202).json({
  success: true,
  message: 'If an account requires verification, a verification email will be sent.',
});

const normalizeEmail = (email) => (
  typeof email === 'string' ? email.toLowerCase().trim() : ''
);

const buildVerificationUrl = (token) => {
  // Development fallback only; production validation below requires HTTPS.
  const configuredOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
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
    || clientOrigin.pathname !== '/'
    || clientOrigin.search
    || clientOrigin.hash
    || (isProduction && !isHttps)
    || (!isProduction && isHttp && !isLocalhost)
  ) {
    throw new Error('Email verification configuration is invalid.');
  }

  try {
    const verificationUrl = new URL('/verify-email', clientOrigin);
    verificationUrl.searchParams.set('token', token);
    return verificationUrl.toString();
  } catch (_err) {
    throw new Error('Email verification configuration is invalid.');
  }
};

const sendEmailVerificationUnlocked = async (user) => {
  if (!user?._id || !user.email || !user.name) {
    throw new TypeError('A valid user is required for email verification.');
  }

  const { token, tokenHash } = generateHashedToken();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);
  const sentAt = new Date();
  const verificationUrl = buildVerificationUrl(token);
  const updateFilter = {
    _id: user._id,
    emailVerifiedAt: null,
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
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: expiresAt,
        emailVerificationSentAt: sentAt,
      },
    }
  );

  if (updateResult.matchedCount !== 1) {
    throw new Error('Unable to prepare email verification.');
  }

  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      verificationUrl,
    });
  } catch (_err) {
    try {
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
    } catch (_cleanupErr) {
      // Preserve the generic delivery error and never expose database details.
    }
    throw new Error('Unable to send email verification.');
  }

  return { expiresAt };
};

// Serializes token replacement and delivery per user within this process.
// Multi-instance deployments need a shared rate-limit store and distributed lock.
const sendEmailVerification = async (user) => {
  const lockKey = String(user?._id || '');
  const previous = verificationLocks.get(lockKey) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => sendEmailVerificationUnlocked(user));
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
        createdAt: user.createdAt,
      },
    });
};

// ── POST /api/auth/signup ────────────────────────────────────────────────────
const signup = async (req, res, next) => {
  try {
    const { name, email, password, confirmPassword } = req.body;

    // Manual validation (demonstrates JS validation – Lecture 5)
    const errors = [];
    if (!name    || name.trim().length < 2)      errors.push('Name must be at least 2 characters');
    if (!email   || !/^\S+@\S+\.\S+$/.test(email)) errors.push('Valid email is required');
    if (!password || password.length < 6)         errors.push('Password must be at least 6 characters');
    if (confirmPassword !== undefined && password !== confirmPassword) errors.push('Passwords do not match');
    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join('. ') });
    }

    // Check duplicate email
    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email already registered.' });
    }

    // Hash password with bcryptjs (salt rounds = 12)
    const passwordHash = await bcrypt.hash(password, 12);

    // Always force role: 'user' and isActive: true to prevent privilege escalation
    const user = await User.create({
      name:     name.trim(),
      email:    email.toLowerCase().trim(),
      passwordHash,
      role:     'user',
      isActive: true,
      emailVerifiedAt: null,
    });

    try {
      await sendEmailVerification(user);
    } catch (_err) {
      return res.status(503).json({
        success: false,
        message: 'Account created, but the verification email could not be sent. Please try again later.',
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Account created. Please verify your email address before logging in.',
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        isActive: user.isActive !== false,
        emailVerifiedAt: user.emailVerifiedAt,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/auth/login ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    // Explicitly select passwordHash (excluded by default in schema)
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');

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

    if (!user.emailVerifiedAt) {
      return res.status(403).json({
        success: false,
        message: 'Please verify your email address before logging in.',
      });
    }

    return sendTokenResponse(user, 200, res);
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/verify-email
const verifyEmail = async (req, res, next) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    return res.status(400).json({
      success: false,
      message: 'A verification token is required.',
    });
  }

  try {
    const now = new Date();
    const verifiedUser = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: { $gt: now },
        emailVerifiedAt: null,
      },
      {
        $set: { emailVerifiedAt: now },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
          emailVerificationSentAt: 1,
        },
      },
      { new: true, runValidators: true }
    ).select('+emailVerificationTokenHash +emailVerificationExpiresAt +emailVerificationSentAt');

    if (!verifiedUser) {
      return res.status(400).json({
        success: false,
        message: 'This verification token is invalid or expired.',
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

// POST /api/auth/resend-verification
const resendVerification = async (req, res, next) => {
  const email = normalizeEmail(req.body?.email);

  try {
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return genericResendResponse(res);
    }

    const user = await User.findOne({ email })
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt +emailVerificationSentAt');

    if (!user || user.isActive === false || user.emailVerifiedAt) {
      return genericResendResponse(res);
    }

    try {
      await sendEmailVerification(user);
    } catch (_err) {
      // Do not disclose account state, SMTP errors, or internal failures.
    }

    return genericResendResponse(res);
  } catch (_err) {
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
    // req.user is set by protect middleware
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
};


