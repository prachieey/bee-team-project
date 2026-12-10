const User = require('../models/User');
const Transaction = require('../models/Transaction');
const GroupExpense = require('../models/GroupExpense');
const GroupPayment = require('../models/GroupPayment');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sumBy = (items, getVal) => round2(items.reduce((sum, item) => sum + (Number(getVal(item)) || 0), 0));
const getName = (user, fallback = 'Member') => user?.name || user?.email || fallback;
const makeSegment = (total, items) => ({ total, count: items.length, items });

const formatPersonalTxn = (t, type) => ({
  _id: t._id,
  title: t.description || t.category,
  category: t.category,
  description: t.description || t.category,
  amount: round2(t.amount),
  date: t.date,
  createdAt: t.createdAt,
  type,
  source: 'personal',
});

// GET /api/dashboard/summary
const getDashboardSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const currentYear = new Date().getFullYear();
    const yearStart = new Date(`${currentYear}-01-01T00:00:00.000Z`);
    const yearEnd = new Date(`${currentYear}-12-31T23:59:59.999Z`);

    const [
      userDoc,
      incomeTxns,
      personalExpenseTxns,
      groupExpensesPaidDocs,
      settlementsPaidDocs,
      reimbursementsReceivedDocs,
      personalCategoryBreakdown,
      personalMonthly,
      groupMonthly,
      settlementPaidMonthly,
    ] = await Promise.all([
      User.findById(userId).select('openingBalance createdAt').lean(),
      Transaction.find({ userId, type: 'income' }).sort({ date: -1, createdAt: -1 }).lean(),
      Transaction.find({ userId, type: 'expense' }).sort({ date: -1, createdAt: -1 }).lean(),
      GroupExpense.find({ paidBy: userId, isDeleted: { $ne: true } })
        .populate('groupId', 'name')
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      GroupPayment.find({ from: userId })
        .populate('groupId', 'name')
        .populate('to', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .lean(),
      GroupPayment.find({ to: userId })
        .populate('groupId', 'name')
        .populate('from', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .lean(),
      Transaction.aggregate([
        { $match: { userId, type: 'expense' } },
        { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { total: -1 } },
      ]),
      Transaction.aggregate([
        { $match: { userId, date: { $gte: yearStart, $lte: yearEnd } } },
        { $group: { _id: { month: { $month: '$date' }, type: '$type' }, total: { $sum: '$amount' } } },
      ]),
      GroupExpense.aggregate([
        { $match: { paidBy: userId, isDeleted: { $ne: true }, date: { $gte: yearStart, $lte: yearEnd } } },
        { $group: { _id: { month: { $month: '$date' } }, total: { $sum: '$totalAmount' } } },
      ]),
      GroupPayment.aggregate([
        { $match: { from: userId, paidAt: { $gte: yearStart, $lte: yearEnd } } },
        { $group: { _id: { month: { $month: '$paidAt' } }, total: { $sum: '$amount' } } },
      ]),
    ]);

    // 1. Monthly Income (opening balance + personal income; excludes reimbursements)
    const profileOpeningBalance = round2(userDoc?.openingBalance || 0);
    const monthlyIncome = round2(profileOpeningBalance + sumBy(incomeTxns, (t) => t.amount));
    const monthlyIncomeItems = [
      ...(profileOpeningBalance > 0
        ? [{
            _id: 'profile-opening-balance',
            title: 'Opening Wallet Balance',
            category: 'Opening Balance',
            description: 'Configured wallet starting balance',
            amount: profileOpeningBalance,
            date: userDoc?.createdAt || new Date(),
            type: 'income',
            source: 'opening',
          }]
        : []),
      ...incomeTxns.map((t) => formatPersonalTxn(t, 'income')),
    ];

    // 2. Personal Expenses
    const personalExpenses = sumBy(personalExpenseTxns, (t) => t.amount);
    const personalExpenseItems = personalExpenseTxns.map((t) => formatPersonalTxn(t, 'expense'));

    // 3. Group Expenses (group bills paid + settlements paid out)
    const groupExpenses = round2(
      sumBy(groupExpensesPaidDocs, (ge) => ge.totalAmount) +
      sumBy(settlementsPaidDocs, (gp) => gp.amount)
    );
    const groupExpenseItems = [
      ...groupExpensesPaidDocs.map((ge) => ({
        _id: `group-${ge._id}`,
        expenseId: ge._id,
        title: ge.title,
        groupName: ge.groupId?.name || 'Group',
        groupId: ge.groupId?._id || ge.groupId,
        splitType: ge.splitType,
        category: 'Group Expenses',
        description: ge.groupId?.name ? `${ge.title} (${ge.groupId.name})` : ge.title,
        amount: round2(ge.totalAmount),
        date: ge.date,
        createdAt: ge.createdAt,
        type: 'expense',
        source: 'group',
      })),
      ...settlementsPaidDocs.map((gp) => {
        const recipientName = getName(gp.to);
        return {
          _id: `settlement-out-${gp._id}`,
          paymentId: gp._id,
          title: `Settled with ${recipientName}`,
          groupName: gp.groupId?.name || 'Group',
          groupId: gp.groupId?._id || gp.groupId,
          recipientName,
          category: 'Group Settlement',
          description: `Paid ${recipientName}${gp.groupId?.name ? ` (${gp.groupId.name})` : ''}`,
          amount: round2(gp.amount),
          date: gp.paidAt || gp.createdAt,
          createdAt: gp.createdAt,
          type: 'expense',
          source: 'settlement',
        };
      }),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    // 4. Group Reimbursements (payments received from group members)
    const groupReimbursements = sumBy(reimbursementsReceivedDocs, (gp) => gp.amount);
    const reimbursementHistory = reimbursementsReceivedDocs.map((gp) => ({
      _id: gp._id,
      senderId: gp.from?._id || gp.from,
      senderName: getName(gp.from, 'Group Member'),
      senderEmail: gp.from?.email || '',
      groupId: gp.groupId?._id || gp.groupId,
      groupName: gp.groupId?.name || 'Group',
      amount: round2(gp.amount),
      date: gp.paidAt || gp.createdAt,
      createdAt: gp.createdAt,
      category: 'Group Reimbursement',
      description: `${getName(gp.from)} returned money${gp.groupId?.name ? ` (${gp.groupId.name})` : ''}`,
      source: 'reimbursement',
    }));

    // Available Balance = Monthly Income - Personal Expenses - Group Expenses + Group Reimbursements
    const totalOutflow = round2(personalExpenses + groupExpenses);
    const netGroupExpense = round2(groupExpenses - groupReimbursements);
    const netSpending = round2(personalExpenses + netGroupExpense);
    const availableBalance = round2(
      monthlyIncome - personalExpenses - groupExpenses + groupReimbursements
    );

    // Category Breakdown (personal + group expenses)
    const categoryBreakdown = personalCategoryBreakdown.map(({ _id, total, count }) => ({
      _id,
      category: _id,
      total: round2(total),
      count,
    }));
    if (groupExpenses > 0) {
      categoryBreakdown.push({
        _id: 'Group Expenses',
        category: 'Group Expenses',
        total: groupExpenses,
        count: groupExpenseItems.length,
      });
    }
    categoryBreakdown.sort((a, b) => b.total - a.total);

    // Monthly Summary Chart (income excludes reimbursements)
    const monthlyMap = new Map();
    const addMonthly = (month, type, amount) => {
      if (!month || !amount) return;
      const key = `${month}-${type}`;
      const entry = monthlyMap.get(key) || { _id: { month, type }, total: 0 };
      entry.total = round2(entry.total + amount);
      monthlyMap.set(key, entry);
    };

    personalMonthly.forEach(({ _id, total }) => addMonthly(_id.month, _id.type, total));
    [...groupMonthly, ...settlementPaidMonthly].forEach(({ _id, total }) =>
      addMonthly(_id.month, 'expense', total)
    );
    const monthlySummary = Array.from(monthlyMap.values()).sort((a, b) => a._id.month - b._id.month);

    // Recent Activity Feed (latest 5 entries across all 4 segments)
    const recentTransactions = [
      ...monthlyIncomeItems.filter((i) => i.source !== 'opening'),
      ...personalExpenseItems,
      ...groupExpenseItems,
      ...reimbursementHistory.map((r) => ({
        _id: `reimb-${r._id}`,
        type: 'reimbursement',
        amount: r.amount,
        category: 'Group Reimbursement',
        description: `From ${r.senderName} • ${r.groupName}`,
        date: r.date,
        createdAt: r.createdAt,
        source: 'reimbursement',
        groupId: r.groupId,
      })),
    ]
      .sort((a, b) => (new Date(b.date) - new Date(a.date)) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)))
      .slice(0, 5);

    res.json({
      success: true,
      data: {
        monthlyIncome,
        personalExpenses,
        groupExpenses,
        groupReimbursements,
        availableBalance,
        netGroupExpense,
        netSpending,
        segments: {
          monthlyIncome: makeSegment(monthlyIncome, monthlyIncomeItems),
          personalExpenses: makeSegment(personalExpenses, personalExpenseItems),
          groupExpenses: makeSegment(groupExpenses, groupExpenseItems),
          groupReimbursements: makeSegment(groupReimbursements, reimbursementHistory),
        },
        reimbursementHistory,
        totalIncome: monthlyIncome,
        totalExpense: totalOutflow,
        balance: availableBalance,
        totals: {
          monthlyIncome,
          personalExpenses,
          groupExpenses,
          groupReimbursements,
          availableBalance,
          netGroupExpense,
          netSpending,
          income: monthlyIncome,
          expense: totalOutflow,
          balance: availableBalance,
        },
        incomeCount: monthlyIncomeItems.length,
        expenseCount: personalExpenseItems.length + groupExpenseItems.length,
        categoryBreakdown,
        monthlySummary,
        recentTransactions,
      },
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/dashboard/opening-balance
const updateOpeningBalance = async (req, res, next) => {
  try {
    const raw = req.body.openingBalance;
    const num = Number(raw);
    if (raw === undefined || raw === null || isNaN(num) || num < 0) {
      return res.status(400).json({
        success: false,
        message: 'Opening balance must be a non-negative number.',
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { openingBalance: round2(num) },
      { new: true, runValidators: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    res.json({ success: true, data: { openingBalance: user.openingBalance } });
  } catch (err) {
    next(err);
  }
};

module.exports = { getDashboardSummary, updateOpeningBalance };
