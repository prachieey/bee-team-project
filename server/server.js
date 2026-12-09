// server.js
// SettleUp Express Application Entry Point
// Demonstrates: Express setup, middleware chain, CORS, cookie-parser (Lecture 38-42)

require('dotenv').config();

const express      = require('express');
const cors         = require('cors');
const cookieParser = require('cookie-parser');
const path         = require('path');

const connectDB    = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { verifyEmailConnection } = require('./services/emailService');

// ── Route imports ─────────────────────────────────────────────────────────────
const authRoutes              = require('./routes/auth');
const transactionRoutes       = require('./routes/transactions');
const dashboardRoutes         = require('./routes/dashboard');
const groupRoutes             = require('./routes/groups');
const adminRoutes             = require('./routes/admin');
const financialInsightsRoutes = require('./routes/financialInsights');
const budgetRoutes            = require('./routes/budgets');
const savingsGoalRoutes       = require('./routes/savingsGoals');

// ── Connect to MongoDB Atlas (eagerly in local mode; per-request cached in serverless) ─
if (!process.env.VERCEL) {
  connectDB();
}

// ── Initialize Express ────────────────────────────────────────────────────────
const app = express();

// Trust reverse proxy (Render/Vercel) so HTTPS secure cookies work properly
app.set('trust proxy', 1);

// ── Global Middleware ─────────────────────────────────────────────────────────

// CORS: allow requests from configured origins (CLIENT_ORIGIN / FRONTEND_URL) with credentials (cookies)
const rawOriginEntries = [
  ...(process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : []),
  ...(process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',') : []),
];
const allowedOrigins = Array.from(
  new Set(
    (rawOriginEntries.length > 0 ? rawOriginEntries : ['http://localhost:5173'])
      .map((entry) => {
        const cleaned = entry.trim().replace(/\/+$/, '');
        if (!cleaned) return '';
        try {
          return new URL(cleaned).origin;
        } catch {
          return cleaned;
        }
      })
      .filter(Boolean)
  )
);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (curl, health checks) with no Origin header
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true, // Required for HTTP-only cookies
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json());          // Parse JSON request bodies
app.use(express.urlencoded({ extended: true })); // Parse form data
app.use(cookieParser());          // Parse cookies

// Serve uploaded receipt images statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Ensure MongoDB connection is ready before handling API routes (critical for serverless cold starts)
app.use('/api', async (req, _res, next) => {
  if (req.path === '/health') return next();
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth',               authRoutes);
app.use('/api/transactions',       transactionRoutes);
app.use('/api/dashboard',          dashboardRoutes);
app.use('/api/groups',             groupRoutes);
app.use('/api/admin',              adminRoutes);
app.use('/api/financial-insights', financialInsightsRoutes);
app.use('/api/budgets',            budgetRoutes);
app.use('/api/savings-goals',      savingsGoalRoutes);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ success: true, message: 'SettleUp API is running', timestamp: new Date().toISOString() });
});

// ── 404 handler for unknown API routes ────────────────────────────────────────
app.use('/api/*', (_req, res) => {
  res.status(404).json({ success: false, message: 'API route not found.' });
});

// ── Centralized Error Handler (must be last middleware) ───────────────────────
app.use(errorHandler);

// ── Start Server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚀 SettleUp server running on http://localhost:${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`   Allowed origins: ${allowedOrigins.join(', ')}`);

    if (process.env.SMTP_HOST && process.env.NODE_ENV !== 'test') {
      verifyEmailConnection()
        .then(() => {
          console.log(`✅ SMTP connection verified (${process.env.SMTP_HOST.trim()})`);
        })
        .catch((err) => {
          console.warn(`⚠️  SMTP connection check failed: ${err.message}`);
        });
    }
  });
}

module.exports = app;

