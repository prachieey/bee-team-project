// controllers/groupController.js
// Group CRUD with membership-based authorization
// Demonstrates: Mongoose population, membership checks, cascade delete (Lecture 43-45)

const mongoose     = require('mongoose');
const Group        = require('../models/Group');
const GroupExpense = require('../models/GroupExpense');
const GroupPayment = require('../models/GroupPayment');
const User         = require('../models/User');

// Helper: resolve member ObjectIds from User IDs and/or emails
const resolveMemberIds = async ({ memberIds = [], memberEmails = [] }) => {
  const resolved = [];

  if (Array.isArray(memberIds) && memberIds.length > 0) {
    const cleanIds = memberIds
      .map((id) => (typeof id === 'string' ? id.trim() : String(id || '').trim()))
      .filter(Boolean);

    for (const id of cleanIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        const err = new Error(`Invalid User ID format: ${id}`);
        err.statusCode = 400;
        throw err;
      }
    }

    if (cleanIds.length > 0) {
      const foundUsers = await User.find({
        _id: { $in: cleanIds },
        isActive: { $ne: false },
      }).select('_id');

      const foundSet = new Set(foundUsers.map((u) => u._id.toString()));
      const missing = cleanIds.filter((id) => !foundSet.has(id));
      if (missing.length > 0) {
        const err = new Error(`User not found for ID: ${missing[0]}`);
        err.statusCode = 400;
        throw err;
      }

      foundUsers.forEach((u) => resolved.push(u._id));
    }
  }

  if (Array.isArray(memberEmails) && memberEmails.length > 0) {
    const cleanEmails = memberEmails
      .map((e) => (typeof e === 'string' ? e.toLowerCase().trim() : ''))
      .filter(Boolean);

    if (cleanEmails.length > 0) {
      const foundUsers = await User.find({
        email: { $in: cleanEmails },
        isActive: { $ne: false },
      }).select('_id');
      foundUsers.forEach((u) => resolved.push(u._id));
    }
  }

  return resolved;
};

// ── GET /api/groups ──────────────────────────────────────────────────────────
// Returns only groups the authenticated user is a member of
const getGroups = async (req, res, next) => {
  try {
    const groups = await Group.find({ members: req.user._id })
      .populate('createdBy', 'name email')
      .populate('members', 'name email')
      .sort({ createdAt: -1 });

    res.json({ success: true, count: groups.length, data: groups });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/groups ─────────────────────────────────────────────────────────
const createGroup = async (req, res, next) => {
  try {
    const { name, memberIds: rawMemberIds = [], memberEmails = [] } = req.body;

    if (!name || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Group name must be at least 2 characters.' });
    }

    // Creator always included as initial member
    const memberIds = [req.user._id];
    const resolvedIds = await resolveMemberIds({ memberIds: rawMemberIds, memberEmails });
    resolvedIds.forEach((id) => {
      if (!memberIds.some((existing) => existing.toString() === id.toString())) {
        memberIds.push(id);
      }
    });

    const group = await Group.create({
      name:      name.trim(),
      createdBy: req.user._id,
      members:   memberIds,
    });

    const populated = await Group.findById(group._id)
      .populate('createdBy', 'name email')
      .populate('members',   'name email');

    res.status(201).json({ success: true, data: populated });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/groups/:id ──────────────────────────────────────────────────────
const getGroup = async (req, res, next) => {
  try {
    const group = await Group.findById(req.params.id)
      .populate('createdBy', 'name email')
      .populate('members',   'name email');

    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found.' });
    }

    // Only members can view
    const isMember = group.members.some((m) => (m._id || m).toString() === req.user._id.toString());
    if (!isMember) {
      return res.status(403).json({ success: false, message: 'Not authorized. You are not a member of this group.' });
    }

    res.json({ success: true, data: group });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/groups/:id ──────────────────────────────────────────────────────
// Only the creator can update the group (rename, add/remove members)
const updateGroup = async (req, res, next) => {
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found.' });
    }

    if (group.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the group creator can update it.' });
    }

    const { name, memberIds: rawMemberIds, memberEmails } = req.body;

    if (name) {
      if (name.trim().length < 2) {
        return res.status(400).json({ success: false, message: 'Group name must be at least 2 characters.' });
      }
      group.name = name.trim();
    }

    if (Array.isArray(rawMemberIds) || Array.isArray(memberEmails)) {
      const newMemberIds = await resolveMemberIds({
        memberIds: Array.isArray(rawMemberIds) ? rawMemberIds : [],
        memberEmails: Array.isArray(memberEmails) ? memberEmails : [],
      });

      // Always keep creator
      const merged = [group.createdBy];
      newMemberIds.forEach((id) => {
        if (!merged.some((m) => m.toString() === id.toString())) {
          merged.push(id);
        }
      });

      group.members = merged;
    }

    await group.save();

    const populated = await Group.findById(group._id)
      .populate('createdBy', 'name email')
      .populate('members',   'name email');

    res.json({ success: true, data: populated });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/groups/:id ───────────────────────────────────────────────────
// Only the creator can delete the group; cascades to all associated expenses
const deleteGroup = async (req, res, next) => {
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found.' });
    }

    if (group.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the group creator can delete it.' });
    }

    // Cascade delete: remove all associated group expenses and settlement payments
    await GroupExpense.deleteMany({ groupId: group._id });
    await GroupPayment.deleteMany({ groupId: group._id });
    await group.deleteOne();

    res.json({ success: true, message: 'Group and all associated expenses deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/groups/:id/members ─────────────────────────────────────────────
// Add a single member to an existing group using their unique User ID
const addGroupMember = async (req, res, next) => {
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found.' });
    }

    if (group.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the group creator can add members.' });
    }

    const rawId = typeof req.body.userId === 'string' ? req.body.userId.trim() : '';
    if (!rawId) {
      return res.status(400).json({ success: false, message: 'User ID is required.' });
    }

    if (!mongoose.Types.ObjectId.isValid(rawId)) {
      return res.status(400).json({ success: false, message: 'Invalid User ID format.' });
    }

    const targetUser = await User.findOne({ _id: rawId, isActive: { $ne: false } }).select('_id name email');
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'No active user found with that User ID.' });
    }

    const alreadyMember = group.members.some((m) => (m._id || m).toString() === targetUser._id.toString());
    if (alreadyMember) {
      return res.status(400).json({ success: false, message: `${targetUser.name} is already a member of this group.` });
    }

    group.members.push(targetUser._id);
    await group.save();

    const populated = await Group.findById(group._id)
      .populate('createdBy', 'name email')
      .populate('members', 'name email');

    res.json({ success: true, message: `${targetUser.name} added to group.`, data: populated });
  } catch (err) {
    next(err);
  }
};

module.exports = { getGroups, createGroup, getGroup, updateGroup, deleteGroup, addGroupMember };
