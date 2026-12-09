// One-time, idempotent migration for pre-existing SettleUp users.
// Run explicitly before enabling email-verification enforcement.

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const User = require('../models/User');

const migrateEmailVerification = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is not configured.');
    }

    await mongoose.connect(process.env.MONGO_URI);

    const legacyFilter = {
      $or: [
        { emailVerifiedAt: { $exists: false } },
        { emailVerifiedAt: null },
      ],
    };
    const legacyUsers = await User.find(legacyFilter).select('createdAt').lean();
    const skippedCount = legacyUsers.filter((user) => (
      !(user.createdAt instanceof Date)
      || Number.isNaN(user.createdAt.getTime())
    )).length;

    const result = await User.updateMany(
      {
        ...legacyFilter,
        createdAt: { $type: 'date' },
      },
      [{ $set: { emailVerifiedAt: '$createdAt' } }]
    );

    console.log(
      `Email verification migration complete. Users migrated: ${result.modifiedCount}. `
      + `Users skipped (missing/null emailVerifiedAt without valid createdAt): ${skippedCount}.`
    );
  } catch (_err) {
    console.error('Email verification migration failed.');
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

if (require.main === module) {
  migrateEmailVerification();
}

module.exports = migrateEmailVerification;
