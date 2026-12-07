// server/verifyAdmin.js
// Automated End-to-End Admin Dashboard & Security Test Suite
// Runs on an ephemeral port and cleans up its temporary test records in MongoDB.

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const assert = require('assert');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const app = require('./server');
const User = require('./models/User');
const Group = require('./models/Group');
const GroupExpense = require('./models/GroupExpense');
const GroupPayment = require('./models/GroupPayment');
const Transaction = require('./models/Transaction');

async function waitForDB() {
  if (mongoose.connection.readyState === 1) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MongoDB connection timeout')), 15000);
    mongoose.connection.once('connected', () => {
      clearTimeout(timer);
      resolve();
    });
    mongoose.connection.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function run() {
  await waitForDB();

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}/api`;

  async function api(endpoint, options = {}) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data, cookie: res.headers.get('set-cookie') };
  }

  const ts = Date.now();
  const createdUserIds = [];
  const createdGroupIds = [];
  const createdTxnIds = [];

  try {
    console.log('\n▶ [Admin Audit 1/5] Testing Privilege Escalation & RBAC Guards...');

    // 1. Signup attempt with role: 'admin' must force role: 'user'
    const userEmail = `norm_${ts}@test.com`;
    const pw = 'StrongPass123!';
    const signupRes = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Normal Test User',
        email: userEmail,
        password: pw,
        confirmPassword: pw,
        role: 'admin',
        isActive: false,
      },
    });
    assert.strictEqual(signupRes.status, 201, 'Normal signup should succeed');
    assert.strictEqual(signupRes.data.user.role, 'user', 'Signup must ignore client-supplied role=admin');
    assert.strictEqual(signupRes.data.user.isActive, true, 'Signup must force isActive=true');
    const normalUserId = signupRes.data.user._id;
    const normalToken = signupRes.data.token;
    createdUserIds.push(normalUserId);

    // 2. Unauthenticated access to admin endpoints -> 401
    const unauthStats = await api('/admin/dashboard/stats');
    assert.strictEqual(unauthStats.status, 401, 'Unauthenticated /admin/dashboard/stats must return 401');

    // 3. Normal user access to admin endpoints -> 403
    const normalHeaders = { Authorization: `Bearer ${normalToken}` };
    for (const ep of [
      '/admin/dashboard/stats',
      '/admin/users',
      '/admin/groups',
      '/admin/expenses',
      '/admin/transactions',
      '/admin/settlements',
      '/admin/activity',
    ]) {
      const r = await api(ep, { headers: normalHeaders });
      assert.strictEqual(r.status, 403, `Normal user calling ${ep} must return 403 Forbidden`);
    }

    // 4. Profile update cannot escalate role
    await api('/auth/profile', {
      method: 'PUT',
      headers: normalHeaders,
      body: { name: 'Normal Test User', role: 'admin' },
    });
    const checkMe = await api('/auth/me', { headers: normalHeaders });
    assert.strictEqual(checkMe.data.user.role, 'user', 'PUT /auth/profile must not escalate role');

    console.log('   ✓ Privilege escalation & RBAC guards passed');

    console.log('▶ [Admin Audit 2/5] Creating test admin & seeding test data...');
    const adminEmail = `admin_${ts}@test.com`;
    const adminHash = await bcrypt.hash(pw, 10);
    const adminDoc = await User.create({
      name: 'Audit Admin',
      email: adminEmail,
      passwordHash: adminHash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(adminDoc._id.toString());

    const adminLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: pw },
    });
    assert.strictEqual(adminLogin.status, 200, 'Admin login must return 200');
    assert.strictEqual(adminLogin.data.user.role, 'admin', 'Admin login response must include role=admin');
    const adminHeaders = { Authorization: `Bearer ${adminLogin.data.token}` };

    // Create a group, group expense, partial payment, and personal transaction
    const grpRes = await api('/groups', {
      method: 'POST',
      headers: normalHeaders,
      body: { name: `Audit Group ${ts}`, memberEmails: [adminEmail] },
    });
    assert.strictEqual(grpRes.status, 201);
    const groupId = grpRes.data.data._id;
    createdGroupIds.push(groupId);

    const expRes = await api(`/groups/${groupId}/expenses`, {
      method: 'POST',
      headers: normalHeaders,
      body: {
        title: 'Audit Dinner',
        totalAmount: 1000,
        paidBy: normalUserId,
        splitType: 'equal',
        participantIds: [normalUserId, adminDoc._id.toString()],
        date: new Date().toISOString(),
      },
    });
    assert.strictEqual(expRes.status, 201);

    const payRes = await api(`/groups/${groupId}/settlement/pay`, {
      method: 'POST',
      headers: adminHeaders,
      body: { from: adminDoc._id.toString(), to: normalUserId, amount: 200 },
    });
    assert.strictEqual(payRes.status, 200);

    const txnRes = await api('/transactions', {
      method: 'POST',
      headers: normalHeaders,
      body: {
        type: 'expense',
        amount: 350,
        category: 'Food',
        description: 'Audit Coffee',
        date: new Date().toISOString(),
      },
    });
    assert.strictEqual(txnRes.status, 201);
    createdTxnIds.push(txnRes.data.data._id);

    console.log('   ✓ Test data created');

    console.log('▶ [Admin Audit 3/5] Verifying Dashboard Stats & Analytics...');
    const statsRes = await api('/admin/dashboard/stats?months=6', { headers: adminHeaders });
    assert.strictEqual(statsRes.status, 200);
    const { kpis, charts } = statsRes.data.data;
    assert.ok(kpis.totalUsers >= 2, 'totalUsers should reflect created users');
    assert.ok(kpis.totalGroups >= 1, 'totalGroups should reflect created group');
    assert.ok(kpis.totalExpensesRecorded >= 1, 'totalExpensesRecorded >= 1');
    assert.ok(kpis.totalExpenseAmount >= 1000, 'totalExpenseAmount >= 1000');
    assert.ok(kpis.completedSettlements >= 1, 'completedSettlements >= 1');
    assert.ok(kpis.pendingSettlements >= 1, 'pendingSettlements >= 1 (₹300 remaining)');
    assert.strictEqual(charts.userGrowth.length, 6, '6-month user growth series');
    assert.strictEqual(charts.groupCreationTrends.length, 6, '6-month group creation series');
    assert.strictEqual(charts.expenseActivity.length, 6, '6-month expense activity series');
    console.log('   ✓ Dashboard Stats & Analytics passed');

    console.log('▶ [Admin Audit 4/5] Verifying Users, Groups, Expenses & Settlements APIs...');
    // Users search & security check (no passwordHash)
    const usersRes = await api(`/admin/users?search=${encodeURIComponent(userEmail)}`, { headers: adminHeaders });
    assert.strictEqual(usersRes.status, 200);
    assert.strictEqual(usersRes.data.data.length, 1);
    assert.strictEqual(usersRes.data.data[0].passwordHash, undefined, 'Must never expose passwordHash');

    const userDetailRes = await api(`/admin/users/${normalUserId}`, { headers: adminHeaders });
    assert.strictEqual(userDetailRes.status, 200);
    assert.strictEqual(userDetailRes.data.data.user.passwordHash, undefined);

    // Self-deactivation guard
    const selfDeact = await api(`/admin/users/${adminDoc._id}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { isActive: false },
    });
    assert.strictEqual(selfDeact.status, 400, 'Admin cannot deactivate own account');

    // Deactivate normal user -> blocks login & token
    const deactRes = await api(`/admin/users/${normalUserId}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { isActive: false },
    });
    assert.strictEqual(deactRes.status, 200);
    assert.strictEqual(deactRes.data.data.isActive, false);

    const blockedLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: userEmail, password: pw },
    });
    assert.strictEqual(blockedLogin.status, 403, 'Deactivated user login must return 403');

    const blockedMe = await api('/auth/me', { headers: normalHeaders });
    assert.strictEqual(blockedMe.status, 403, 'Deactivated user token must be rejected with 403');

    // Reactivate normal user
    const reactRes = await api(`/admin/users/${normalUserId}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { isActive: true },
    });
    assert.strictEqual(reactRes.status, 200);
    assert.strictEqual(reactRes.data.data.isActive, true);

    // Groups list & detail
    const groupsRes = await api(`/admin/groups?search=${encodeURIComponent(`Audit Group ${ts}`)}`, { headers: adminHeaders });
    assert.strictEqual(groupsRes.status, 200);
    assert.strictEqual(groupsRes.data.data.length, 1);
    assert.strictEqual(groupsRes.data.data[0].pendingAmount, 300, 'Remaining pending balance should be ₹300');

    const groupDetail = await api(`/admin/groups/${groupId}`, { headers: adminHeaders });
    assert.strictEqual(groupDetail.status, 200);
    assert.strictEqual(groupDetail.data.data.settlement.pendingTransactions.length, 1);
    assert.strictEqual(groupDetail.data.data.settlement.pendingTransactions[0].amount, 300);

    // Expenses & Personal Transactions
    const expList = await api(`/admin/expenses?groupId=${groupId}`, { headers: adminHeaders });
    assert.strictEqual(expList.status, 200);
    assert.strictEqual(expList.data.data.length, 1);

    const txnList = await api('/admin/transactions?category=Food&search=Audit', { headers: adminHeaders });
    assert.strictEqual(txnList.status, 200);
    assert.ok(txnList.data.data.length >= 1);

    // Settlements (pending + completed)
    const setList = await api(`/admin/settlements?groupId=${groupId}`, { headers: adminHeaders });
    assert.strictEqual(setList.status, 200);
    assert.strictEqual(setList.data.summary.completedCount, 1);
    assert.strictEqual(setList.data.summary.pendingCount, 1);
    assert.strictEqual(setList.data.summary.completedAmount, 200);
    assert.strictEqual(setList.data.summary.pendingAmount, 300);

    // Activity
    const actRes = await api('/admin/activity?limit=10', { headers: adminHeaders });
    assert.strictEqual(actRes.status, 200);
    assert.ok(actRes.data.data.length >= 1);

    console.log('   ✓ Users, Groups, Expenses & Settlements APIs passed');

    console.log('▶ [Admin Audit 5/5] Testing admin group deletion cascade...');
    const delGrp = await api(`/admin/groups/${groupId}`, { method: 'DELETE', headers: adminHeaders });
    assert.strictEqual(delGrp.status, 200);
    createdGroupIds.pop();

    const goneGrp = await api(`/admin/groups/${groupId}`, { headers: adminHeaders });
    assert.strictEqual(goneGrp.status, 404);
    console.log('   ✓ Admin group cascade delete passed');

    console.log('\n🎉 ALL ADMIN API & SECURITY ASSERTIONS PASSED!\n');
  } finally {
    // Cleanup temporary audit records
    if (createdGroupIds.length) {
      await GroupExpense.deleteMany({ groupId: { $in: createdGroupIds } });
      await GroupPayment.deleteMany({ groupId: { $in: createdGroupIds } });
      await Group.deleteMany({ _id: { $in: createdGroupIds } });
    }
    if (createdTxnIds.length) {
      await Transaction.deleteMany({ _id: { $in: createdTxnIds } });
    }
    if (createdUserIds.length) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ ADMIN AUDIT FAILED:', err);
  process.exit(1);
});
