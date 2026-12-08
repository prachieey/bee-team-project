// controllers/dashboardController.js
// Dashboard summary – 4-segment personal finance ledger:
//   1. Monthly Income        (personal income + profile opening balance; NEVER includes reimbursements)
//   2. Personal Expenses     (personal expense transactions only)
//   3. Group Expenses        (actual amounts paid by logged-in user towards group bills/settlements)
//   4. Group Reimbursements  (repayments received from group members; completely separate from income)
//   Available Balance = Monthly Income - Personal Expenses - Group Expenses + Group Reimbursements

const User         = require('../models/User');
const Transaction  = require('../models/Transaction');
const GroupExpense = require('../models/GroupExpense');
const GroupPayment = require('../models/GroupPayment');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ── GET /api/dashboard/summary ───────────────────────────────────────────────
const getDashboardSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const currentYear = new Date().getFullYear();
    const yearStart = new Date(`${currentYear}-01-01T00:00:00.000Z`);
    const yearEnd   = new Date(`${currentYear}-12-31T23:59:59.999Z`);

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
      // 0. User's optional profile opening balance
      User.findById(userId).select('openingBalance createdAt').lean(),

      // 1. All personal income transactions (Monthly Income)
      Transaction.find({ userId, type: 'income' })
        .sort({ date: -1, createdAt: -1 })
        .lean(),

      // 2. All personal expense transactions (Personal Expenses)
      Transaction.find({ userId, type: 'expense' })
        .sort({ date: -1, createdAt: -1 })
        .lean(),

      // 3. All active group expenses actually paid by this user (Group Expenses)
      GroupExpense.find({ paidBy: userId, isDeleted: { $ne: true } })
        .populate('groupId', 'name')
        .sort({ date: -1, createdAt: -1 })
        .lean(),

      // 4. All group settlements paid OUT by this user (part of Group Expenses outflow)
      GroupPayment.find({ from: userId })
        .populate('groupId', 'name')
        .populate('to', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .lean(),

      // 5. All group reimbursements received BY this user (Group Reimbursements - NOT income)
      GroupPayment.find({ to: userId })
        .populate('groupId', 'name')
        .populate('from', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .lean(),

      // 6. Personal category-wise expense breakdown
      Transaction.aggregate([
        { $match: { userId, type: 'expense' } },
        {
          $group: {
            _id:   '$category',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { total: -1 } },
      ]),

      // 7. Monthly personal income & expenses (reimbursements strictly excluded from income)
      Transaction.aggregate([
        {
          $match: {
            userId,
            date: { $gte: yearStart, $lte: yearEnd },
          },
        },
        {
          $group: {
            _id:   { month: { $month: '$date' }, type: '$type' },
            total: { $sum: '$amount' },
          },
        },
      ]),

      // 8. Monthly group expenses paid by this user
      GroupExpense.aggregate([
        {
          $match: {
            paidBy: userId,
            isDeleted: { $ne: true },
            date: { $gte: yearStart, $lte: yearEnd },
          },
        },
        {
          $group: {
            _id:   { month: { $month: '$date' } },
            total: { $sum: '$totalAmount' },
          },
        },
      ]),

      // 9. Monthly settlements paid out by this user
      GroupPayment.aggregate([
        {
          $match: {
            from: userId,
            paidAt: { $gte: yearStart, $lte: yearEnd },
          },
        },
        {
          $group: {
            _id:   { month: { $month: '$paidAt' } },
            total: { $sum: '$amount' },
          },
        },
      ]),
    ]);

    // ── Segment 1: MONTHLY INCOME (NEVER includes reimbursements) ────────────
    const profileOpeningBalance = round2(userDoc?.openingBalance || 0);
    const txnIncomeTotal        = round2(incomeTxns.reduce((sum, t) => sum + (Number(t.amount) || 0), 0));
    const monthlyIncome         = round2(profileOpeningBalance + txnIncomeTotal);

    const monthlyIncomeItems = [
      ...(profileOpeningBalance > 0
        ? [
            {
              _id:         'profile-opening-balance',
              title:       'Opening Wallet Balance',
              category:    'Opening Balance',
              description: 'Configured wallet starting balance',
              amount:      profileOpeningBalance,
              date:        userDoc?.createdAt || new Date(),
              type:        'income',
              source:      'opening',
            },
          ]
        : []),
      ...incomeTxns.map((t) => ({
        _id:         t._id,
        title:       t.description || t.category,
        category:    t.category,
        description: t.description || t.category,
        amount:      round2(t.amount),
        date:        t.date,
        createdAt:   t.createdAt,
        type:        'income',
        source:      'personal',
      })),
    ];

    // ── Segment 2: PERSONAL EXPENSES (personal transactions only) ────────────
    const personalExpenses = round2(
      personalExpenseTxns.reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
    );

    const personalExpenseItems = personalExpenseTxns.map((t) => ({
      _id:         t._id,
      title:       t.description || t.category,
      category:    t.category,
      description: t.description || t.category,
      amount:      round2(t.amount),
      date:        t.date,
      createdAt:   t.createdAt,
      type:        'expense',
      source:      'personal',
    }));

    // ── Segment 3: GROUP EXPENSES (actual amounts paid by logged-in user) ────
    const directGroupPaid  = round2(groupExpensesPaidDocs.reduce((sum, ge) => sum + (Number(ge.totalAmount) || 0), 0));
    const settlementsPaid  = round2(settlementsPaidDocs.reduce((sum, gp) => sum + (Number(gp.amount) || 0), 0));
    const groupExpenses    = round2(directGroupPaid + settlementsPaid);

    const groupExpenseItems = [
      ...groupExpensesPaidDocs.map((ge) => ({
        _id:         `group-${ge._id}`,
        expenseId:   ge._id,
        title:       ge.title,
        groupName:   ge.groupId?.name || 'Group',
        groupId:     ge.groupId?._id || ge.groupId,
        splitType:   ge.splitType,
        category:    'Group Expenses',
        description: ge.groupId?.name ? `${ge.title} (${ge.groupId.name})` : ge.title,
        amount:      round2(ge.totalAmount),
        date:        ge.date,
        createdAt:   ge.createdAt,
        type:        'expense',
        source:      'group',
      })),
      ...settlementsPaidDocs.map((gp) => ({
        _id:         `settlement-out-${gp._id}`,
        paymentId:   gp._id,
        title:       `Settled with ${gp.to?.name || gp.to?.email || 'Member'}`,
        groupName:   gp.groupId?.name || 'Group',
        groupId:     gp.groupId?._id || gp.groupId,
        recipientName: gp.to?.name || gp.to?.email || 'Member',
        category:    'Group Settlement',
        description: `Paid ${gp.to?.name || gp.to?.email || 'Member'}${gp.groupId?.name ? ` (${gp.groupId.name})` : ''}`,
        amount:      round2(gp.amount),
        date:        gp.paidAt || gp.createdAt,
        createdAt:   gp.createdAt,
        type:        'expense',
        source:      'settlement',
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    // ── Segment 4: GROUP REIMBURSEMENTS (completely separate from income) ────
    const groupReimbursements = round2(
      reimbursementsReceivedDocs.reduce((sum, gp) => sum + (Number(gp.amount) || 0), 0)
    );

    const reimbursementHistory = reimbursementsReceivedDocs.map((gp) => ({
      _id:         gp._id,
      senderId:    gp.from?._id || gp.from,
      senderName:  gp.from?.name || gp.from?.email || 'Group Member',
      senderEmail: gp.from?.email || '',
      groupId:     gp.groupId?._id || gp.groupId,
      groupName:   gp.groupId?.name || 'Group',
      amount:      round2(gp.amount),
      date:        gp.paidAt || gp.createdAt,
      createdAt:   gp.createdAt,
      category:    'Group Reimbursement',
      description: `${gp.from?.name || gp.from?.email || 'Member'} returned money${gp.groupId?.name ? ` (${gp.groupId.name})` : ''}`,
      source:      'reimbursement',
    }));

    // ── Core Formula: Available Balance ──────────────────────────────────────
    // Available Balance = Monthly Income - Personal Expenses - Group Expenses + Group Reimbursements
    const totalOutflow     = round2(personalExpenses + groupExpenses);
    const netGroupExpense  = round2(groupExpenses - groupReimbursements);
    const netSpending      = round2(personalExpenses + netGroupExpense);
    const availableBalance = round2(
      monthlyIncome - personalExpenses - groupExpenses + groupReimbursements
    );

    // ── Category Breakdown (Personal + Group Expenses) ───────────────────────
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

    // ── Monthly Summary Chart (Income excludes reimbursements) ───────────────
    const monthlyMap = new Map();
    const addMonthly = (month, type, amount) => {
      if (!month || !amount) return;
      const key = `${month}-${type}`;
      const existing = monthlyMap.get(key) || { _id: { month, type }, total: 0 };
      existing.total = round2(existing.total + amount);
      monthlyMap.set(key, existing);
    };

    personalMonthly.forEach(({ _id, total }) => addMonthly(_id.month, _id.type, total));
    groupMonthly.forEach(({ _id, total }) => addMonthly(_id.month, 'expense', total));
    settlementPaidMonthly.forEach(({ _id, total }) => addMonthly(_id.month, 'expense', total));

    const monthlySummary = Array.from(monthlyMap.values()).sort(
      (a, b) => a._id.month - b._id.month
    );

    // ── Recent Activity Feed (top 5 newest across all 4 segments) ────────────
    const recentTransactions = [
      ...monthlyIncomeItems.filter((i) => i.source !== 'opening'),
      ...personalExpenseItems,
      ...groupExpenseItems,
      ...reimbursementHistory.map((r) => ({
        _id:         `reimb-${r._id}`,
        type:        'reimbursement',
        amount:      r.amount,
        category:    'Group Reimbursement',
        description: `From ${r.senderName} • ${r.groupName}`,
        date:        r.date,
        createdAt:   r.createdAt,
        source:      'reimbursement',
        groupId:     r.groupId,
      })),
    ]
      .sort((a, b) => {
        const dateDiff = new Date(b.date) - new Date(a.date);
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      })
      .slice(0, 5);

    res.json({
      success: true,
      data: {
        // 4 Distinct Financial Segments + Available Balance
        monthlyIncome,
        personalExpenses,
        groupExpenses,
        groupReimbursements,
        availableBalance,
        netGroupExpense,
        netSpending,
        // Detailed clickable segment histories
        segments: {
          monthlyIncome: {
            total: monthlyIncome,
            count: monthlyIncomeItems.length,
            items: monthlyIncomeItems,
          },
          personalExpenses: {
            total: personalExpenses,
            count: personalExpenseItems.length,
            items: personalExpenseItems,
          },
          groupExpenses: {
            total: groupExpenses,
            count: groupExpenseItems.length,
            items: groupExpenseItems,
          },
          groupReimbursements: {
            total: groupReimbursements,
            count: reimbursementHistory.length,
            items: reimbursementHistory,
          },
        },
        reimbursementHistory,
        // Backwards-compatible fields for existing tests & charts
        totalIncome:  monthlyIncome,
        totalExpense: totalOutflow,
        balance:      availableBalance,
        totals: {
          monthlyIncome,
          personalExpenses,
          groupExpenses,
          groupReimbursements,
          availableBalance,
          netGroupExpense,
          netSpending,
          income:  monthlyIncome,
          expense: totalOutflow,
          balance: availableBalance,
        },
        incomeCount:  monthlyIncomeItems.length,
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

// ── PUT /api/dashboard/opening-balance ───────────────────────────────────────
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

    res.json({
      success: true,
      data: { openingBalance: user.openingBalance },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getDashboardSummary, updateOpeningBalance };
