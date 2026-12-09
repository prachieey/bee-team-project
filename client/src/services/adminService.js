// src/services/adminService.js
import api from './api';

// Dashboard Overview & Activity
export const getAdminDashboardStats = (params = {}) =>
  api.get('/admin/dashboard/stats', { params });

export const getAdminActivity = (params = {}) =>
  api.get('/admin/activity', { params });

// User Management
export const getAdminUsers = (params = {}) =>
  api.get('/admin/users', { params });

export const getAdminUserById = (id) =>
  api.get(`/admin/users/${id}`);

export const updateAdminUserStatus = (id, isActive) =>
  api.patch(`/admin/users/${id}/status`, { isActive });

export const updateAdminUserRole = (id, role) =>
  api.patch(`/admin/users/${id}/role`, { role });

export const getFlaggedAdminUsers = (params = {}) =>
  api.get('/admin/users/flagged', { params });

export const flagAdminUser = (id, reason) =>
  api.patch(`/admin/users/${id}/flag`, { reason });

export const resolveAdminUserFlag = (id) =>
  api.patch(`/admin/users/${id}/flag/resolve`);

// Group Management
export const getAdminGroups = (params = {}) =>
  api.get('/admin/groups', { params });

export const getAdminGroupById = (id) =>
  api.get(`/admin/groups/${id}`);

export const deleteAdminGroup = (id) =>
  api.delete(`/admin/groups/${id}`);

// Expense & Personal Transaction Management
export const getAdminExpenses = (params = {}) =>
  api.get('/admin/expenses', { params });

export const getAdminPersonalTransactions = (params = {}) =>
  api.get('/admin/transactions', { params });

// Settlement Management
export const getAdminSettlements = (params = {}) =>
  api.get('/admin/settlements', { params });
