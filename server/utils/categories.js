// utils/categories.js
// Canonical expense categories and normalization helpers shared across Transactions, GroupExpenses, Budgets, and Insights.

const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Shopping',
  'Travel',
  'Transportation',
  'Entertainment',
  'Bills',
  'Healthcare',
  'Education',
  'Other',
];

const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Gift',
  'Gifts',
  'Investment',
  'Investments',
  'Other',
];

// Legacy values stored by earlier versions of SettleUp (kept for backward compatibility)
const LEGACY_EXPENSE_ALIASES = {
  Transport: 'Transportation',
  Health: 'Healthcare',
  Utilities: 'Bills',
};

const ALL_ACCEPTED_EXPENSE_CATEGORIES = [
  ...EXPENSE_CATEGORIES,
  ...Object.keys(LEGACY_EXPENSE_ALIASES),
];

const DISCRETIONARY_CATEGORIES = ['Entertainment', 'Shopping', 'Food', 'Travel'];

function normalizeExpenseCategory(category) {
  if (!category || typeof category !== 'string') return 'Other';
  const trimmed = category.trim();
  if (LEGACY_EXPENSE_ALIASES[trimmed]) {
    return LEGACY_EXPENSE_ALIASES[trimmed];
  }
  if (EXPENSE_CATEGORIES.includes(trimmed)) {
    return trimmed;
  }
  const caseMatch = EXPENSE_CATEGORIES.find(
    (c) => c.toLowerCase() === trimmed.toLowerCase()
  );
  return caseMatch || 'Other';
}

module.exports = {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  LEGACY_EXPENSE_ALIASES,
  ALL_ACCEPTED_EXPENSE_CATEGORIES,
  DISCRETIONARY_CATEGORIES,
  normalizeExpenseCategory,
};
