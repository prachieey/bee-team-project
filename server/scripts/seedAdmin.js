// scripts/seedAdmin.js
// Secure CLI utility to create or promote an initial SettleUp Administrator account.
// Usage:
//   Set ADMIN_EMAIL, ADMIN_PASSWORD (and optional ADMIN_NAME) in server/.env, then run:
//     npm run seed:admin --prefix server
//   Or pass CLI arguments:
//     node server/scripts/seedAdmin.js --email=admin@settleup.app --password=YourStrongPassword --name="SettleUp Admin"
//   Existing accounts are preserved unless explicit opt-ins are supplied:
//     --promote-existing=true --reset-password=true --update-name=true --verify-existing=true

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

function parseArgs(argv) {
  const args = {};
  argv.forEach((arg) => {
    if (arg.startsWith('--')) {
      const [key, ...rest] = arg.slice(2).split('=');
      args[key] = rest.join('=');
    }
  });
  return args;
}

async function seedAdmin() {
  const args = parseArgs(process.argv.slice(2));
  const email = (args.email || process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = args.password || process.env.ADMIN_PASSWORD || '';
  const name = (args.name || process.env.ADMIN_NAME || 'SettleUp Admin').trim();
  const resetPassword = args['reset-password'] === 'true' || process.env.ADMIN_RESET_PASSWORD === 'true';
  const promoteExisting = args['promote-existing'] === 'true' || process.env.ADMIN_PROMOTE_EXISTING === 'true';
  const updateName = args['update-name'] === 'true' || process.env.ADMIN_UPDATE_NAME === 'true';
  const verifyExisting = args['verify-existing'] === 'true' || process.env.ADMIN_VERIFY_EXISTING === 'true';

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    console.error('❌ Valid admin email is required via ADMIN_EMAIL env var or --email=<email>.');
    process.exit(1);
  }

  if (resetPassword && (!password || password.length < 6)) {
    console.error('❌ Admin password (min 6 characters) is required via ADMIN_PASSWORD env var or --password=<password>.');
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error('❌ MONGO_URI is not configured in server/.env.');
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to MongoDB.');

    const existing = await User.findOne({ email }).select('+passwordHash');
    if (existing) {
      if (promoteExisting && !existing.emailVerifiedAt && !verifyExisting) {
        throw new Error(
          'Cannot promote an unverified account without --verify-existing=true.'
        );
      }

      const changes = [];
      if (promoteExisting) {
        if (existing.role !== 'admin') changes.push('promoted to Admin');
        if (existing.isActive === false) changes.push('reactivated');
        existing.role = 'admin';
        existing.isActive = true;
      }
      if (updateName && name && existing.name !== name) {
        existing.name = name;
        changes.push('name updated');
      }
      if (resetPassword) {
        existing.passwordHash = await bcrypt.hash(password, 12);
        changes.push('password reset');
      }
      if (verifyExisting && (!existing.emailVerifiedAt || !existing.isVerified)) {
        existing.isVerified = true;
        existing.emailVerifiedAt = existing.emailVerifiedAt || new Date();
        changes.push('email marked verified');
      }
      if (changes.length === 0) {
        console.log(`Existing account (${email}) preserved; no opt-in changes requested.`);
        return;
      }
      await existing.save();
      console.log(`Existing account (${email}) updated: ${changes.join(', ')}.`);
      return;
    } else {
      if (!password || password.length < 6) {
        throw new Error('Admin password (min 6 characters) is required when creating a new account.');
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await User.create({
        name,
        email,
        passwordHash,
        role: 'admin',
        isActive: true,
        isVerified: true,
        emailVerifiedAt: new Date(),
      });
      console.log(`✅ Initial Admin account created for ${email}.`);
    }

  } catch (err) {
    console.error('❌ Failed to seed admin account:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

seedAdmin();
