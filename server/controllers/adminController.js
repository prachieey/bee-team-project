// controllers/adminController.js
// Admin dashboard APIs: platform-wide stats, user/group/expense/settlement management, and activity logs
// All routes using these handlers are protected by `protect` + `requireAdmin`.

const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const GroupExpense = require('../models/GroupExpense');
const GroupPayment = require('../models/GroupPayment');
const Transaction = require('../models/Transaction');
const AdminAuditLog = require('../models/AdminAuditLog');
const AdminSecurityState = require('../models/AdminSecurityState');
const { calculateNetBalances, computeSettlement } = require('../utils/settlementEngine');

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Escape user input before building Mongo $regex queries
const escapeRegex = (str = '') => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);
const ADMIN_SECURITY_STATE_ID = 'admin-security-state';

const createAdminError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const withAdminTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

// Every last-admin-sensitive transaction writes this provisioned singleton
// document. Provision it before enabling admin operations; runtime requests
// fail safely instead of attempting an upsert inside the transaction.
const acquireAdminCoordination = async (session) => {
  const state = await AdminSecurityState.findById(ADMIN_SECURITY_STATE_ID)
    .select('_id sequence')
    .session(session)
    .lean();

  if (!state || state._id !== ADMIN_SECURITY_STATE_ID) {
    throw createAdminError(
      'Admin security coordination is not provisioned. Run the provisioning script before enabling admin operations.',
      503
    );
  }

  const updateResult = await AdminSecurityState.updateOne(
    { _id: ADMIN_SECURITY_STATE_ID },
    { $inc: { sequence: 1 }, $set: { lastAcquiredAt: new Date() } },
    { session }
  );

  if (updateResult.matchedCount !== 1) {
    throw createAdminError(
      'Admin security coordination became unavailable. Admin operation aborted.',
      503
    );
  }
};

const ensureLastActiveAdminIsProtected = async (target, nextIsActive, session) => {
  const isActiveAdmin = target.role === 'admin' && target.isActive !== false;
  if (!isActiveAdmin || nextIsActive) return;

  const activeAdminCount = await User.countDocuments({
    role: 'admin',
    isActive: { $ne: false },
  }).session(session);

  if (activeAdminCount <= 1) {
    throw createAdminError(
      'The last active administrator cannot be deactivated or demoted.',
      400
    );
  }
};

/**
 * Helper: compute pending settlements across groups using existing settlementEngine.js
 * Loads groups, expenses, and payments in 3 batched queries (zero N+1 queries).
 */
/**
 * Helper: compute pending settlements across groups.
 * Loads groups, expenses, and payments in 3 batched queries.
 */
async function computeAllGroupSettlements(filterGroupId = null) {
  const groupFilter = filterGroupId ? { _id: filterGroupId } : {};
  const expenseFilter = filterGroupId ? { groupId: filterGroupId } : {};
  const paymentFilter = filterGroupId ? { groupId: filterGroupId } : {};

  const [groups, expenses, payments] = await Promise.all([
    Group.find(groupFilter)
      .populate('createdBy', 'name email')
      .populate('members', 'name email role isActive')
      .lean(),

    GroupExpense.find(expenseFilter)
      .sort({ date: -1, createdAt: -1 })
      .lean(),

    GroupPayment.find(paymentFilter)
      .populate('from', 'name email')
      .populate('to', 'name email')
      .populate('groupId', 'name')
      .sort({ paidAt: -1, createdAt: -1 })
      .lean(),
  ]);

  // Index expenses by group ID
  const expensesByGroup = new Map();

  expenses.forEach((exp) => {
    const rawGid = exp.groupId?._id || exp.groupId;

    if (!rawGid) return;

    const gid = rawGid.toString();

    if (!expensesByGroup.has(gid)) {
      expensesByGroup.set(gid, []);
    }

    expensesByGroup.get(gid).push(exp);
  });

  // Index payments by group ID
  const paymentsByGroup = new Map();

  payments.forEach((payment) => {
    const rawGid = payment.groupId?._id || payment.groupId;

    if (!rawGid) return;

    const gid = rawGid.toString();

    if (!paymentsByGroup.has(gid)) {
      paymentsByGroup.set(gid, []);
    }

    paymentsByGroup.get(gid).push(payment);
  });

  const pendingSettlements = [];
  const groupStatsMap = new Map();

  // Calculate pending settlements for existing groups
  for (const group of groups) {
    const gid = group._id.toString();

    const groupExpenses = expensesByGroup.get(gid) || [];
    const groupPayments = paymentsByGroup.get(gid) || [];

    const memberMap = new Map();
    const memberIds = [];

    (group.members || []).forEach((member) => {
      if (!member) return;

      const memberId = (member._id || member).toString();

      memberIds.push(memberId);

      memberMap.set(memberId, {
        _id: memberId,
        name: member.name || 'Unknown User',
        email: member.email || '',
      });
    });

    // Calculate balances using the existing settlement engine
    const balances = calculateNetBalances(groupExpenses, memberIds);

    // Apply completed payments to balances
    groupPayments.forEach((payment) => {
      const rawFrom = payment.from?._id || payment.from;
      const rawTo = payment.to?._id || payment.to;

      if (!rawFrom || !rawTo) return;

      const fromId = rawFrom.toString();
      const toId = rawTo.toString();

      const amount = Number(payment.amount) || 0;

      balances[fromId] = (balances[fromId] || 0) + amount;
      balances[toId] = (balances[toId] || 0) - amount;

      if (
        !memberMap.has(fromId) &&
        payment.from &&
        typeof payment.from === 'object'
      ) {
        memberMap.set(fromId, {
          _id: fromId,
          name: payment.from.name || 'Unknown User',
          email: payment.from.email || '',
        });
      }

      if (
        !memberMap.has(toId) &&
        payment.to &&
        typeof payment.to === 'object'
      ) {
        memberMap.set(toId, {
          _id: toId,
          name: payment.to.name || 'Unknown User',
          email: payment.to.email || '',
        });
      }
    });

    const pendingTxns = computeSettlement(balances);

    const totalExpenseAmount = groupExpenses.reduce(
      (sum, expense) => sum + (Number(expense.totalAmount) || 0),
      0
    );

    const totalPaidAmount = groupPayments.reduce(
      (sum, payment) => sum + (Number(payment.amount) || 0),
      0
    );

    const pendingAmount = pendingTxns.reduce(
      (sum, txn) => sum + (Number(txn.amount) || 0),
      0
    );

    const latestDate =
      groupExpenses[0]?.date ||
      group.updatedAt ||
      group.createdAt;

    // Store group statistics
    groupStatsMap.set(gid, {
      expenseCount: groupExpenses.length,

      totalExpenseAmount:
        Math.round(totalExpenseAmount * 100) / 100,

      paymentsCount: groupPayments.length,

      totalPaidAmount:
        Math.round(totalPaidAmount * 100) / 100,

      pendingSettlementsCount: pendingTxns.length,

      pendingAmount:
        Math.round(pendingAmount * 100) / 100,

      balances,
      pendingTxns,
    });

    // Format pending settlement records
    pendingTxns.forEach((txn, index) => {
      const fromUser = memberMap.get(txn.from) || {
        _id: txn.from,
        name: txn.from,
        email: '',
      };

      const toUser = memberMap.get(txn.to) || {
        _id: txn.to,
        name: txn.to,
        email: '',
      };

      pendingSettlements.push({
        _id: `pending_${gid}_${txn.from}_${txn.to}_${index}`,
        status: 'pending',

        group: {
          _id: group._id,
          name: group.name,
        },

        from: fromUser,
        to: toUser,

        amount: txn.amount,
        date: latestDate,
      });
    });
  }

  // IMPORTANT:
  // Exclude completed payments if their group, sender,
  // or receiver no longer exists in MongoDB.
  const completedSettlements = payments
    .filter((payment) => {
      return (
        payment.groupId &&
        payment.groupId._id &&
        payment.from &&
        payment.from._id &&
        payment.to &&
        payment.to._id
      );
    })
    .map((payment) => ({
      _id: payment._id.toString(),

      status: 'completed',

      group: {
        _id: payment.groupId._id,
        name: payment.groupId.name,
      },

      from: {
        _id: payment.from._id,
        name: payment.from.name,
        email: payment.from.email,
      },

      to: {
        _id: payment.to._id,
        name: payment.to.name,
        email: payment.to.email,
      },

      amount:
        Math.round((Number(payment.amount) || 0) * 100) / 100,

      date: payment.paidAt || payment.createdAt,
    }));

  return {
    groups,
    pendingSettlements,
    completedSettlements,
    groupStatsMap,
  };
}

