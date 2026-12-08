// models/Budget.js
// User-scoped monthly overall and category budget limits

const mongoose = require('mongoose');
const { EXPENSE_CATEGORIES } = require('../utils/categories');

const BUDGET_CATEGORIES = ['Overall', ...EXPENSE_CATEGORIES];

const BudgetSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    month: {
      type: String,
      required: [true, 'Month (YYYY-MM) is required'],
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: BUDGET_CATEGORIES,
        message: 'Invalid budget category',
      },
    },
    limitAmount: {
      type: Number,
      required: [true, 'Budget limit amount is required'],
      min: [1, 'Budget limit must be at least ₹1'],
    },
    alertThreshold: {
      type: Number,
      default: 80,
      min: [50, 'Alert threshold must be at least 50%'],
      max: [100, 'Alert threshold cannot exceed 100%'],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [200, 'Notes cannot exceed 200 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// One budget per user + month + category
BudgetSchema.index({ userId: 1, month: 1, category: 1 }, { unique: true });

module.exports = mongoose.model('Budget', BudgetSchema);
module.exports.BUDGET_CATEGORIES = BUDGET_CATEGORIES;
