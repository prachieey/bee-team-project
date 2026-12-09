// middleware/auth.js
// JWT authentication middleware
// Reads the token from HTTP-only cookie (browser) or Authorization: Bearer header (Postman/cURL)
// Demonstrates: JWT verification, middleware chain, req.user context (Lecture 40, 46-47)

const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  // 1. Try reading token from HTTP-only cookie
  if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }
  // 2. Fallback to Authorization: Bearer <token> header for API clients / Postman
  else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authenticated. Please log in.',
    });
  }

  try {
    // Verify token signature and expiry
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Attach user to request (excluding passwordHash)
    req.user = await User.findById(decoded.id).select('-passwordHash');

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists.',
      });
    }

    if (req.user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Account has been deactivated. Please contact an administrator.',
      });
    }

    const isEmailVerified = req.user.isVerified === true || Boolean(req.user.emailVerifiedAt);
    if (!isEmailVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address before logging in.',
      });
    }

    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token. Please log in again.',
    });
  }
};

// Role-based access guard: restricts endpoints to users with specific roles
const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    const userRole = req.user?.role || 'user';
    if (!req.user || !roles.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Administrator privileges required.',
      });
    }
    next();
  };
};

const requireAdmin = authorizeRoles('admin');

module.exports = { protect, authorizeRoles, requireAdmin };
