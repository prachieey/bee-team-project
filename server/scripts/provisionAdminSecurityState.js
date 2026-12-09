// Provision the admin coordination singleton before enabling admin operations.
// Run from the server directory:
//   node scripts/provisionAdminSecurityState.js

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const AdminSecurityState = require('../models/AdminSecurityState');

const ADMIN_SECURITY_STATE_ID = 'admin-security-state';

const hasExpectedStructure = (state) => (
  state
  && state._id === ADMIN_SECURITY_STATE_ID
  && Number.isInteger(state.sequence)
  && state.sequence >= 0
  && (state.lastAcquiredAt === null || state.lastAcquiredAt instanceof Date)
);

async function provisionAdminSecurityState() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not configured.');
  }

  await mongoose.connect(process.env.MONGO_URI);

  let state = await AdminSecurityState.findById(ADMIN_SECURITY_STATE_ID).lean();

  if (!state) {
    try {
      await AdminSecurityState.create({
        _id: ADMIN_SECURITY_STATE_ID,
        sequence: 0,
        lastAcquiredAt: null,
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }

    state = await AdminSecurityState.findById(ADMIN_SECURITY_STATE_ID).lean();
  }

  if (!hasExpectedStructure(state)) {
    throw new Error('Admin security coordination document has an invalid structure.');
  }

  console.log('Admin security coordination is provisioned and valid.');
}

if (require.main === module) {
  provisionAdminSecurityState()
    .catch((err) => {
      console.error(`Admin security coordination provisioning failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });
}

module.exports = { provisionAdminSecurityState, hasExpectedStructure };
