// controllers/settlementController.js
// Handles settlement payment recording, reversal, and returns refreshed settlement data

const GroupPayment = require('../models/GroupPayment');
const Group = require('../models/Group');
const GroupExpense = require('../models/GroupExpense');
const { calculateNetBalances, computeSettlement } = require('../utils/settlementEngine');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Helper to verify the requester is a member of the group
const assertMember = (group, userId) => {
  const targetId = userId.toString();
  const isMember = group.members.some((m) => (m._id || m).toString() === targetId);
  if (!isMember) {
    const err = new Error('Not authorized. You are not a member of this group.');
    err.statusCode = 403;
    throw err;
  }
};

// Shared helper to compute fresh settlement state + payment history for a group
const buildSettlementPayload = async (group) => {
  const memberIds = group.members.map((m) => (m._id || m).toString());

  const [expenses, payments] = await Promise.all([
    GroupExpense.find({ groupId: group._id, isDeleted: { $ne: true } })
      .populate('paidBy', 'name email')
      .populate('participants.userId', 'name email'),
    GroupPayment.find({ groupId: group._id })
      .populate('from', 'name email')
      .populate('to', 'name email')
      .sort({ paidAt: -1, createdAt: -1 }),
  ]);

  const balances = calculateNetBalances(expenses, memberIds);

  payments.forEach((p) => {
    const fromId = (p.from?._id || p.from).toString();
    const toId   = (p.to?._id || p.to).toString();
    const amt    = Number(p.amount);
    balances[fromId] = round2((balances[fromId] || 0) + amt);
    balances[toId]   = round2((balances[toId] || 0) - amt);
  });

  const userMap = {};
  group.members.forEach((m) => {
    userMap[(m._id || m).toString()] = m.name || m.email;
  });

  const transactions = computeSettlement(balances);

  const formattedBalances = Object.entries(balances).map(([uid, amt]) => ({
    userId: uid,
    name: userMap[uid] || uid,
    amount: round2(amt),
    status: amt > 0.005 ? 'creditor' : amt < -0.005 ? 'debtor' : 'settled',
  }));

  const formattedTransactions = transactions.map((t) => ({
    from: t.from,
    fromName: userMap[t.from] || t.from,
    to: t.to,
    toName: userMap[t.to] || t.to,
    amount: t.amount,
  }));

  const paymentHistory = payments.map((p) => ({
    _id: p._id,
    from: (p.from?._id || p.from).toString(),
    fromName: p.from?.name || p.from?.email || userMap[(p.from?._id || p.from).toString()] || 'Member',
    to: (p.to?._id || p.to).toString(),
    toName: p.to?.name || p.to?.email || userMap[(p.to?._id || p.to).toString()] || 'Member',
    amount: round2(p.amount),
    paidAt: p.paidAt || p.createdAt,
  }));

  return {
    group: { _id: group._id, name: group.name },
    netBalances: balances,
    balances: formattedBalances,
    settlementPlan: formattedTransactions,
    transactions: formattedTransactions,
    paymentHistory,
    totalExpenses: expenses.length,
  };
};

/**
 * POST /api/groups/:id/settlement/pay
 * Records a full or partial settlement payment between two members.
 */
const paySettlement = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { from, to, amount } = req.body;
    const numAmount = round2(amount);

    if (!from || !to || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid payment payload.' });
    }
    if (from.toString() === to.toString()) {
      return res.status(400).json({ success: false, message: 'Payer and recipient cannot be the same user.' });
    }

    const group = await Group.findById(id).populate('members', 'name email');
    if (!group) return res.status(404).json({ success: false, message: 'Group not found.' });
    assertMember(group, req.user._id);

    const memberIds = group.members.map((m) => (m._id || m).toString());
    if (!memberIds.includes(from.toString()) || !memberIds.includes(to.toString())) {
      return res.status(400).json({ success: false, message: 'Both parties must be members of the group.' });
    }

    // Prevent accidental duplicate double-click submissions within 5 seconds
    const recentDup = await GroupPayment.findOne({
      groupId: id,
      from,
      to,
      amount: numAmount,
      createdAt: { $gte: new Date(Date.now() - 5000) },
    });
    if (recentDup) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate settlement payment detected. Please wait a moment.',
      });
    }

    const created = await GroupPayment.create({
      groupId: id,
      from,
      to,
      amount: numAmount,
    });

    const payload = await buildSettlementPayload(group);

    res.json({
      success: true,
      data: {
        ...payload,
        recentPayment: { _id: created._id, from, to, amount: numAmount },
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/groups/:id/settlement/pay/:paymentId
 * Reverses / deletes a recorded settlement payment and recalculates balances.
 */
const deleteSettlementPayment = async (req, res, next) => {
  try {
    const { id, paymentId } = req.params;

    const group = await Group.findById(id).populate('members', 'name email');
    if (!group) return res.status(404).json({ success: false, message: 'Group not found.' });
    assertMember(group, req.user._id);

    const payment = await GroupPayment.findById(paymentId);
    if (!payment || payment.groupId.toString() !== id) {
      return res.status(404).json({ success: false, message: 'Settlement payment not found.' });
    }

    await payment.deleteOne();

    const payload = await buildSettlementPayload(group);

    res.json({
      success: true,
      message: 'Settlement payment reversed.',
      data: payload,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { paySettlement, deleteSettlementPayment, buildSettlementPayload };
