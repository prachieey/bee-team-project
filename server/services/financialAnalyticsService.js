// services/financialAnalyticsService.js
// Accurate monthly personal + allocated group-share expense analytics using integer-paise arithmetic.
// Settlements/repayments (GroupPayment) are never counted as expenses.

const Transaction = require('../models/Transaction');
const GroupExpense = require('../models/GroupExpense');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const { EXPENSE_CATEGORIES, normalizeExpenseCategory } = require('../utils/categories');

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const toPaise = (val) => Math.round((Number(val) || 0) * 100);
const fromPaise = (paise) => Math.round(paise) / 100;

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function parseMonthKey(monthParam) {
  const monthKey = (monthParam && typeof monthParam === 'string' && monthParam.trim())
    ? monthParam.trim()
    : getCurrentMonthKey();

  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (!match) {
    const err = new Error('Month must be in YYYY-MM format (e.g. 2026-12).');
    err.statusCode = 400;
    throw err;
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10); // 1..12
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  return {
    monthKey,
    year,
    month,
    label: `${MONTH_SHORT[month - 1]} ${year}`,
    shortLabel: `${MONTH_SHORT[month - 1]} ${String(year).slice(-2)}`,
    start,
    end,
  };
}

function shiftMonthKey(monthKey, deltaMonths) {
  const { year, month } = parseMonthKey(monthKey);
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function dateToMonthKey(dateInput) {
  const d = new Date(dateInput);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Fetches personal transactions and group expenses for a user across N consecutive months
 * ending at `endMonthKey`, returning exact per-month buckets and raw records for pattern detection.
 */
async function computeMonthlySeries(userId, endMonthKey, monthCount = 6) {
  const userIdStr = userId.toString();
  const startMonthKey = shiftMonthKey(endMonthKey, -(monthCount - 1));
  const { start } = parseMonthKey(startMonthKey);
  const { end } = parseMonthKey(endMonthKey);

  const [transactions, groupExpenses] = await Promise.all([
    Transaction.find({
      userId,
      date: { $gte: start, $lte: end },
    })
      .sort({ date: -1 })
      .lean(),
    GroupExpense.find({
      isDeleted: { $ne: true },
      date: { $gte: start, $lte: end },
      $or: [{ 'participants.userId': userId }, { paidBy: userId }],
    })
      .populate('groupId', 'name')
      .sort({ date: -1 })
      .lean(),
  ]);

  // Initialize ordered buckets
  const monthKeys = [];
  const buckets = new Map();
  for (let i = 0; i < monthCount; i++) {
    const mk = shiftMonthKey(startMonthKey, i);
    const meta = parseMonthKey(mk);
    const catMap = {};
    EXPENSE_CATEGORIES.forEach((c) => {
      catMap[c] = { personalPaise: 0, groupPaise: 0, count: 0 };
    });
    monthKeys.push(mk);
    buckets.set(mk, {
      monthKey: mk,
      label: meta.label,
      shortLabel: meta.shortLabel,
      personalPaise: 0,
      personalCount: 0,
      personalIncomePaise: 0,
      groupSharePaise: 0,
      groupShareCount: 0,
      groupPaidOutOfPocketPaise: 0,
      categories: catMap,
      items: [], // normalized expense items for recurring pattern detection
    });
  }

  // 1. Personal transactions
  transactions.forEach((txn) => {
    const mk = dateToMonthKey(txn.date);
    const bucket = buckets.get(mk);
    if (!bucket) return;

    const amtPaise = toPaise(txn.amount);
    if (txn.type === 'income') {
      bucket.personalIncomePaise += amtPaise;
      return;
    }

    const cat = normalizeExpenseCategory(txn.category);
    bucket.personalPaise += amtPaise;
    bucket.personalCount += 1;
    bucket.categories[cat].personalPaise += amtPaise;
    bucket.categories[cat].count += 1;
    bucket.items.push({
      source: 'personal',
      title: (txn.description || cat || '').trim(),
      category: cat,
      amount: fromPaise(amtPaise),
      date: txn.date,
      monthKey: mk,
    });
  });

  // 2. Group expenses (allocated share ONLY — never full bill unless user's share equals it)
  groupExpenses.forEach((exp) => {
    const mk = dateToMonthKey(exp.date);
    const bucket = buckets.get(mk);
    if (!bucket) return;

    // Track cash paid out of pocket separately for transparency
    if (exp.paidBy && exp.paidBy.toString() === userIdStr) {
      bucket.groupPaidOutOfPocketPaise += toPaise(exp.totalAmount);
    }

    // Sum only the user's allocated participant share(s)
    const userSharePaise = (exp.participants || []).reduce((sum, p) => {
      if (p.userId && p.userId.toString() === userIdStr) {
        return sum + toPaise(p.share);
      }
      return sum;
    }, 0);

    if (userSharePaise <= 0) return;

    const cat = normalizeExpenseCategory(exp.category);
    bucket.groupSharePaise += userSharePaise;
    bucket.groupShareCount += 1;
    bucket.categories[cat].groupPaise += userSharePaise;
    bucket.categories[cat].count += 1;
    bucket.items.push({
      source: 'group',
      title: (exp.title || cat || '').trim(),
      groupName: exp.groupId?.name || 'Group',
      category: cat,
      amount: fromPaise(userSharePaise),
      date: exp.date,
      monthKey: mk,
    });
  });

  // Convert buckets into clean response objects
  const series = monthKeys.map((mk) => {
    const b = buckets.get(mk);
    const combinedPaise = b.personalPaise + b.groupSharePaise;

    const categoryBreakdown = EXPENSE_CATEGORIES.map((cat) => {
      const c = b.categories[cat];
      const totalPaise = c.personalPaise + c.groupPaise;
      return {
        category: cat,
        personalAmount: fromPaise(c.personalPaise),
        groupShareAmount: fromPaise(c.groupPaise),
        totalAmount: fromPaise(totalPaise),
        count: c.count,
        percentage: combinedPaise > 0 ? Math.round((totalPaise / combinedPaise) * 1000) / 10 : 0,
      };
    })
      .filter((c) => c.totalAmount > 0 || c.count > 0)
      .sort((aItem, bItem) => bItem.totalAmount - aItem.totalAmount);

    return {
      month: mk,
      label: b.label,
      shortLabel: b.shortLabel,
      personalSpending: fromPaise(b.personalPaise),
      personalCount: b.personalCount,
      personalIncome: fromPaise(b.personalIncomePaise),
      groupShareSpending: fromPaise(b.groupSharePaise),
      groupShareCount: b.groupShareCount,
      groupPaidOutOfPocket: fromPaise(b.groupPaidOutOfPocketPaise),
      combinedSpending: fromPaise(combinedPaise),
      categoryBreakdown,
      items: b.items,
    };
  });

  return series;
}

/**
 * Computes full analytics context for a user & selected month, including budgets and savings goals.
 */
async function buildUserFinancialContext(userId, monthParam, trendMonths = 6) {
  const { monthKey, label } = parseMonthKey(monthParam);
  const windowMonths = Math.max(6, Math.min(12, parseInt(trendMonths, 10) || 6));

  const [series, budgets, goals] = await Promise.all([
    computeMonthlySeries(userId, monthKey, windowMonths),
    Budget.find({ userId, month: monthKey }).lean(),
    SavingsGoal.find({ userId }).sort({ targetDate: 1 }).lean(),
  ]);

  const current = series[series.length - 1];
  const previous = series.length >= 2 ? series[series.length - 2] : null;
  const priorMonths = series.slice(0, -1); // up to (windowMonths - 1) earlier months

  const prevCombined = previous ? previous.combinedSpending : 0;
  let percentageChange = 0;
  if (prevCombined > 0) {
    percentageChange =
      Math.round(((current.combinedSpending - prevCombined) / prevCombined) * 1000) / 10;
  } else if (current.combinedSpending > 0) {
    percentageChange = null; // No baseline spending in prior month
  }

  const highestCategory = current.categoryBreakdown[0] || null;

  // Build category map for current & previous month
  const currentCatMap = new Map(current.categoryBreakdown.map((c) => [c.category, c]));
  const prevCatMap = new Map((previous?.categoryBreakdown || []).map((c) => [c.category, c]));

  // Enrich budgets with actual spending in the selected month
  const enrichedBudgets = budgets.map((b) => {
    const spent =
      b.category === 'Overall'
        ? current.combinedSpending
        : currentCatMap.get(b.category)?.totalAmount || 0;
    const limit = Number(b.limitAmount) || 0;
    const threshold = Number(b.alertThreshold) || 80;
    const percentageUsed = limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0;
    const remainingAmount = Math.round((limit - spent) * 100) / 100;
    const overspentAmount = spent > limit ? Math.round((spent - limit) * 100) / 100 : 0;
    const status =
      spent > limit ? 'exceeded' : percentageUsed >= threshold ? 'warning' : 'on_track';

    return {
      ...b,
      spentAmount: spent,
      remainingAmount,
      overspentAmount,
      percentageUsed,
      status,
    };
  });

  // Enrich savings goals with progress & suggested monthly contribution
  const now = new Date();
  const enrichedGoals = goals.map((g) => {
    const target = Number(g.targetAmount) || 0;
    const saved = Number(g.savedAmount) || 0;
    const remaining = Math.max(0, Math.round((target - saved) * 100) / 100);
    const progressPercentage =
      target > 0 ? Math.min(100, Math.round((saved / target) * 1000) / 10) : 0;

    const td = new Date(g.targetDate);
    const monthsDiff =
      (td.getUTCFullYear() - now.getUTCFullYear()) * 12 +
      (td.getUTCMonth() - now.getUTCMonth());
    const monthsRemaining = Math.max(0, monthsDiff);
    const effectiveMonths = monthsDiff <= 0 ? 1 : monthsDiff;
    const suggestedMonthlyContribution =
      remaining > 0 ? Math.ceil((remaining / effectiveMonths) * 100) / 100 : 0;

    // Savings rate only computed when user explicitly entered monthlyIncome or logged income
    const declaredIncome = Number(g.monthlyIncome) > 0 ? Number(g.monthlyIncome) : null;
    const effectiveIncome = declaredIncome ?? (current.personalIncome > 0 ? current.personalIncome : null);
    const savingsRatePercent =
      effectiveIncome && effectiveIncome > 0 && suggestedMonthlyContribution > 0
        ? Math.round((suggestedMonthlyContribution / effectiveIncome) * 1000) / 10
        : null;

    return {
      ...g,
      remainingAmount: remaining,
      progressPercentage,
      monthsRemaining,
      isPastDue: td < now && remaining > 0,
      isCompleted: remaining === 0,
      suggestedMonthlyContribution,
      incomeUsedForAnalysis: effectiveIncome,
      incomeSource: declaredIncome ? 'goal_input' : current.personalIncome > 0 ? 'logged_income' : null,
      requiredIncomeSharePercent: savingsRatePercent,
    };
  });

  return {
    month: monthKey,
    label,
    summary: {
      month: monthKey,
      label,
      personalSpending: current.personalSpending,
      personalCount: current.personalCount,
      personalIncome: current.personalIncome,
      groupShareSpending: current.groupShareSpending,
      groupShareCount: current.groupShareCount,
      groupPaidOutOfPocket: current.groupPaidOutOfPocket,
      combinedSpending: current.combinedSpending,
      previousMonth: previous ? previous.month : shiftMonthKey(monthKey, -1),
      previousMonthLabel: previous ? previous.label : parseMonthKey(shiftMonthKey(monthKey, -1)).label,
      previousMonthSpending: prevCombined,
      spendingDelta: Math.round((current.combinedSpending - prevCombined) * 100) / 100,
      percentageChange,
      highestCategory,
    },
    categories: current.categoryBreakdown.map((c) => {
      const prevAmt = prevCatMap.get(c.category)?.totalAmount || 0;
      const delta = Math.round((c.totalAmount - prevAmt) * 100) / 100;
      const pctChange =
        prevAmt > 0 ? Math.round(((c.totalAmount - prevAmt) / prevAmt) * 1000) / 10 : null;
      return {
        ...c,
        previousMonthAmount: prevAmt,
        deltaFromPrevious: delta,
        percentageChange: pctChange,
      };
    }),
    trends: series.map(({ items, ...rest }) => rest),
    seriesWithItems: series,
    priorMonths,
    budgets: enrichedBudgets,
    goals: enrichedGoals,
  };
}

module.exports = {
  getCurrentMonthKey,
  parseMonthKey,
  shiftMonthKey,
  computeMonthlySeries,
  buildUserFinancialContext,
};
