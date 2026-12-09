// routes/admin.js
// Protected Admin API routes (JWT auth + admin role guard required on every endpoint)

const express = require('express');
const router = express.Router();
const { protect, requireAdmin } = require('../middleware/auth');
const {
  getDashboardStats,
  getUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
  flagUser,
  getFlaggedUsers,
  resolveUserFlag,
  getGroups,
  getGroupById,
  deleteGroupAdmin,
  getExpenses,
  getPersonalTransactions,
  getSettlements,
  getActivity,
} = require('../controllers/adminController');

// Enforce authentication and admin role on all /api/admin/* endpoints
router.use(protect, requireAdmin);

// Overview & Analytics
router.get('/dashboard/stats', getDashboardStats);
router.get('/activity', getActivity);

// User Management
router.get('/users', getUsers);
router.get('/users/flagged', getFlaggedUsers);
router.get('/users/:id', getUserById);
router.patch('/users/:id/status', updateUserStatus);
router.patch('/users/:id/role', updateUserRole);
router.patch('/users/:id/flag', flagUser);
router.patch('/users/:id/flag/resolve', resolveUserFlag);

// Group Management
router.get('/groups', getGroups);
router.get('/groups/:id', getGroupById);
router.delete('/groups/:id', deleteGroupAdmin);

// Expense & Transaction Management
router.get('/expenses', getExpenses);
router.get('/transactions', getPersonalTransactions);

// Settlement Management
router.get('/settlements', getSettlements);

module.exports = router;
