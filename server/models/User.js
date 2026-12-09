// models/User.js
// Mongoose User schema and model
// Demonstrates: Mongoose schemas, validation, indexes (Lecture 43-44)

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,               // Creates a unique index in MongoDB
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,              // Never returned in queries by default
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    openingBalance: {
      type: Number,
      default: 0,
      min: [0, 'Opening balance cannot be negative'],
    },

    // Email verification state. Raw verification tokens are never stored.
    isVerified: {
      type: Boolean,
      default: false,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    emailVerificationTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    emailVerificationExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    emailVerificationSentAt: {
      type: Date,
      default: null,
      select: false,
    },

    // Account-level abuse signals used for temporary protection and review.
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
    lastFailedLoginAt: {
      type: Date,
      default: null,
      select: false,
    },
    loginLockedUntil: {
      type: Date,
      default: null,
      select: false,
    },
    isFlagged: {
      type: Boolean,
      default: false,
    },
    flagReason: {
      type: String,
      default: null,
      maxlength: [500, 'Flag reason cannot exceed 500 characters'],
    },
    flaggedAt: {
      type: Date,
      default: null,
    },
    flaggedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    flagResolvedAt: {
      type: Date,
      default: null,
    },
    flagResolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,             // Adds createdAt and updatedAt automatically
  }
);

// Verification lookups and administrative flagged-user queries should remain indexed.
UserSchema.index(
  { emailVerificationTokenHash: 1 },
  {
    partialFilterExpression: {
      emailVerificationTokenHash: { $type: 'string' },
    },
  }
);
UserSchema.index({ isFlagged: 1, flaggedAt: -1 });

// Instance method: compare entered password with stored hash
// bcryptjs – Lecture 46
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.passwordHash);
};

// Transform output: never expose passwordHash or __v in JSON responses
UserSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.emailVerificationTokenHash;
    delete ret.emailVerificationExpiresAt;
    delete ret.emailVerificationSentAt;
    delete ret.failedLoginAttempts;
    delete ret.lastFailedLoginAt;
    delete ret.loginLockedUntil;
    delete ret.flagReason;
    delete ret.flaggedAt;
    delete ret.flaggedBy;
    delete ret.flagResolvedAt;
    delete ret.flagResolvedBy;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', UserSchema);
