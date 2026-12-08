// server/verifyInsights.js
// Comprehensive Automated Test Suite for AI-Based Expense Tracking, Budgets, Savings Goals & Recommendations
// Runs on an ephemeral port and cleans up only its own temporary test records.

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const assert = require('assert');
const mongoose = require('mongoose');
const app = require('./server');
const User = require('./models/User');
const Group = require('./models/Group');
const GroupExpense = require('./models/GroupExpense');
const GroupPayment = require('./models/GroupPayment');
const Transaction = require('./models/Transaction');
const Budget = require('./models/Budget');
const SavingsGoal = require('./models/SavingsGoal');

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
    return { status: res.status, data };
  }

  const ts = Date.now();
  const createdUserIds = [];
  const createdGroupIds = [];
  const createdTxnIds = [];
  const createdBudgetIds = [];
  const createdGoalIds = [];

  try {
    console.log('\n▶ [Insights Audit 1/6] Setting up isolated test users...');
    const pw = 'InsightsPass123!';
    const u1Res = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Insights User One', email: `ins1_${ts}@test.com`, password: pw, confirmPassword: pw },
    });
    assert.strictEqual(u1Res.status, 201);
    const u1Id = u1Res.data.user._id;
    const u1Headers = { Authorization: `Bearer ${u1Res.data.token}` };
    createdUserIds.push(u1Id);

    const u2Res = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Insights User Two', email: `ins2_${ts}@test.com`, password: pw, confirmPassword: pw },
    });
    assert.strictEqual(u2Res.status, 201);
    const u2Id = u2Res.data.user._id;
    const u2Headers = { Authorization: `Bearer ${u2Res.data.token}` };
    createdUserIds.push(u2Id);

    // Unauthenticated guard check
    for (const ep of [
      '/financial-insights/summary',
      '/financial-insights/categories',
      '/financial-insights/trends',
      '/financial-insights/suggestions',
      '/budgets',
      '/savings-goals',
    ]) {
      const r = await api(ep);
      assert.strictEqual(r.status, 401, `Unauthenticated ${ep} must return 401`);
    }
    console.log('   ✓ Auth guards & test users ready');

    // Use fixed past months so test dates are deterministic regardless of clock
    const prevMonth = '2026-10';
    const currMonth = '2026-11';

    console.log('▶ [Insights Audit 2/6] Seeding personal, legacy, unequal group & settlement records...');
    // Previous month (2026-10): Food ₹1000 personal + Recurring "Netflix" ₹500
    const tPrev1 = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'expense', amount: 1000, category: 'Food', description: 'Lunch', date: '2026-10-10' },
    });
    assert.strictEqual(tPrev1.status, 201);
    createdTxnIds.push(tPrev1.data.data._id);

    const tPrevRec = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'expense', amount: 500, category: 'Entertainment', description: 'Netflix Plan', date: '2026-10-15' },
    });
    assert.strictEqual(tPrevRec.status, 201);
    createdTxnIds.push(tPrevRec.data.data._id);

    // Current month (2026-11):
    // - Food personal ₹2000 (on 1st of month UTC boundary!)
    // - Legacy category 'Health' ₹400 (should normalize to 'Healthcare')
    // - Recurring "Netflix Plan" ₹500
    // - Personal Income ₹50000 (must NOT be counted as spending)
    const tCurr1 = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'expense', amount: 2000, category: 'Food', description: 'Groceries & Dining', date: '2026-11-01' },
    });
    assert.strictEqual(tCurr1.status, 201);
    createdTxnIds.push(tCurr1.data.data._id);

    const tCurrLegacy = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'expense', amount: 400, category: 'Health', description: 'Pharmacy', date: '2026-11-12' },
    });
    assert.strictEqual(tCurrLegacy.status, 201);
    createdTxnIds.push(tCurrLegacy.data.data._id);

    const tCurrRec = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'expense', amount: 500, category: 'Entertainment', description: 'Netflix Plan', date: '2026-11-15' },
    });
    assert.strictEqual(tCurrRec.status, 201);
    createdTxnIds.push(tCurrRec.data.data._id);

    const tCurrIncome = await api('/transactions', {
      method: 'POST',
      headers: u1Headers,
      body: { type: 'income', amount: 50000, category: 'Salary', description: 'Monthly Salary', date: '2026-11-05' },
    });
    assert.strictEqual(tCurrIncome.status, 201);
    createdTxnIds.push(tCurrIncome.data.data._id);

    // Group + Unequal Split + Legacy GroupExpense (no category) + Settlement Payment
    const gRes = await api('/groups', {
      method: 'POST',
      headers: u1Headers,
      body: { name: `Insights Trip ${ts}`, memberEmails: [`ins2_${ts}@test.com`] },
    });
    assert.strictEqual(gRes.status, 201);
    const groupId = gRes.data.data._id;
    createdGroupIds.push(groupId);

    // Unequal split: User 1 pays ₹3000 (Food), User 1's share = ₹1000, User 2's share = ₹2000
    const ge1 = await api(`/groups/${groupId}/expenses`, {
      method: 'POST',
      headers: u1Headers,
      body: {
        title: 'Team Dinner',
        category: 'Food',
        totalAmount: 3000,
        paidBy: u1Id,
        splitType: 'custom',
        memberIds: [u1Id, u2Id],
        customShares: { [u1Id]: 1000, [u2Id]: 2000 },
        date: '2026-11-18',
      },
    });
    assert.strictEqual(ge1.status, 201);
    assert.strictEqual(ge1.data.data.category, 'Food');

    // Backward-compatibility check: GroupExpense created WITHOUT category defaults to 'Other'
    // User 2 pays ₹600 equal split -> User 1's share = ₹300 (Other)
    const ge2 = await api(`/groups/${groupId}/expenses`, {
      method: 'POST',
      headers: u2Headers,
      body: {
        title: 'Cab Ride',
        totalAmount: 600,
        paidBy: u2Id,
        splitType: 'equal',
        memberIds: [u1Id, u2Id],
        date: '2026-11-20',
      },
    });
    assert.strictEqual(ge2.status, 201);
    assert.strictEqual(ge2.data.data.category, 'Other', 'Omitted group category must default to Other');

    // Record settlement payment of ₹1000 from User 2 -> User 1 (must NOT count as expense!)
    const payRes = await api(`/groups/${groupId}/settlement/pay`, {
      method: 'POST',
      headers: u2Headers,
      body: { from: u2Id, to: u1Id, amount: 1000 },
    });
    assert.strictEqual(payRes.status, 200);

    console.log('   ✓ Test transactions, unequal group expenses & settlement recorded');

    console.log('▶ [Insights Audit 3/6] Verifying Monthly Calculations, Splits & Categories...');
    const sumRes = await api(`/financial-insights/summary?month=${currMonth}`, { headers: u1Headers });
    assert.strictEqual(sumRes.status, 200);
    const { summary } = sumRes.data.data;

    // Personal spending in 2026-11: 2000 (Food) + 400 (Health->Healthcare) + 500 (Entertainment) = 2900
    assert.strictEqual(summary.personalSpending, 2900, 'Personal spending must equal 2900 (income excluded)');
    // Group share in 2026-11: 1000 (Team Dinner share, NOT 3000 paid!) + 300 (Cab Ride) = 1300
    assert.strictEqual(summary.groupShareSpending, 1300, 'Allocated group share must equal 1300');
    assert.strictEqual(summary.groupPaidOutOfPocket, 3000, 'Paid out of pocket tracked separately as 3000');
    assert.strictEqual(summary.combinedSpending, 4200, 'Combined spending = 2900 + 1300 = 4200 (settlements excluded)');
    assert.strictEqual(summary.previousMonthSpending, 1500, 'Previous month (2026-10) = 1000 + 500 = 1500');
    assert.strictEqual(summary.percentageChange, 180, 'MoM % change = ((4200 - 1500) / 1500) * 100 = 180%');
    assert.strictEqual(summary.highestCategory.category, 'Food', 'Highest category must be Food');
    assert.strictEqual(summary.highestCategory.totalAmount, 3000, 'Food combined = 2000 personal + 1000 group share');

    // User 2 check: User 2 had 0 personal spend, paid ₹600 out of pocket, allocated shares = 2000 + 300 = 2300
    const u2SumRes = await api(`/financial-insights/summary?month=${currMonth}`, { headers: u2Headers });
    assert.strictEqual(u2SumRes.data.data.summary.personalSpending, 0);
    assert.strictEqual(u2SumRes.data.data.summary.groupShareSpending, 2300);
    assert.strictEqual(u2SumRes.data.data.summary.combinedSpending, 2300);

    // Category normalization & breakdown check
    const catRes = await api(`/financial-insights/categories?month=${currMonth}`, { headers: u1Headers });
    assert.strictEqual(catRes.status, 200);
    const cats = catRes.data.data.categories;
    const foodCat = cats.find((c) => c.category === 'Food');
    const healthCat = cats.find((c) => c.category === 'Healthcare');
    const otherCat = cats.find((c) => c.category === 'Other');
    assert.strictEqual(foodCat.personalAmount, 2000);
    assert.strictEqual(foodCat.groupShareAmount, 1000);
    assert.strictEqual(foodCat.totalAmount, 3000);
    assert.strictEqual(foodCat.previousMonthAmount, 1000);
    assert.strictEqual(foodCat.percentageChange, 200);
    assert.strictEqual(healthCat.totalAmount, 400, 'Legacy Health should normalize to Healthcare');
    assert.strictEqual(otherCat.totalAmount, 300, 'Group expense without category should be Other');

    // Trends check
    const trendRes = await api(`/financial-insights/trends?month=${currMonth}&months=6`, { headers: u1Headers });
    assert.strictEqual(trendRes.status, 200);
    assert.strictEqual(trendRes.data.data.trends.length, 6);

    console.log('   ✓ Monthly calculations, unequal splits, category normalization & duplicate prevention passed');

    console.log('▶ [Insights Audit 4/6] Verifying Budgets & Isolation...');
    // Food budget: ₹2500 (spent ₹3000 -> exceeded by ₹500!)
    const bFood = await api('/budgets', {
      method: 'POST',
      headers: u1Headers,
      body: { month: currMonth, category: 'Food', limitAmount: 2500 },
    });
    assert.strictEqual(bFood.status, 201);
    createdBudgetIds.push(bFood.data.data._id);
    assert.strictEqual(bFood.data.data.status, 'exceeded');
    assert.strictEqual(bFood.data.data.overspentAmount, 500);

    // Overall budget: ₹5000 (spent ₹4200 -> 84% -> warning!)
    const bOverall = await api('/budgets', {
      method: 'POST',
      headers: u1Headers,
      body: { month: currMonth, category: 'Overall', limitAmount: 5000, alertThreshold: 80 },
    });
    assert.strictEqual(bOverall.status, 201);
    createdBudgetIds.push(bOverall.data.data._id);
    assert.strictEqual(bOverall.data.data.status, 'warning');
    assert.strictEqual(bOverall.data.data.percentageUsed, 84);
    assert.strictEqual(bOverall.data.data.remainingAmount, 800);

    // Duplicate budget -> 409
    const bDup = await api('/budgets', {
      method: 'POST',
      headers: u1Headers,
      body: { month: currMonth, category: 'Food', limitAmount: 4000 },
    });
    assert.strictEqual(bDup.status, 409);

    // Edit budget
    const bEdit = await api(`/budgets/${bFood.data.data._id}`, {
      method: 'PATCH',
      headers: u1Headers,
      body: { limitAmount: 2600 },
    });
    assert.strictEqual(bEdit.status, 200);
    assert.strictEqual(bEdit.data.data.overspentAmount, 400);

    // Tenant isolation: User 2 cannot edit or delete User 1's budget
    const bCrossPatch = await api(`/budgets/${bFood.data.data._id}`, {
      method: 'PATCH',
      headers: u2Headers,
      body: { limitAmount: 99999 },
    });
    assert.strictEqual(bCrossPatch.status, 403);

    const bCrossDel = await api(`/budgets/${bFood.data.data._id}`, {
      method: 'DELETE',
      headers: u2Headers,
    });
    assert.strictEqual(bCrossDel.status, 403);

    console.log('   ✓ Budgets CRUD, warning/exceeded logic & isolation passed');

    console.log('▶ [Insights Audit 5/6] Verifying Savings Goals & Isolation...');
    const futureDate = new Date();
    futureDate.setUTCMonth(futureDate.getUTCMonth() + 6);
    const goalRes = await api('/savings-goals', {
      method: 'POST',
      headers: u1Headers,
      body: {
        name: 'New Laptop',
        targetAmount: 60000,
        targetDate: futureDate.toISOString().split('T')[0],
        initialSavedAmount: 10000,
      },
    });
    assert.strictEqual(goalRes.status, 201);
    const goalId = goalRes.data.data._id;
    createdGoalIds.push(goalId);
    assert.strictEqual(goalRes.data.data.savedAmount, 10000);
    assert.strictEqual(goalRes.data.data.remainingAmount, 50000);

    // Add contribution ₹5000 -> saved = 15000, remaining = 45000, progress = 25%
    const contribRes = await api(`/savings-goals/${goalId}/contributions`, {
      method: 'POST',
      headers: u1Headers,
      body: { amount: 5000, note: 'Bonus saved' },
    });
    assert.strictEqual(contribRes.status, 201);
    assert.strictEqual(contribRes.data.data.savedAmount, 15000);
    assert.strictEqual(contribRes.data.data.remainingAmount, 45000);
    assert.strictEqual(contribRes.data.data.progressPercentage, 25);
    assert.ok(contribRes.data.data.suggestedMonthlyContribution > 0);

    // Tenant isolation on savings goals
    const gCrossPatch = await api(`/savings-goals/${goalId}`, {
      method: 'PATCH',
      headers: u2Headers,
      body: { name: 'Hacked Goal' },
    });
    assert.strictEqual(gCrossPatch.status, 403);

    const gCrossContrib = await api(`/savings-goals/${goalId}/contributions`, {
      method: 'POST',
      headers: u2Headers,
      body: { amount: 100 },
    });
    assert.strictEqual(gCrossContrib.status, 403);

    const gCrossDel = await api(`/savings-goals/${goalId}`, {
      method: 'DELETE',
      headers: u2Headers,
    });
    assert.strictEqual(gCrossDel.status, 403);

    console.log('   ✓ Savings Goals CRUD, deposits, suggested pace & isolation passed');

    console.log('▶ [Insights Audit 6/6] Verifying Personalized Recommendation Engine...');
    const sugRes = await api(`/financial-insights/suggestions?month=${currMonth}`, { headers: u1Headers });
    assert.strictEqual(sugRes.status, 200);
    const suggestions = sugRes.data.data.suggestions;
    assert.ok(suggestions.length >= 4, 'Should generate multiple real data-driven suggestions');

    const types = new Set(suggestions.map((s) => s.type));
    assert.ok(types.has('budget_exceeded'), 'Must include Food budget exceeded suggestion');
    assert.ok(types.has('budget_warning'), 'Must include Overall budget warning suggestion');
    assert.ok(types.has('month_over_month_increase'), 'Must include Food MoM spike suggestion');
    assert.ok(types.has('recurring_pattern'), 'Must detect recurring Netflix Plan across 2 months');
    assert.ok(types.has('savings_goal_status'), 'Must include New Laptop savings goal pace');

    // User 2 with no goals/budgets/history in prior month should NOT see User 1's suggestions
    const u2SugRes = await api(`/financial-insights/suggestions?month=${currMonth}`, { headers: u2Headers });
    const u2HasLaptop = u2SugRes.data.data.suggestions.some((s) => s.message.includes('New Laptop'));
    assert.strictEqual(u2HasLaptop, false, 'User 2 suggestions must never leak User 1 goals');

    // Delete budget & goal cleanly via API
    const delB = await api(`/budgets/${bFood.data.data._id}`, { method: 'DELETE', headers: u1Headers });
    assert.strictEqual(delB.status, 200);
    const delG = await api(`/savings-goals/${goalId}`, { method: 'DELETE', headers: u1Headers });
    assert.strictEqual(delG.status, 200);

    console.log('   ✓ Personalized Recommendation Engine passed');
    console.log('\n🎉 ALL FINANCIAL INSIGHTS, BUDGETS, GOALS & SECURITY ASSERTIONS PASSED!\n');
  } finally {
    if (createdGoalIds.length) await SavingsGoal.deleteMany({ _id: { $in: createdGoalIds } });
    if (createdBudgetIds.length) await Budget.deleteMany({ _id: { $in: createdBudgetIds } });
    if (createdGroupIds.length) {
      await GroupExpense.deleteMany({ groupId: { $in: createdGroupIds } });
      await GroupPayment.deleteMany({ groupId: { $in: createdGroupIds } });
      await Group.deleteMany({ _id: { $in: createdGroupIds } });
    }
    if (createdTxnIds.length) await Transaction.deleteMany({ _id: { $in: createdTxnIds } });
    if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ INSIGHTS AUDIT FAILED:', err);
  process.exit(1);
});
