// src/services/financialInsightsService.js
import api from './api';

// Financial Insights Analytics & Suggestions
export const getInsightsSummary = (month) =>
  api.get('/financial-insights/summary', { params: { month } });

export const getInsightsCategories = (month) =>
  api.get('/financial-insights/categories', { params: { month } });

export const getInsightsTrends = (month, months = 6) =>
  api.get('/financial-insights/trends', { params: { month, months } });

export const getInsightsSuggestions = (month) =>
  api.get('/financial-insights/suggestions', { params: { month } });

// Budgets
export const getBudgets = (month) =>
  api.get('/budgets', { params: { month } });

export const createBudget = (data) =>
  api.post('/budgets', data);

export const updateBudget = (id, data) =>
  api.patch(`/budgets/${id}`, data);

export const deleteBudget = (id) =>
  api.delete(`/budgets/${id}`);

// Savings Goals
export const getSavingsGoals = (month) =>
  api.get('/savings-goals', { params: { month } });

export const createSavingsGoal = (data) =>
  api.post('/savings-goals', data);

export const updateSavingsGoal = (id, data) =>
  api.patch(`/savings-goals/${id}`, data);

export const addGoalContribution = (id, data) =>
  api.post(`/savings-goals/${id}/contributions`, data);

export const deleteSavingsGoal = (id) =>
  api.delete(`/savings-goals/${id}`);
