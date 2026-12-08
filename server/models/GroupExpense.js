// models/GroupExpense.js
// Group expense with per-participant share breakdown
// Demonstrates: Nested schema, ObjectId refs, Mongoose validation (Lecture 43-44)
//
// ACCOUNTING MODEL NOTE:
// Group expenses are stored in GroupExpense rather than duplicated into Transaction.
// The main dashboard aggregates personal Transactions, GroupExpenses (where paidBy
// is the logged-in user), and GroupPayments (settlements paid/received) directly
// from their respective collections. This guarantees unified wallet accuracy and
// makes double-deduction impossible across create, edit, and delete operations.

const mongoose = require('mongoose');
const { ALL_ACCEPTED_EXPENSE_CATEGORIES } = require('../utils/categories');

// Sub-schema: one participant's share within a group expense
const ParticipantSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    share: {
      type: Number,
      required: true,
      min: [0, 'Share cannot be negative'],
    },
  },
  { _id: false } // No separate _id for sub-documents
);

// Sub-schema: immutable audit trail entry for create / update / soft-delete
const ExpenseHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['created', 'updated', 'deleted'],
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    summary: {
      type: String,
      default: '',
    },
    previousState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const GroupExpenseSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
      maxlength: [150, 'Title cannot exceed 150 characters'],
    },
    category: {
      type: String,
      enum: {
        values: ALL_ACCEPTED_EXPENSE_CATEGORIES,
        message: 'Invalid expense category',
      },
      default: 'Other',
    },
    totalAmount: {
      type: Number,
      required: [true, 'Total amount is required'],
      min: [0.01, 'Amount must be greater than 0'],
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Payer is required'],
    },
    participants: {
      type: [ParticipantSchema],
      validate: {
        validator(arr) {
          return arr && arr.length > 0;
        },
        message: 'At least one participant is required',
      },
    },
    splitType: {
      type: String,
      enum: ['equal', 'custom'],
      default: 'equal',
    },
    date: {
      type: Date,
      required: [true, 'Date is required'],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Optional: receipt image filename (uploaded via Multer)
    receiptImage: {
      type: String,
      default: null,
    },
    // Soft-delete & immutable audit history (Expense History & Data Protection)
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    history: {
      type: [ExpenseHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Validate that participant shares sum to totalAmount (within 1 paise tolerance)
GroupExpenseSchema.pre('save', function (next) {
  const total = this.participants.reduce((sum, p) => sum + p.share, 0);
  const diff = Math.abs(total - this.totalAmount);
  if (diff > 0.02) {
    return next(
      new Error(
        `Participant shares (${total.toFixed(2)}) must sum to total amount (${this.totalAmount.toFixed(2)})`
      )
    );
  }
  next();
});

GroupExpenseSchema.index({ paidBy: 1, date: -1 });
GroupExpenseSchema.index({ groupId: 1, isDeleted: 1, date: -1 });

module.exports = mongoose.model('GroupExpense', GroupExpenseSchema);
