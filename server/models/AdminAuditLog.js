const mongoose = require('mongoose');

const AdminAuditLogSchema = new mongoose.Schema(
  {
    actorAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['user', 'group'],
      required: true,
    },
    action: {
      type: String,
      enum: [
        'user_flagged',
        'flag_resolved',
        'account_deactivated',
        'account_reactivated',
        'user_role_changed',
        'group_deleted',
      ],
      required: true,
      index: true,
    },
    previousState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: [500, 'Audit reason cannot exceed 500 characters'],
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

AdminAuditLogSchema.index({ targetUserId: 1, timestamp: -1 });

AdminAuditLogSchema.pre('validate', function validateTarget(next) {
  const userActions = new Set([
    'user_flagged',
    'flag_resolved',
    'account_deactivated',
    'account_reactivated',
    'user_role_changed',
  ]);
  const hasUserTarget = Boolean(this.targetUserId);
  const hasGroupTarget = Boolean(this.targetGroupId);

  if ((hasUserTarget && hasGroupTarget) || (!hasUserTarget && !hasGroupTarget)) {
    return next(new Error('Exactly one audit target is required.'));
  }

  if (this.targetType === 'user' && !hasUserTarget) {
    return next(new Error('A user target is required for user audit actions.'));
  }

  if (this.targetType === 'group' && !hasGroupTarget) {
    return next(new Error('A group target is required for group audit actions.'));
  }

  if (userActions.has(this.action) && this.targetType !== 'user') {
    return next(new Error('User audit actions require targetType "user".'));
  }

  if (this.action === 'group_deleted' && this.targetType !== 'group') {
    return next(new Error('group_deleted requires targetType "group".'));
  }

  if (this.action === 'group_deleted' && !hasGroupTarget) {
    return next(new Error('group_deleted requires a group target.'));
  }

  return next();
});

module.exports = mongoose.model('AdminAuditLog', AdminAuditLogSchema);
