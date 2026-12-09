const mongoose = require('mongoose');

const AdminSecurityStateSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    sequence: {
      type: Number,
      default: 0,
      required: true,
    },
    lastAcquiredAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AdminSecurityState', AdminSecurityStateSchema);