/**
 * Helper: build a continuous 6-month (or N-month) timeline merging aggregation buckets
 */
function buildMonthlyTimeline(monthsBack, bucketsMap) {
  const now = new Date();
  const series = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const label = `${MONTH_SHORT[month - 1]} ${String(year).slice(-2)}`;
    const entry = bucketsMap.get(key) || {};
    series.push({
      key,
      year,
      month,
      label,
      ...entry,
    });
  }
  return series;
}

// ── GET /api/admin/dashboard/stats ───────────────────────────────────────────
const getDashboardStats = async (req, res, next) => {
  try {
    const monthsBack = Math.min(12, Math.max(3, parseInt(req.query.months, 10) || 6));
    const startWindow = new Date();
    startWindow.setMonth(startWindow.getMonth() - (monthsBack - 1));
    startWindow.setDate(1);
    startWindow.setHours(0, 0, 0, 0);

    const validUserIds = await User.distinct('_id');

    const [
      userSummaryAgg,
      totalGroups,
      groupExpenseSummaryAgg,
      personalTxnAgg,
      userGrowthAgg,
      groupTrendsAgg,
      groupExpenseTrendsAgg,
      personalExpenseTrendsAgg,
      splitTypeAgg,
      personalCategoryAgg,
      topGroupsAgg,
      settlementSummary,
    ] = await Promise.all([
      User.aggregate([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            activeUsers: {
              $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] },
            },
            inactiveUsers: {
              $sum: { $cond: [{ $eq: ['$isActive', false] }, 1, 0] },
            },
            adminCount: {
              $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] },
            },
          },
        },
      ]),
      Group.countDocuments(),
      GroupExpense.aggregate([
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalAmount' },
            groupsWithExpenses: { $addToSet: '$groupId' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            userId: { $in: validUserIds },
          },
        },
        {
          $group: {
            _id: '$type',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' },
          },
        },
      ]),
      User.aggregate([
        { $match: { createdAt: { $gte: startWindow } } },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      Group.aggregate([
        { $match: { createdAt: { $gte: startWindow } } },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      GroupExpense.aggregate([
        { $match: { date: { $gte: startWindow } } },
        {
          $group: {
            _id: { year: { $year: '$date' }, month: { $month: '$date' } },
            count: { $sum: 1 },
            amount: { $sum: '$totalAmount' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            userId: { $in: validUserIds },
            type: 'expense',
            date: { $gte: startWindow },
          },
        },
        {
          $group: {
            _id: { year: { $year: '$date' }, month: { $month: '$date' } },
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]),
      GroupExpense.aggregate([
        {
          $group: {
            _id: '$splitType',
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalAmount' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            userId: { $in: validUserIds },
            type: 'expense',
          },
        },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' },
          },
        },
        { $sort: { totalAmount: -1 } },
      ]),
      GroupExpense.aggregate([
        {
          $group: {
            _id: '$groupId',
            expenseCount: { $sum: 1 },
            totalAmount: { $sum: '$totalAmount' },
          },
        },
        { $sort: { totalAmount: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: 'groups',
            localField: '_id',
            foreignField: '_id',
            as: 'group',
          },
        },
        { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } },
      ]),
      computeAllGroupSettlements(),
    ]);

    const userStats = userSummaryAgg[0] || {
      totalUsers: 0,
      activeUsers: 0,
      inactiveUsers: 0,
      adminCount: 0,
    };

    const groupExpenseStats = groupExpenseSummaryAgg[0] || {
      count: 0,
      totalAmount: 0,
      groupsWithExpenses: [],
    };

    let personalExpenseCount = 0;
    let personalExpenseAmount = 0;
    let personalIncomeCount = 0;
    let personalIncomeAmount = 0;
    personalTxnAgg.forEach((row) => {
      if (row._id === 'expense') {
        personalExpenseCount = row.count;
        personalExpenseAmount = row.totalAmount;
      } else if (row._id === 'income') {
        personalIncomeCount = row.count;
        personalIncomeAmount = row.totalAmount;
      }
    });

    const completedSettlementsCount = settlementSummary.completedSettlements.length;
    const pendingSettlementsCount = settlementSummary.pendingSettlements.length;
    const completedSettlementsAmount = settlementSummary.completedSettlements.reduce(
      (sum, s) => sum + s.amount,
      0
    );
    const pendingSettlementsAmount = settlementSummary.pendingSettlements.reduce(
      (sum, s) => sum + s.amount,
      0
    );

    // Format monthly timelines
    const userBucketMap = new Map();
    userGrowthAgg.forEach((r) => {
      const k = `${r._id.year}-${String(r._id.month).padStart(2, '0')}`;
      userBucketMap.set(k, { users: r.count });
    });

    const groupBucketMap = new Map();
    groupTrendsAgg.forEach((r) => {
      const k = `${r._id.year}-${String(r._id.month).padStart(2, '0')}`;
      groupBucketMap.set(k, { groups: r.count });
    });

    const expenseBucketMap = new Map();
    groupExpenseTrendsAgg.forEach((r) => {
      const k = `${r._id.year}-${String(r._id.month).padStart(2, '0')}`;
      expenseBucketMap.set(k, {
        groupCount: r.count,
        groupAmount: Math.round(r.amount * 100) / 100,
        personalCount: 0,
        personalAmount: 0,
      });
    });
    personalExpenseTrendsAgg.forEach((r) => {
      const k = `${r._id.year}-${String(r._id.month).padStart(2, '0')}`;
      const existing = expenseBucketMap.get(k) || {
        groupCount: 0,
        groupAmount: 0,
        personalCount: 0,
        personalAmount: 0,
      };
      existing.personalCount = r.count;
      existing.personalAmount = Math.round(r.amount * 100) / 100;
      expenseBucketMap.set(k, existing);
    });

    const userGrowth = buildMonthlyTimeline(monthsBack, userBucketMap).map((d) => ({
      ...d,
      users: d.users || 0,
    }));

    const groupCreationTrends = buildMonthlyTimeline(monthsBack, groupBucketMap).map((d) => ({
      ...d,
      groups: d.groups || 0,
    }));

    const expenseActivity = buildMonthlyTimeline(monthsBack, expenseBucketMap).map((d) => ({
      ...d,
      groupCount: d.groupCount || 0,
      groupAmount: d.groupAmount || 0,
      personalCount: d.personalCount || 0,
      personalAmount: d.personalAmount || 0,
      totalAmount: Math.round(((d.groupAmount || 0) + (d.personalAmount || 0)) * 100) / 100,
    }));

    const topGroups = topGroupsAgg.map((item) => ({
      _id: item._id,
      name: item.group?.name || 'Unknown Group',
      membersCount: item.group?.members?.length || 0,
      expenseCount: item.expenseCount,
      totalAmount: Math.round(item.totalAmount * 100) / 100,
    }));

    res.json({
      success: true,
      data: {
        kpis: {
          totalUsers: userStats.totalUsers,
          activeUsers: userStats.activeUsers,
          inactiveUsers: userStats.inactiveUsers,
          adminCount: userStats.adminCount,
          totalGroups,
          activeGroups: groupExpenseStats.groupsWithExpenses.length,
          totalExpensesRecorded: groupExpenseStats.count,
          totalExpenseAmount: Math.round(groupExpenseStats.totalAmount * 100) / 100,
          personalExpenseCount,
          personalExpenseAmount: Math.round(personalExpenseAmount * 100) / 100,
          personalIncomeCount,
          personalIncomeAmount: Math.round(personalIncomeAmount * 100) / 100,
          totalSettlements: completedSettlementsCount + pendingSettlementsCount,
          completedSettlements: completedSettlementsCount,
          pendingSettlements: pendingSettlementsCount,
          completedSettlementsAmount: Math.round(completedSettlementsAmount * 100) / 100,
          pendingSettlementsAmount: Math.round(pendingSettlementsAmount * 100) / 100,
        },
        charts: {
          userGrowth,
          groupCreationTrends,
          expenseActivity,
          settlementDistribution: {
            completedCount: completedSettlementsCount,
            pendingCount: pendingSettlementsCount,
            completedAmount: Math.round(completedSettlementsAmount * 100) / 100,
            pendingAmount: Math.round(pendingSettlementsAmount * 100) / 100,
          },
          splitTypeDistribution: splitTypeAgg.map((s) => ({
            splitType: s._id || 'equal',
            count: s.count,
            totalAmount: Math.round(s.totalAmount * 100) / 100,
          })),
          personalCategoryBreakdown: personalCategoryAgg.map((c) => ({
            category: c._id || 'Other',
            count: c.count,
            totalAmount: Math.round(c.totalAmount * 100) / 100,
          })),
          topGroups,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/users ─────────────────────────────────────────────────────
const getUsers = async (req, res, next) => {
  try {
    const { search = '', role = 'all', status = 'all', sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const { page, limit, skip } = parsePagination(req.query);

    const filter = {};
    if (search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }
    if (role === 'admin') {
      filter.role = 'admin';
    } else if (role === 'user') {
      filter.$and = [...(filter.$and || []), { $or: [{ role: 'user' }, { role: { $exists: false } }] }];
    }
    if (status === 'active') {
      filter.$and = [...(filter.$and || []), { isActive: { $ne: false } }];
    } else if (status === 'inactive') {
      filter.isActive = false;
    }

    const validSortFields = ['createdAt', 'name', 'email'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'createdAt';
    const sort = { [sortField]: sortOrder === 'asc' ? 1 : -1 };

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select('-passwordHash')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const userIds = users.map((u) => u._id);

    // Batch-enrich with group memberships, expenses paid, and personal transactions
    const [groupCountsAgg, paidExpensesAgg, txnCountsAgg] = await Promise.all([
      Group.aggregate([
        { $match: { members: { $in: userIds } } },
        { $unwind: '$members' },
        { $match: { members: { $in: userIds } } },
        { $group: { _id: '$members', count: { $sum: 1 } } },
      ]),
      GroupExpense.aggregate([
        { $match: { paidBy: { $in: userIds } } },
        {
          $group: {
            _id: '$paidBy',
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalAmount' },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: { userId: { $in: userIds } } },
        { $group: { _id: '$userId', count: { $sum: 1 } } },
      ]),
    ]);

    const groupCountMap = new Map(groupCountsAgg.map((r) => [r._id.toString(), r.count]));
    const paidMap = new Map(paidExpensesAgg.map((r) => [r._id.toString(), r]));
    const txnMap = new Map(txnCountsAgg.map((r) => [r._id.toString(), r.count]));

    const enrichedUsers = users.map((u) => {
      const uid = u._id.toString();
      const paid = paidMap.get(uid);
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        role: u.role || 'user',
        isActive: u.isActive !== false,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        groupsCount: groupCountMap.get(uid) || 0,
        expensesPaidCount: paid?.count || 0,
        expensesPaidTotal: Math.round((paid?.totalAmount || 0) * 100) / 100,
        transactionsCount: txnMap.get(uid) || 0,
      };
    });

    res.json({
      success: true,
      data: enrichedUsers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/users/:id ─────────────────────────────────────────────────
const getUserById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const user = await User.findById(id).select('-passwordHash').lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [groups, recentGroupExpenses, recentPayments, personalSummaryAgg] = await Promise.all([
      Group.find({ members: id })
        .select('name createdBy members createdAt')
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 })
        .lean(),
      GroupExpense.find({ $or: [{ paidBy: id }, { 'participants.userId': id }] })
        .populate('groupId', 'name')
        .populate('paidBy', 'name email')
        .sort({ date: -1, createdAt: -1 })
        .limit(10)
        .lean(),
      GroupPayment.find({ $or: [{ from: id }, { to: id }] })
        .populate('groupId', 'name')
        .populate('from', 'name email')
        .populate('to', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .limit(10)
        .lean(),
      Transaction.aggregate([
        { $match: { userId: new mongoose.Types.ObjectId(id) } },
        {
          $group: {
            _id: '$type',
            count: { $sum: 1 },
            total: { $sum: '$amount' },
          },
        },
      ]),
    ]);

    let personalIncome = 0;
    let personalExpense = 0;
    let personalTxnCount = 0;
    personalSummaryAgg.forEach((row) => {
      personalTxnCount += row.count;
      if (row._id === 'income') personalIncome = row.total;
      if (row._id === 'expense') personalExpense = row.total;
    });

    res.json({
      success: true,
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role || 'user',
          isActive: user.isActive !== false,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
        stats: {
          groupsCount: groups.length,
          personalTxnCount,
          personalIncome: Math.round(personalIncome * 100) / 100,
          personalExpense: Math.round(personalExpense * 100) / 100,
        },
        groups: groups.map((g) => ({
          _id: g._id,
          name: g.name,
          membersCount: g.members?.length || 0,
          isCreator: (g.createdBy?._id || g.createdBy)?.toString() === id,
          createdAt: g.createdAt,
        })),
        recentGroupExpenses,
        recentPayments,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── PATCH /api/admin/users/:id/status ────────────────────────────────────────
const updateUserStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    if (typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive boolean value is required.' });
    }

    if (id === req.user._id.toString() && req.body.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot deactivate their own active account.',
      });
    }

    const updated = await withAdminTransaction(async (session) => {
      if (req.body.isActive === false) {
        await acquireAdminCoordination(session);
      }

      const target = await User.findById(id).session(session);
      if (!target) throw createAdminError('User not found.', 404);

      if (target.isActive === req.body.isActive) return target;

      await ensureLastActiveAdminIsProtected(target, req.body.isActive, session);

      const changed = await User.findOneAndUpdate(
        { _id: id, isActive: target.isActive },
        { $set: { isActive: req.body.isActive } },
        { new: true, runValidators: true, session }
      );

      if (!changed) {
        throw createAdminError('The account changed before this action completed.', 409);
      }

      await AdminAuditLog.create([{
        actorAdminId: req.user._id,
        targetUserId: changed._id,
        targetType: 'user',
        action: changed.isActive ? 'account_reactivated' : 'account_deactivated',
        previousState: { role: target.role || 'user', isActive: target.isActive !== false },
        newState: { role: changed.role || 'user', isActive: changed.isActive !== false },
      }], { session });

      return changed;
    });

    res.json({
      success: true,
      message: `Account ${updated.isActive ? 'activated' : 'deactivated'} successfully.`,
      data: {
        _id: updated._id,
        name: updated.name,
        email: updated.email,
        role: updated.role || 'user',
        isActive: updated.isActive !== false,
        createdAt: updated.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── PATCH /api/admin/users/:id/role ──────────────────────────────────────────
const updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const { role } = req.body;
    if (!['user', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Role must be "user" or "admin".' });
    }

    if (id === req.user._id.toString() && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot revoke their own admin role.',
      });
    }

    const updated = await withAdminTransaction(async (session) => {
      if (role !== 'admin') {
        await acquireAdminCoordination(session);
      }

      const target = await User.findById(id).session(session);
      if (!target) throw createAdminError('User not found.', 404);

      if (target.role === role) return target;

      if (target.role === 'admin' && role !== 'admin') {
        await ensureLastActiveAdminIsProtected(target, false, session);
      }

      const changed = await User.findOneAndUpdate(
        { _id: id, role: target.role },
        { $set: { role } },
        { new: true, runValidators: true, session }
      );

      if (!changed) {
        throw createAdminError('The account changed before this action completed.', 409);
      }

      await AdminAuditLog.create([{
        actorAdminId: req.user._id,
        targetUserId: changed._id,
        targetType: 'user',
        action: 'user_role_changed',
        previousState: { role: target.role || 'user', isActive: target.isActive !== false },
        newState: { role: changed.role || 'user', isActive: changed.isActive !== false },
      }], { session });

      return changed;
    });

    res.json({
      success: true,
      message: `User role updated to ${updated.role}.`,
      data: {
        _id: updated._id,
        name: updated.name,
        email: updated.email,
        role: updated.role || 'user',
        isActive: updated.isActive !== false,
        createdAt: updated.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/groups ────────────────────────────────────────────────────
// PATCH /api/admin/users/:id/flag
const flagUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const reason = req.body?.reason;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }
    if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
      return res.status(400).json({
        success: false,
        message: 'A flag reason between 3 and 500 characters is required.',
      });
    }

    const flagged = await withAdminTransaction(async (session) => {
      const target = await User.findById(id).session(session);
      if (!target) throw createAdminError('User not found.', 404);
      if (target.isFlagged) throw createAdminError('User already has an active flag.', 409);

      const flaggedAt = new Date();
      const previousModerationState = {
        isFlagged: target.isFlagged === true,
        flagReason: target.flagReason || null,
        flaggedAt: target.flaggedAt || null,
        flaggedBy: target.flaggedBy || null,
        flagResolvedAt: target.flagResolvedAt || null,
        flagResolvedBy: target.flagResolvedBy || null,
      };
      const newModerationState = {
        isFlagged: true,
        flagReason: reason.trim(),
        flaggedAt,
        flaggedBy: req.user._id,
        flagResolvedAt: null,
        flagResolvedBy: null,
      };

      const changed = await User.findOneAndUpdate(
        { _id: id, isFlagged: { $ne: true } },
        {
          $set: {
            isFlagged: true,
            flagReason: reason.trim(),
            flaggedAt,
            flaggedBy: req.user._id,
          },
          $unset: { flagResolvedAt: 1, flagResolvedBy: 1 },
        },
        { new: true, runValidators: true, session }
      );

      if (!changed) {
        throw createAdminError('The user flag changed before this action completed.', 409);
      }

      await AdminAuditLog.create([{
        actorAdminId: req.user._id,
        targetUserId: changed._id,
        targetType: 'user',
        action: 'user_flagged',
        previousState: previousModerationState,
        newState: newModerationState,
        reason: reason.trim(),
      }], { session });

      return changed;
    });

    return res.status(201).json({
      success: true,
      message: 'User flagged for administrator review.',
      data: {
        _id: flagged._id,
        name: flagged.name,
        email: flagged.email,
        isFlagged: flagged.isFlagged,
        flagReason: flagged.flagReason,
        flaggedAt: flagged.flaggedAt,
        flaggedBy: req.user._id,
        isActive: flagged.isActive !== false,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users/flagged
const getFlaggedUsers = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { isFlagged: true };

    if (typeof search === 'string' && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select('name email role isActive isFlagged flagReason flaggedAt flaggedBy createdAt')
        .populate('flaggedBy', 'name email role')
        .sort({ flaggedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: users.map((user) => ({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        isActive: user.isActive !== false,
        isFlagged: user.isFlagged === true,
        flagReason: user.flagReason,
        flaggedAt: user.flaggedAt,
        flaggedBy: user.flaggedBy,
        createdAt: user.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/admin/users/:id/flag/resolve
const resolveUserFlag = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const resolved = await withAdminTransaction(async (session) => {
      const target = await User.findById(id).session(session);
      if (!target) throw createAdminError('User not found.', 404);
      if (!target.isFlagged) throw createAdminError('User does not have an active flag.', 409);

      const resolvedAt = new Date();
      const previousModerationState = {
        isFlagged: true,
        flagReason: target.flagReason || null,
        flaggedAt: target.flaggedAt || null,
        flaggedBy: target.flaggedBy || null,
        flagResolvedAt: target.flagResolvedAt || null,
        flagResolvedBy: target.flagResolvedBy || null,
      };
      const newModerationState = {
        isFlagged: false,
        flagReason: target.flagReason || null,
        flaggedAt: target.flaggedAt || null,
        flaggedBy: target.flaggedBy || null,
        flagResolvedAt: resolvedAt,
        flagResolvedBy: req.user._id,
      };
      const changed = await User.findOneAndUpdate(
        { _id: id, isFlagged: true },
        {
          $set: {
            isFlagged: false,
            flagResolvedAt: resolvedAt,
            flagResolvedBy: req.user._id,
          },
        },
        { new: true, runValidators: true, session }
      );

      if (!changed) {
        throw createAdminError('The user flag changed before this action completed.', 409);
      }

      await AdminAuditLog.create([{
        actorAdminId: req.user._id,
        targetUserId: changed._id,
        targetType: 'user',
        action: 'flag_resolved',
        previousState: previousModerationState,
        newState: newModerationState,
      }], { session });

      return changed;
    });

    return res.json({
      success: true,
      message: 'User flag resolved.',
      data: {
        _id: resolved._id,
        name: resolved.name,
        email: resolved.email,
        isFlagged: false,
        flagReason: resolved.flagReason,
        flaggedAt: resolved.flaggedAt,
        flaggedBy: resolved.flaggedBy,
        flagResolvedAt: resolved.flagResolvedAt,
        flagResolvedBy: req.user._id,
        isActive: resolved.isActive !== false,
      },
    });
  } catch (err) {
    next(err);
  }
};

const getGroups = async (req, res, next) => {
  try {
    const { search = '', status = 'all', sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const { page, limit, skip } = parsePagination(req.query);

    const { groups, groupStatsMap } = await computeAllGroupSettlements();

    let formatted = groups.map((g) => {
      const gid = g._id.toString();
      const stats = groupStatsMap.get(gid) || {
        expenseCount: 0,
        totalExpenseAmount: 0,
        paymentsCount: 0,
        totalPaidAmount: 0,
        pendingSettlementsCount: 0,
        pendingAmount: 0,
      };
      return {
        _id: g._id,
        name: g.name,
        createdBy: g.createdBy
          ? { _id: g.createdBy._id, name: g.createdBy.name, email: g.createdBy.email }
          : null,
        membersCount: g.members?.length || 0,
        members: (g.members || []).map((m) => ({
          _id: m._id,
          name: m.name,
          email: m.email,
        })),
        createdAt: g.createdAt,
        expenseCount: stats.expenseCount,
        totalExpenseAmount: stats.totalExpenseAmount,
        paymentsCount: stats.paymentsCount,
        totalPaidAmount: stats.totalPaidAmount,
        pendingSettlementsCount: stats.pendingSettlementsCount,
        pendingAmount: stats.pendingAmount,
        settlementStatus:
          stats.expenseCount === 0
            ? 'empty'
            : stats.pendingSettlementsCount > 0
              ? 'unsettled'
              : 'settled',
      };
    });

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      formatted = formatted.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.createdBy?.name?.toLowerCase().includes(q) ||
          g.createdBy?.email?.toLowerCase().includes(q)
      );
    }

    if (status && status !== 'all') {
      formatted = formatted.filter((g) => g.settlementStatus === status);
    }

    const dir = sortOrder === 'asc' ? 1 : -1;
    formatted.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
      if (sortBy === 'membersCount') return (a.membersCount - b.membersCount) * dir;
      if (sortBy === 'totalAmount') return (a.totalExpenseAmount - b.totalExpenseAmount) * dir;
      return (new Date(a.createdAt) - new Date(b.createdAt)) * dir;
    });

    const total = formatted.length;
    const paged = formatted.slice(skip, skip + limit);

    res.json({
      success: true,
      data: paged,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/groups/:id ────────────────────────────────────────────────
const getGroupById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid group ID.' });
    }

    const group = await Group.findById(id)
      .populate('createdBy', 'name email role isActive')
      .populate('members', 'name email role isActive')
      .lean();

    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found.' });
    }

    const [expenses, payments] = await Promise.all([
      GroupExpense.find({ groupId: id })
        .populate('paidBy', 'name email')
        .populate('participants.userId', 'name email')
        .populate('createdBy', 'name email')
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      GroupPayment.find({ groupId: id })
        .populate('from', 'name email')
        .populate('to', 'name email')
        .sort({ paidAt: -1, createdAt: -1 })
        .lean(),
    ]);

    const memberIds = (group.members || []).filter(Boolean).map((m) => (m._id || m).toString());
    const userMap = {};
    (group.members || []).filter(Boolean).forEach((m) => {
      userMap[m._id.toString()] = m.name || m.email;
    });

    // Respect existing settlementEngine.js logic
    const balances = calculateNetBalances(expenses, memberIds);
    payments.forEach((p) => {
      const rawFrom = p.from?._id || p.from;
      const rawTo = p.to?._id || p.to;
      if (!rawFrom || !rawTo) return;
      const fromId = rawFrom.toString();
      const toId = rawTo.toString();
      const amt = Number(p.amount) || 0;
      balances[fromId] = (balances[fromId] || 0) + amt;
      balances[toId] = (balances[toId] || 0) - amt;
    });

    const pendingTransactions = computeSettlement(balances).map((t) => ({
      from: t.from,
      fromName: userMap[t.from] || t.from,
      to: t.to,
      toName: userMap[t.to] || t.to,
      amount: t.amount,
    }));

    const formattedBalances = Object.entries(balances).map(([uid, amount]) => ({
      userId: uid,
      name: userMap[uid] || uid,
      amount: Math.round(amount * 100) / 100,
      status: amount > 0.005 ? 'creditor' : amount < -0.005 ? 'debtor' : 'settled',
    }));

    const totalExpenseAmount = expenses.reduce((sum, e) => sum + (Number(e.totalAmount) || 0), 0);
    const totalSettledAmount = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const pendingAmount = pendingTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    res.json({
      success: true,
      data: {
        group,
        financialSummary: {
          expenseCount: expenses.length,
          totalExpenseAmount: Math.round(totalExpenseAmount * 100) / 100,
          paymentsCount: payments.length,
          totalSettledAmount: Math.round(totalSettledAmount * 100) / 100,
          pendingCount: pendingTransactions.length,
          pendingAmount: Math.round(pendingAmount * 100) / 100,
        },
        expenses,
        payments,
        settlement: {
          balances: formattedBalances,
          pendingTransactions,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/admin/groups/:id ─────────────────────────────────────────────
const deleteGroupAdmin = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid group ID.' });
    }

    const group = await withAdminTransaction(async (session) => {
      const target = await Group.findById(id).session(session);
      if (!target) throw createAdminError('Group not found.', 404);

      const previousState = {
        _id: target._id,
        name: target.name,
        createdBy: target.createdBy,
        memberCount: Array.isArray(target.members) ? target.members.length : 0,
        createdAt: target.createdAt,
      };

      await GroupExpense.deleteMany({ groupId: target._id }).session(session);
      await GroupPayment.deleteMany({ groupId: target._id }).session(session);

      const deletion = await Group.deleteOne({ _id: target._id }, { session });
      if (deletion.deletedCount !== 1) {
        throw createAdminError('The group changed before deletion completed.', 409);
      }

      await AdminAuditLog.create([{
        actorAdminId: req.user._id,
        targetGroupId: target._id,
        targetType: 'group',
        action: 'group_deleted',
        previousState,
        newState: { deleted: true },
      }], { session });

      return target;
    });

    res.json({
      success: true,
      message: `Group "${group.name}" and its associated expenses and payment records were deleted.`,
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/expenses ──────────────────────────────────────────────────
const getExpenses = async (req, res, next) => {
  try {
    const {
      search = '',
      groupId = '',
      splitType = 'all',
      startDate = '',
      endDate = '',
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;
    const { page, limit, skip } = parsePagination(req.query);

    const filter = {};

    if (groupId && groupId !== 'all') {
      if (!isValidObjectId(groupId)) {
        return res.status(400).json({ success: false, message: 'Invalid groupId filter.' });
      }
      filter.groupId = new mongoose.Types.ObjectId(groupId);
    }

    if (splitType && ['equal', 'custom'].includes(splitType)) {
      filter.splitType = splitType;
    }

    if (startDate || endDate) {
      filter.date = {};
      if (startDate) {
        const sd = new Date(startDate);
        if (!isNaN(sd.getTime())) filter.date.$gte = sd;
      }
      if (endDate) {
        const ed = new Date(endDate);
        if (!isNaN(ed.getTime())) {
          ed.setHours(23, 59, 59, 999);
          filter.date.$lte = ed;
        }
      }
      if (Object.keys(filter.date).length === 0) delete filter.date;
    }

    if (search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      const [matchingUsers, matchingGroups] = await Promise.all([
        User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').lean(),
        Group.find({ name: regex }).select('_id').lean(),
      ]);
      filter.$or = [
        { title: regex },
        { paidBy: { $in: matchingUsers.map((u) => u._id) } },
        { groupId: { $in: matchingGroups.map((g) => g._id) } },
      ];
    }

    const validSortFields = ['date', 'totalAmount', 'createdAt'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'date';
    const sort = { [sortField]: sortOrder === 'asc' ? 1 : -1, createdAt: -1 };

    const [total, expenses, summaryAgg, splitBreakdownAgg, groupsList] = await Promise.all([
      GroupExpense.countDocuments(filter),
      GroupExpense.find(filter)
        .populate('groupId', 'name')
        .populate('paidBy', 'name email')
        .populate('createdBy', 'name email')
        .populate('participants.userId', 'name email')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      GroupExpense.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalAmount: { $sum: '$totalAmount' },
            avgAmount: { $avg: '$totalAmount' },
            maxAmount: { $max: '$totalAmount' },
          },
        },
      ]),
      GroupExpense.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$splitType',
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalAmount' },
          },
        },
      ]),
      Group.find().select('name').sort({ name: 1 }).lean(),
    ]);

    const summaryStats = summaryAgg[0] || { totalAmount: 0, avgAmount: 0, maxAmount: 0 };

    res.json({
      success: true,
      data: expenses,
      summary: {
        count: total,
        totalAmount: Math.round((summaryStats.totalAmount || 0) * 100) / 100,
        avgAmount: Math.round((summaryStats.avgAmount || 0) * 100) / 100,
        maxAmount: Math.round((summaryStats.maxAmount || 0) * 100) / 100,
        splitBreakdown: splitBreakdownAgg.map((s) => ({
          splitType: s._id || 'equal',
          count: s.count,
          totalAmount: Math.round(s.totalAmount * 100) / 100,
        })),
      },
      filterOptions: {
        groups: groupsList,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/transactions (Personal expenses & income with categories) ─

// ── GET /api/admin/transactions (Personal expenses & income with categories) ─
const getPersonalTransactions = async (req, res, next) => {
  try {
    const {
      search = '',
      type = 'all',
      category = 'all',
      startDate = '',
      endDate = '',
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;

    const { page, limit, skip } = parsePagination(req.query);

    // Get IDs of users who currently exist
    const validUserIds = await User.distinct('_id');

    // Every returned transaction must belong to an existing user
    const filter = {
      userId: { $in: validUserIds },
    };

    if (type && ['income', 'expense'].includes(type)) {
      filter.type = type;
    }

    if (category && category !== 'all') {
      filter.category = category;
    }

    if (startDate || endDate) {
      filter.date = {};

      if (startDate) {
        const sd = new Date(startDate);
        if (!isNaN(sd.getTime())) {
          filter.date.$gte = sd;
        }
      }

      if (endDate) {
        const ed = new Date(endDate);
        if (!isNaN(ed.getTime())) {
          ed.setHours(23, 59, 59, 999);
          filter.date.$lte = ed;
        }
      }

      if (Object.keys(filter.date).length === 0) {
        delete filter.date;
      }
    }

    if (search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');

      const matchingUsers = await User.find({
        $or: [
          { name: regex },
          { email: regex },
        ],
      })
        .select('_id')
        .lean();

      filter.$or = [
        { description: regex },
        { category: regex },
        { userId: { $in: matchingUsers.map((u) => u._id) } },
      ];
    }

    const validSortFields = ['date', 'amount', 'createdAt'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'date';

    const sort = {
      [sortField]: sortOrder === 'asc' ? 1 : -1,
      createdAt: -1,
    };

    const [
      total,
      transactions,
      categoryAgg,
      categoriesList,
    ] = await Promise.all([
      // Count only transactions belonging to existing users
      Transaction.countDocuments(filter),

      // Fetch only valid users' transactions
      Transaction.find(filter)
        .populate('userId', 'name email')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),

      // Category statistics using the same valid-user filter
      Transaction.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' },
          },
        },
        { $sort: { totalAmount: -1 } },
      ]),

      // Only categories belonging to existing users
      Transaction.distinct('category', filter),
    ]);

    const totalAmount = categoryAgg.reduce(
      (sum, c) => sum + c.totalAmount,
      0
    );

    res.json({
      success: true,
      data: transactions,

      summary: {
        count: total,
        totalAmount: Math.round(totalAmount * 100) / 100,

        categoryBreakdown: categoryAgg.map((c) => ({
          category: c._id,
          count: c.count,
          totalAmount: Math.round(c.totalAmount * 100) / 100,
        })),
      },

      filterOptions: {
        categories: categoriesList.sort(),
      },

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};


// ── GET /api/admin/settlements ───────────────────────────────────────────────
const getSettlements = async (req, res, next) => {
  try {
    const {
      status = 'all',
      groupId = '',
      search = '',
      startDate = '',
      endDate = '',
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;
    const { page, limit, skip } = parsePagination(req.query);

    if (groupId && groupId !== 'all' && !isValidObjectId(groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid groupId filter.' });
    }

    const { groups, pendingSettlements, completedSettlements } = await computeAllGroupSettlements(
      groupId && groupId !== 'all' ? groupId : null
    );

    const allCombined = [...pendingSettlements, ...completedSettlements];

    // Summary over the selected group scope (before status/search filter)
    const pendingTotalAmount = pendingSettlements.reduce((s, x) => s + x.amount, 0);
    const completedTotalAmount = completedSettlements.reduce((s, x) => s + x.amount, 0);

    let filtered = allCombined;
    if (status === 'pending' || status === 'completed') {
      filtered = filtered.filter((item) => item.status === status);
    }

    if (startDate) {
      const sd = new Date(startDate);
      if (!isNaN(sd.getTime())) {
        filtered = filtered.filter((item) => new Date(item.date) >= sd);
      }
    }
    if (endDate) {
      const ed = new Date(endDate);
      if (!isNaN(ed.getTime())) {
        ed.setHours(23, 59, 59, 999);
        filtered = filtered.filter((item) => new Date(item.date) <= ed);
      }
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.from?.name?.toLowerCase().includes(q) ||
          item.from?.email?.toLowerCase().includes(q) ||
          item.to?.name?.toLowerCase().includes(q) ||
          item.to?.email?.toLowerCase().includes(q) ||
          item.group?.name?.toLowerCase().includes(q)
      );
    }

    const dir = sortOrder === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortBy === 'amount') return (a.amount - b.amount) * dir;
      return (new Date(a.date) - new Date(b.date)) * dir;
    });

    const total = filtered.length;
    const paged = filtered.slice(skip, skip + limit);

    // Full group list for filter dropdown if filtered by groupId
    const filterGroups = groupId && groupId !== 'all'
      ? await Group.find().select('name').sort({ name: 1 }).lean()
      : groups.map((g) => ({ _id: g._id, name: g.name })).sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      success: true,
      data: paged,
      summary: {
        totalCount: allCombined.length,
        pendingCount: pendingSettlements.length,
        completedCount: completedSettlements.length,
        totalAmount: Math.round((pendingTotalAmount + completedTotalAmount) * 100) / 100,
        pendingAmount: Math.round(pendingTotalAmount * 100) / 100,
        completedAmount: Math.round(completedTotalAmount * 100) / 100,
      },
      filterOptions: {
        groups: filterGroups,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/admin/activity ──────────────────────────────────────────────────
const getActivity = async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(5, parseInt(req.query.limit, 10) || 20));
    const typeFilter = req.query.type || 'all';

    const perCollectionLimit = limit;

    const [recentUsers, recentGroups, recentExpenses, recentPayments] = await Promise.all([
      typeFilter === 'all' || typeFilter === 'user'
        ? User.find().select('name email role isActive createdAt').sort({ createdAt: -1 }).limit(perCollectionLimit).lean()
        : [],
      typeFilter === 'all' || typeFilter === 'group'
        ? Group.find().populate('createdBy', 'name email').sort({ createdAt: -1 }).limit(perCollectionLimit).lean()
        : [],
      typeFilter === 'all' || typeFilter === 'expense'
        ? GroupExpense.find()
            .populate('groupId', 'name')
            .populate('paidBy', 'name email')
            .sort({ createdAt: -1 })
            .limit(perCollectionLimit)
            .lean()
        : [],
      typeFilter === 'all' || typeFilter === 'settlement'
        ? GroupPayment.find()
            .populate('groupId', 'name')
            .populate('from', 'name email')
            .populate('to', 'name email')
            .sort({ createdAt: -1 })
            .limit(perCollectionLimit)
            .lean()
        : [],
    ]);

    const events = [
      ...recentUsers.map((u) => ({
        id: `user_${u._id}`,
        type: 'user',
        title: `${u.name} joined SettleUp`,
        subtitle: u.email,
        meta: u.role === 'admin' ? 'Admin' : 'Member',
        timestamp: u.createdAt,
      })),
      ...recentGroups.map((g) => ({
        id: `group_${g._id}`,
        type: 'group',
        title: `Group "${g.name}" created`,
        subtitle: `By ${g.createdBy?.name || 'Unknown'} • ${g.members?.length || 0} members`,
        meta: 'Group',
        timestamp: g.createdAt,
      })),
      ...recentExpenses.map((e) => ({
        id: `expense_${e._id}`,
        type: 'expense',
        title: `${e.title}`,
        subtitle: `${e.paidBy?.name || 'Member'} paid in ${e.groupId?.name || 'Group'}`,
        amount: e.totalAmount,
        meta: e.splitType === 'custom' ? 'Custom split' : 'Equal split',
        timestamp: e.createdAt || e.date,
      })),
      ...recentPayments.map((p) => ({
        id: `payment_${p._id}`,
        type: 'settlement',
        title: `Settlement recorded in ${p.groupId?.name || 'Group'}`,
        subtitle: `${p.from?.name || 'Member'} → ${p.to?.name || 'Member'}`,
        amount: p.amount,
        meta: 'Completed',
        timestamp: p.paidAt || p.createdAt,
      })),
    ];

    events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    res.json({
      success: true,
      data: events.slice(0, limit),
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDashboardStats,
  getUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
  flagUser,
  getFlaggedUsers,
  resolveUserFlag,
  getGroups,
  getGroupById,
  deleteGroupAdmin,
  getExpenses,
  getPersonalTransactions,
  getSettlements,
  getActivity,
};
