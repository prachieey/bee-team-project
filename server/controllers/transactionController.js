// controllers/transactionController.js
// Personal transaction CRUD
// Demonstrates: Mongoose CRUD, async/await, authorization checks (Lecture 43-45)

const Transaction  = require('../models/Transaction');
const GroupExpense = require('../models/GroupExpense');

// ── GET /api/transactions ────────────────────────────────────────────────────
// Returns unified transaction diary: personal transactions + group expenses paid by the user
// Supports query params: type, category, search, sortBy/sort, sortOrder/order, startDate, endDate, includeGroup
const getTransactions = async (req, res, next) => {
  try {
    const {
      type,
      category,
      search,
      sortBy: rawSortBy,
      sort: altSortBy,
      sortOrder: rawSortOrder,
      order: altSortOrder,
      startDate,
      endDate,
      includeGroup = 'true',
    } = req.query;
    const sortBy = rawSortBy || altSortBy || 'date';
    const sortOrder = rawSortOrder || altSortOrder || 'desc';
    const userId = req.user._id;
    const userIdStr = userId.toString();

    // Shared date range filter
    const dateRange = {};
    if (startDate) {
      const sd = new Date(startDate);
      if (!isNaN(sd.getTime())) dateRange.$gte = sd;
    }
    if (endDate) {
      const ed = new Date(endDate);
      if (!isNaN(ed.getTime())) dateRange.$lte = ed;
    }
    const hasDateFilter = Object.keys(dateRange).length > 0;
    const trimmedSearch = search && search.trim() ? search.trim() : '';

    // Determine which sources to query based on type filter
    const wantPersonal = type !== 'group_expense';
    const wantGroup =
      includeGroup !== 'false' &&
      (!type || type === 'expense' || type === 'group_expense');

    // 1. Personal Transactions query
    let personalDocs = [];
    if (wantPersonal) {
      const personalFilter = { userId };
      if (type === 'income') {
        personalFilter.type = 'income';
      } else if (type === 'expense' || type === 'personal') {
        personalFilter.type = 'expense';
      }
      if (category) personalFilter.category = category;
      if (trimmedSearch) {
        personalFilter.$or = [
          { description: { $regex: trimmedSearch, $options: 'i' } },
          { category: { $regex: trimmedSearch, $options: 'i' } },
        ];
      }
      if (hasDateFilter) personalFilter.date = dateRange;

      personalDocs = await Transaction.find(personalFilter).lean();
    }

    // 2. Group Expenses paid by this user query
    let groupDocs = [];
    if (wantGroup) {
      const groupFilter = { paidBy: userId, isDeleted: { $ne: true } };
      if (category && category !== 'Group Expenses') {
        groupFilter.category = category;
      }
      if (hasDateFilter) groupFilter.date = dateRange;

      groupDocs = await GroupExpense.find(groupFilter)
        .populate('groupId', 'name createdBy')
        .lean();

      // Apply search across title, group name, and category
      if (trimmedSearch) {
        const re = new RegExp(trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        groupDocs = groupDocs.filter(
          (ge) =>
            re.test(ge.title || '') ||
            re.test(ge.groupId?.name || '') ||
            re.test(ge.category || '')
        );
      }
    }

    // Normalize both into a consistent ledger entry shape
    const normalizedPersonal = personalDocs.map((t) => ({
      ...t,
      source: 'personal',
      groupId: null,
      groupName: null,
      canEdit: true,
      canDelete: true,
    }));

    const normalizedGroup = groupDocs.map((ge) => {
      const isCreator = ge.createdBy?.toString() === userIdStr;
      const isGroupAdmin = ge.groupId?.createdBy?.toString() === userIdStr;
      return {
        _id: ge._id,
        userId: ge.paidBy,
        type: 'group_expense',
        amount: ge.totalAmount,
        category: ge.category || 'Other',
        description: ge.title,
        date: ge.date,
        createdAt: ge.createdAt,
        updatedAt: ge.updatedAt,
        source: 'group',
        groupId: ge.groupId?._id || ge.groupId,
        groupName: ge.groupId?.name || 'Group',
        splitType: ge.splitType,
        canEdit: isCreator,
        canDelete: isCreator || isGroupAdmin,
      };
    });

    const combined = [...normalizedPersonal, ...normalizedGroup];

    // Sort unified list
    const validSortFields = ['date', 'amount', 'createdAt'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'date';
    const dir = sortOrder === 'asc' ? 1 : -1;

    combined.sort((a, b) => {
      if (sortField === 'amount') {
        const diff = (Number(a.amount) || 0) - (Number(b.amount) || 0);
        if (diff !== 0) return diff * dir;
      } else {
        const diff = new Date(a[sortField] || 0) - new Date(b[sortField] || 0);
        if (diff !== 0) return diff * dir;
      }
      return (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)) * dir;
    });

    res.json({ success: true, count: combined.length, data: combined });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/transactions ───────────────────────────────────────────────────
const createTransaction = async (req, res, next) => {
  try {
    const { type, amount, category, description, date } = req.body;

    const numAmount = Number(amount);
    if (!amount || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be a positive number greater than 0.' });
    }

    if (!type || !['income', 'expense'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Type must be income or expense.' });
    }

    if (!category || !category.trim()) {
      return res.status(400).json({ success: false, message: 'Category is required.' });
    }

    if (!date) {
      return res.status(400).json({ success: false, message: 'Date is required.' });
    }

    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Valid date is required.' });
    }

    const txn = await Transaction.create({
      userId:      req.user._id,
      type,
      amount:      numAmount,
      category:    category.trim(),
      description: description ? description.trim() : '',
      date:        parsedDate,
    });

    res.status(201).json({ success: true, data: txn });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/transactions/:id ────────────────────────────────────────────────
const getTransaction = async (req, res, next) => {
  try {
    const txn = await Transaction.findById(req.params.id);

    if (!txn) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    // Authorization: only the owner can view
    if (txn.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    res.json({ success: true, data: txn });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/transactions/:id ────────────────────────────────────────────────
const updateTransaction = async (req, res, next) => {
  try {
    let txn = await Transaction.findById(req.params.id);

    if (!txn) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (txn.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to modify this transaction.' });
    }

    const { type, amount, category, description, date } = req.body;

    if (amount !== undefined) {
      const numAmount = Number(amount);
      if (isNaN(numAmount) || numAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Amount must be a positive number greater than 0.' });
      }
      txn.amount = numAmount;
    }

    if (type !== undefined) {
      if (!['income', 'expense'].includes(type)) {
        return res.status(400).json({ success: false, message: 'Type must be income or expense.' });
      }
      txn.type = type;
    }

    if (category !== undefined) {
      if (!category || !category.trim()) {
        return res.status(400).json({ success: false, message: 'Category is required.' });
      }
      txn.category = category.trim();
    }

    if (description !== undefined) {
      txn.description = description ? description.trim() : '';
    }

    if (date !== undefined) {
      const parsedDate = new Date(date);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Valid date is required.' });
      }
      txn.date = parsedDate;
    }

    await txn.save(); // Triggers Mongoose schema validation

    res.json({ success: true, data: txn });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/transactions/:id ─────────────────────────────────────────────
const deleteTransaction = async (req, res, next) => {
  try {
    const txn = await Transaction.findById(req.params.id);

    if (!txn) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (txn.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await txn.deleteOne();

    res.json({ success: true, message: 'Transaction deleted.' });
  } catch (err) {
    next(err);
  }
};

module.exports = { getTransactions, createTransaction, getTransaction, updateTransaction, deleteTransaction };
