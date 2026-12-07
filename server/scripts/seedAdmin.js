// scripts/seedAdmin.js
// Secure CLI utility to create or promote an initial SettleUp Administrator account.
// Usage:
//   Set ADMIN_EMAIL, ADMIN_PASSWORD (and optional ADMIN_NAME) in server/.env, then run:
//     npm run seed:admin --prefix server
//   Or pass CLI arguments:
//     node server/scripts/seedAdmin.js --email=admin@settleup.app --password=YourStrongPassword --name="SettleUp Admin"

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

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    console.error('❌ Valid admin email is required via ADMIN_EMAIL env var or --email=<email>.');
    process.exit(1);
  }

  if (!password || password.length < 6) {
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
    const passwordHash = await bcrypt.hash(password, 12);

    if (existing) {
      existing.name = name || existing.name;
      existing.passwordHash = passwordHash;
      existing.role = 'admin';
      existing.isActive = true;
      await existing.save();
      console.log(`✅ Existing user (${email}) updated and promoted to Admin.`);
    } else {
      await User.create({
        name,
        email,
        passwordHash,
        role: 'admin',
        isActive: true,
      });
      console.log(`✅ Initial Admin account created for ${email}.`);
    }

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('❌ Failed to seed admin account:', err.message);
    process.exit(1);
  }
}

seedAdmin();
