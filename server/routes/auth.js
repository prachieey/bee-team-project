// routes/auth.js
const express = require('express');
const router  = express.Router();
const {
  signup,
  login,
  logout,
  getMe,
  updateProfile,
  verifyEmail,
  resendVerification,
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const {
  resendIpLimiter,
  resendEmailLimiter,
} = require('../middleware/rateLimiters');

router.post('/signup', signup);
router.post('/login',  login);
router.post('/logout', logout);
router.post('/verify-email', verifyEmail);
router.post('/resend-verification', resendIpLimiter, resendEmailLimiter, resendVerification);
router.get('/me',      protect, getMe);
router.put('/profile', protect, updateProfile);

module.exports = router;
