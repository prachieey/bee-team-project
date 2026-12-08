
const mongoose = require('mongoose');

const groupPaymentSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    from: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    to: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

groupPaymentSchema.index({ from: 1, paidAt: -1 });
groupPaymentSchema.index({ to: 1, paidAt: -1 });

module.exports = mongoose.model('GroupPayment', groupPaymentSchema);
