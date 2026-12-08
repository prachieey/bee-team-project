// controllers/budgetController.js
// User-scoped monthly overall & category budget CRUD with real-time spending evaluation

const mongoose = require('mongoose');
const Budget = require('../models/Budget');
const { BUDGET_CATEGORIES } = require('../models/Budget');
const {
  getCurrentMonthKey,
  parseMonthKey,
  buildUserFinancialContext,
} = require('../services/financialAnalyticsService');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// ── GET /api/budgets?month=YYYY-MM ───────────────────────────────────────────
const getBudgets = async (req, res, next) => {
  try {
    const monthKey = req.query.month || getCurrentMonthKey();
    const context = await buildUserFinancialContext(req.user._id, monthKey, 6);

    res.json({
      success: true,
      month: context.month,
      count: context.budgets.length,
      data: context.budgets,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/budgets ────────────────────────────────────────────────────────
const createBudget = async (req, res, next) => {
  try {
    const { month, category, limitAmount, alertThreshold = 80, notes = '' } = req.body;
    const { monthKey } = parseMonthKey(month);

    if (!category || !BUDGET_CATEGORIES.includes(category)) {
      return res.status(400).json({
        success: false,
        message: `Category must be one of: ${BUDGET_CATEGORIES.join(', ')}.`,
      });
    }

    const numLimit = Number(limitAmount);
    if (!limitAmount || isNaN(numLimit) || numLimit < 1) {
      return res.status(400).json({
        success: false,
        message: 'Budget limit amount must be at least ₹1.',
      });
    }

    const numThreshold = Number(alertThreshold);
    if (isNaN(numThreshold) || numThreshold < 50 || numThreshold > 100) {
      return res.status(400).json({
        success: false,
        message: 'Alert threshold must be between 50% and 100%.',
      });
    }

    const existing = await Budget.findOne({
      userId: req.user._id,
      month: monthKey,
      category,
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `A budget for ${category} in ${monthKey} already exists. Please edit it instead.`,
      });
    }

    const created = await Budget.create({
      userId: req.user._id,
      month: monthKey,
      category,
      limitAmount: Math.round(numLimit * 100) / 100,
      alertThreshold: Math.round(numThreshold),
      notes: typeof notes === 'string' ? notes.trim() : '',
    });

    const context = await buildUserFinancialContext(req.user._id, monthKey, 6);
    const enriched = context.budgets.find((b) => b._id.toString() === created._id.toString()) || created;

    res.status(201).json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── PATCH /api/budgets/:id ───────────────────────────────────────────────────
const updateBudget = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
    }

    const budget = await Budget.findById(id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found.' });
    }

    if (budget.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to modify this budget.' });
    }

    const { limitAmount, alertThreshold, notes, category } = req.body;

    if (category !== undefined) {
      if (!BUDGET_CATEGORIES.includes(category)) {
        return res.status(400).json({ success: false, message: 'Invalid budget category.' });
      }
      budget.category = category;
    }

    if (limitAmount !== undefined) {
      const numLimit = Number(limitAmount);
      if (isNaN(numLimit) || numLimit < 1) {
        return res.status(400).json({ success: false, message: 'Budget limit amount must be at least ₹1.' });
      }
      budget.limitAmount = Math.round(numLimit * 100) / 100;
    }

    if (alertThreshold !== undefined) {
      const numThreshold = Number(alertThreshold);
      if (isNaN(numThreshold) || numThreshold < 50 || numThreshold > 100) {
        return res.status(400).json({ success: false, message: 'Alert threshold must be between 50% and 100%.' });
      }
      budget.alertThreshold = Math.round(numThreshold);
    }

    if (notes !== undefined) {
      budget.notes = typeof notes === 'string' ? notes.trim() : '';
    }

    await budget.save();

    const context = await buildUserFinancialContext(req.user._id, budget.month, 6);
    const enriched = context.budgets.find((b) => b._id.toString() === budget._id.toString()) || budget;

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/budgets/:id ──────────────────────────────────────────────────
const deleteBudget = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
    }

    const budget = await Budget.findById(id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found.' });
    }

    if (budget.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this budget.' });
    }

    await budget.deleteOne();
    res.json({ success: true, message: 'Budget deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getBudgets,
  createBudget,
  updateBudget,
  deleteBudget,
};
