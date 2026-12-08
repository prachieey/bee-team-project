// controllers/savingsGoalController.js
// User-scoped savings goal CRUD and contribution tracking

const mongoose = require('mongoose');
const SavingsGoal = require('../models/SavingsGoal');
const { buildUserFinancialContext, getCurrentMonthKey } = require('../services/financialAnalyticsService');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// ── GET /api/savings-goals ───────────────────────────────────────────────────
const getSavingsGoals = async (req, res, next) => {
  try {
    const monthKey = req.query.month || getCurrentMonthKey();
    const context = await buildUserFinancialContext(req.user._id, monthKey, 6);

    res.json({
      success: true,
      count: context.goals.length,
      data: context.goals,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/savings-goals ──────────────────────────────────────────────────
const createSavingsGoal = async (req, res, next) => {
  try {
    const { name, targetAmount, targetDate, initialSavedAmount = 0, monthlyIncome } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Goal name must be at least 2 characters.' });
    }

    const numTarget = Number(targetAmount);
    if (!targetAmount || isNaN(numTarget) || numTarget < 1) {
      return res.status(400).json({ success: false, message: 'Target amount must be at least ₹1.' });
    }

    if (!targetDate) {
      return res.status(400).json({ success: false, message: 'Target date is required.' });
    }
    const parsedTargetDate = new Date(targetDate);
    if (isNaN(parsedTargetDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Valid target date is required.' });
    }

    const numInitial = Number(initialSavedAmount) || 0;
    if (numInitial < 0) {
      return res.status(400).json({ success: false, message: 'Initial saved amount cannot be negative.' });
    }

    let parsedIncome = null;
    if (monthlyIncome !== undefined && monthlyIncome !== null && monthlyIncome !== '') {
      const numIncome = Number(monthlyIncome);
      if (isNaN(numIncome) || numIncome < 0) {
        return res.status(400).json({ success: false, message: 'Monthly income must be 0 or greater.' });
      }
      parsedIncome = Math.round(numIncome * 100) / 100;
    }

    const contributions = numInitial > 0
      ? [{ amount: Math.round(numInitial * 100) / 100, note: 'Initial savings deposit', date: new Date() }]
      : [];

    const created = await SavingsGoal.create({
      userId: req.user._id,
      name: name.trim(),
      targetAmount: Math.round(numTarget * 100) / 100,
      savedAmount: Math.round(numInitial * 100) / 100,
      targetDate: parsedTargetDate,
      monthlyIncome: parsedIncome,
      contributions,
    });

    const context = await buildUserFinancialContext(req.user._id, getCurrentMonthKey(), 6);
    const enriched = context.goals.find((g) => g._id.toString() === created._id.toString()) || created;

    res.status(201).json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── PATCH /api/savings-goals/:id ─────────────────────────────────────────────
const updateSavingsGoal = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid goal ID.' });
    }

    const goal = await SavingsGoal.findById(id);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    if (goal.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to modify this goal.' });
    }

    const { name, targetAmount, targetDate, monthlyIncome } = req.body;

    if (name !== undefined) {
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ success: false, message: 'Goal name must be at least 2 characters.' });
      }
      goal.name = name.trim();
    }

    if (targetAmount !== undefined) {
      const numTarget = Number(targetAmount);
      if (isNaN(numTarget) || numTarget < 1) {
        return res.status(400).json({ success: false, message: 'Target amount must be at least ₹1.' });
      }
      goal.targetAmount = Math.round(numTarget * 100) / 100;
    }

    if (targetDate !== undefined) {
      const parsedDate = new Date(targetDate);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Valid target date is required.' });
      }
      goal.targetDate = parsedDate;
    }

    if (monthlyIncome !== undefined) {
      if (monthlyIncome === null || monthlyIncome === '') {
        goal.monthlyIncome = null;
      } else {
        const numIncome = Number(monthlyIncome);
        if (isNaN(numIncome) || numIncome < 0) {
          return res.status(400).json({ success: false, message: 'Monthly income must be 0 or greater.' });
        }
        goal.monthlyIncome = Math.round(numIncome * 100) / 100;
      }
    }

    await goal.save();

    const context = await buildUserFinancialContext(req.user._id, getCurrentMonthKey(), 6);
    const enriched = context.goals.find((g) => g._id.toString() === goal._id.toString()) || goal;

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/savings-goals/:id/contributions ────────────────────────────────
const addContribution = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid goal ID.' });
    }

    const goal = await SavingsGoal.findById(id);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    if (goal.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this goal.' });
    }

    const { amount, note = '', date } = req.body;
    const numAmount = Number(amount);
    if (!amount || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Contribution amount must be greater than ₹0.' });
    }

    const parsedDate = date ? new Date(date) : new Date();
    if (isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid contribution date.' });
    }

    const roundedAmount = Math.round(numAmount * 100) / 100;
    goal.contributions.push({
      amount: roundedAmount,
      note: typeof note === 'string' ? note.trim() : '',
      date: parsedDate,
    });
    goal.savedAmount = Math.round(((Number(goal.savedAmount) || 0) + roundedAmount) * 100) / 100;

    await goal.save();

    const context = await buildUserFinancialContext(req.user._id, getCurrentMonthKey(), 6);
    const enriched = context.goals.find((g) => g._id.toString() === goal._id.toString()) || goal;

    res.status(201).json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/savings-goals/:id ────────────────────────────────────────────
const deleteSavingsGoal = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid goal ID.' });
    }

    const goal = await SavingsGoal.findById(id);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    if (goal.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this goal.' });
    }

    await goal.deleteOne();
    res.json({ success: true, message: 'Savings goal deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getSavingsGoals,
  createSavingsGoal,
  updateSavingsGoal,
  addContribution,
  deleteSavingsGoal,
};
