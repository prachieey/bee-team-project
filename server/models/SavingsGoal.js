// models/SavingsGoal.js
// User-scoped savings goal and contribution ledger

const mongoose = require('mongoose');

const ContributionSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: [true, 'Contribution amount is required'],
      min: [0.01, 'Contribution must be greater than ₹0'],
    },
    note: {
      type: String,
      trim: true,
      maxlength: [160, 'Note cannot exceed 160 characters'],
      default: '',
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

const SavingsGoalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Goal name is required'],
      trim: true,
      minlength: [2, 'Goal name must be at least 2 characters'],
      maxlength: [100, 'Goal name cannot exceed 100 characters'],
    },
    targetAmount: {
      type: Number,
      required: [true, 'Target amount is required'],
      min: [1, 'Target amount must be at least ₹1'],
    },
    savedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Saved amount cannot be negative'],
    },
    targetDate: {
      type: Date,
      required: [true, 'Target date is required'],
    },
    monthlyIncome: {
      type: Number,
      default: null,
      min: [0, 'Monthly income cannot be negative'],
    },
    contributions: {
      type: [ContributionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

SavingsGoalSchema.index({ userId: 1, targetDate: 1 });

module.exports = mongoose.model('SavingsGoal', SavingsGoalSchema);
