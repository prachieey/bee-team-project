// server/verifyEmailVerification.js
// End-to-End Automated Verification Suite for SettleUp Email Verification (Resend API)
// Intercepts https://api.resend.com/emails via global.fetch while exercising the real Resend SDK, Express app, and MongoDB.

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const assert = require('assert');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('./models/User');

function setupResendFetchStub() {
  const originalFetch = global.fetch;
  const sentEmails = [];
  let failNextWith = null;

  global.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.startsWith('https://api.resend.com/')) {
      const headers = init.headers instanceof Headers
        ? Object.fromEntries(init.headers.entries())
        : (init.headers || {});
      const authHeader = headers.authorization || headers.Authorization || '';
      const rawBody = typeof init.body === 'string' ? init.body : '';
      const payload = rawBody ? JSON.parse(rawBody) : {};

      if (failNextWith) {
        const failure = failNextWith;
        return new Response(
          JSON.stringify({
            name: failure.name || 'validation_error',
            message: failure.message || 'Simulated Resend API error',
            statusCode: failure.status || 422,
          }),
          {
            status: failure.status || 422,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      const id = `email_test_${sentEmails.length + 1}`;
      sentEmails.push({
        url,
        authHeader,
        payload,
      });

      return new Response(JSON.stringify({ id }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return originalFetch(input, init);
  };

  return {
    sentEmails,
    setFailure: (errConfig) => { failNextWith = errConfig; },
    restore: () => { global.fetch = originalFetch; },
  };
}

function extractTokenFromEmail(emailPayload) {
  const source = `${emailPayload?.text || ''}\n${emailPayload?.html || ''}`;
  const match = source.match(/\/verify-email\?token=([a-f0-9]+)/i);
  return match ? match[1] : null;
}

async function run() {
  const resendStub = setupResendFetchStub();

  // Configure deterministic test env before loading app/services
  process.env.NODE_ENV = 'test';
  process.env.RESEND_API_KEY = 're_test_dummy_key_123456';
  process.env.EMAIL_FROM = 'SettleUp <no-reply@settleup.test>';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';

  const connectDB = require('./config/db');
  const app = require('./server');
  const { getEmailConfig, getResendClient } = require('./services/emailService');
  const { buildVerificationUrl } = require('./controllers/authController');

  await connectDB();

  const httpServer = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = httpServer.address().port;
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
  const testEmail = `verify_user_${ts}@example.com`;
  const failEmail = `resend_fail_${ts}@example.com`;
  const legacyEmail = `legacy_user_${ts}@example.com`;
  const password = 'StrongPassword123!';
  const createdEmails = [testEmail, failEmail, legacyEmail];

  try {
    console.log('\n▶ [Resend Email Verification Audit] Starting tests...');

    // 1. Resend client initializes and config validation enforces RESEND_API_KEY and EMAIL_FROM
    const { client, config } = getResendClient();
    assert.ok(client && typeof client.emails?.send === 'function', 'Resend client must initialize');
    assert.strictEqual(config.from, 'SettleUp <no-reply@settleup.test>');

    const savedKey = process.env.RESEND_API_KEY;
    const savedFrom = process.env.EMAIL_FROM;
    delete process.env.RESEND_API_KEY;
    assert.throws(() => getEmailConfig(), /RESEND_API_KEY/, 'Missing RESEND_API_KEY must throw');
    process.env.RESEND_API_KEY = savedKey;
    delete process.env.EMAIL_FROM;
    assert.throws(() => getEmailConfig(), /EMAIL_FROM/, 'Missing EMAIL_FROM must throw');
    process.env.EMAIL_FROM = 'SettleUp verify@settleup.test';
    assert.strictEqual(getEmailConfig().from, 'SettleUp <verify@settleup.test>');
    process.env.EMAIL_FROM = savedFrom;

    // 2. New user signs up -> user created (unverified), Resend API called, no JWT issued
    const signupRes = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Verify Test User', email: testEmail, password, confirmPassword: password },
    });
    assert.strictEqual(signupRes.status, 201, `Signup should return 201, got ${signupRes.status}: ${JSON.stringify(signupRes.data)}`);
    assert.strictEqual(signupRes.data.success, true);
    assert.strictEqual(signupRes.data.token, undefined, 'Signup must NOT issue a JWT token');
    assert.ok(!signupRes.cookie || !signupRes.cookie.includes('token='), 'Signup must NOT set auth cookie');
    assert.strictEqual(signupRes.data.user.isVerified, false);

    assert.strictEqual(resendStub.sentEmails.length, 1, 'Exactly 1 Resend API email request must be sent');
    const firstCall = resendStub.sentEmails[0];
    assert.strictEqual(firstCall.url, 'https://api.resend.com/emails');
    assert.strictEqual(firstCall.authHeader, `Bearer ${savedKey}`);
    assert.strictEqual(firstCall.payload.from, 'SettleUp <no-reply@settleup.test>');
    assert.deepStrictEqual(firstCall.payload.to, testEmail);
    assert.ok(firstCall.payload.html.includes('SettleUp'), 'Email must include SettleUp branding');
    assert.ok(firstCall.payload.html.includes('Verify Email Address'), 'Email must include CTA button');
    assert.ok(firstCall.payload.html.includes('http://localhost:5173/verify-email?token='), 'Email must include frontend verification URL');
    assert.ok(firstCall.payload.html.includes('24 hours'), 'Email must include expiry details');

    const token1 = extractTokenFromEmail(firstCall.payload);
    assert.ok(token1 && token1.length >= 32, 'Email must contain cryptographically secure verification token');

    // Verify only hashed token is stored in MongoDB (never raw token)
    const dbUserBefore = await User.findOne({ email: testEmail })
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt');
    assert.ok(dbUserBefore, 'User must exist in MongoDB');
    assert.strictEqual(dbUserBefore.isVerified, false);
    assert.strictEqual(dbUserBefore.emailVerifiedAt, null);
    assert.ok(dbUserBefore.emailVerificationTokenHash, 'Hashed token must be stored');
    assert.notStrictEqual(dbUserBefore.emailVerificationTokenHash, token1, 'Raw token must NOT be stored');
    assert.ok(dbUserBefore.emailVerificationExpiresAt > new Date(), 'Expiry must be in the future');

    // 3. Duplicate signup with unverified email returns 409 and does not create duplicate
    const dupRes = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Verify Test User', email: testEmail, password, confirmPassword: password },
    });
    assert.strictEqual(dupRes.status, 409, 'Duplicate unverified signup must return 409');
    assert.strictEqual(dupRes.data.code, 'EMAIL_EXISTS_UNVERIFIED');

    // 4. Unverified user cannot log in
    const unverifiedLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: testEmail, password },
    });
    assert.strictEqual(unverifiedLogin.status, 403, 'Unverified login must return 403');
    assert.strictEqual(unverifiedLogin.data.message, 'Please verify your email address before logging in.');

    // 5. Unverified user cannot access protected APIs
    const forgedToken = jwt.sign({ id: dbUserBefore._id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const protectedRes = await api('/auth/me', {
      headers: { Authorization: `Bearer ${forgedToken}` },
    });
    assert.strictEqual(protectedRes.status, 403, 'Protected API must block unverified users');

    // 6. Resend verification sends new email and returns generic 202 (anti-enumeration)
    const resendRes = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: testEmail },
    });
    assert.strictEqual(resendRes.status, 202);
    assert.strictEqual(resendStub.sentEmails.length, 2, 'Resend must send a second verification email');
    const token2 = extractTokenFromEmail(resendStub.sentEmails[1].payload);
    assert.ok(token2 && token2 !== token1, 'Resend must issue a fresh token');

    const resendNonExistent = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: `nobody_${ts}@example.com` },
    });
    assert.strictEqual(resendNonExistent.status, 202);
    assert.strictEqual(resendNonExistent.data.message, resendRes.data.message, 'Resend must not leak account existence');
    assert.strictEqual(resendStub.sentEmails.length, 2, 'No email sent for non-existent user');

    // Replaced token1 should now be invalid
    const staleVerify = await api(`/auth/verify-email/${encodeURIComponent(token1)}`);
    assert.strictEqual(staleVerify.status, 400, 'Replaced token must be rejected');

    // 7. Expired token rejection
    await User.updateOne(
      { _id: dbUserBefore._id },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() - 60000) } }
    );
    const expiredVerify = await api(`/auth/verify-email/${encodeURIComponent(token2)}`);
    assert.strictEqual(expiredVerify.status, 400, 'Expired token must be rejected');
    assert.strictEqual(expiredVerify.data.code, 'TOKEN_EXPIRED');

    // Request fresh token after expiry
    const resendAfterExpiry = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: testEmail },
    });
    assert.strictEqual(resendAfterExpiry.status, 202);
    assert.strictEqual(resendStub.sentEmails.length, 3);
    const token3 = extractTokenFromEmail(resendStub.sentEmails[2].payload);
    assert.ok(token3);

    // 8. Successful verification via GET /api/auth/verify-email/:token
    const verifyRes = await api(`/auth/verify-email/${encodeURIComponent(token3)}`);
    assert.strictEqual(verifyRes.status, 200, 'Valid verification link must return 200');
    assert.strictEqual(verifyRes.data.success, true);

    const dbUserAfter = await User.findOne({ email: testEmail })
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt +emailVerificationSentAt')
      .lean();
    assert.strictEqual(dbUserAfter.isVerified, true, 'User must be marked isVerified: true');
    assert.ok(dbUserAfter.emailVerifiedAt instanceof Date, 'emailVerifiedAt must be set');
    assert.strictEqual(dbUserAfter.emailVerificationTokenHash, undefined, 'Token hash must be cleared');
    assert.strictEqual(dbUserAfter.emailVerificationExpiresAt, undefined, 'Token expiry must be cleared');

    // 9. Already-verified account behavior: reused token rejected, resend does not send email, login succeeds
    const reuseRes = await api(`/auth/verify-email/${encodeURIComponent(token3)}`);
    assert.strictEqual(reuseRes.status, 400, 'Reused token must be rejected');

    const resendVerified = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: testEmail },
    });
    assert.strictEqual(resendVerified.status, 202);
    assert.strictEqual(resendStub.sentEmails.length, 3, 'Verified user must not trigger another email');

    // 10. Invalid token rejected
    const invalidRes = await api('/auth/verify-email/invalid-nonexistent-token-123');
    assert.strictEqual(invalidRes.status, 400, 'Invalid token must be rejected');

    // 11. Verified user logs in successfully and accesses protected endpoint
    const loginRes = await api('/auth/login', {
      method: 'POST',
      body: { email: testEmail, password },
    });
    assert.strictEqual(loginRes.status, 200, 'Verified user login must succeed');
    assert.ok(loginRes.data.token, 'Verified login must issue JWT token');
    assert.strictEqual(loginRes.data.user.isVerified, true);

    const meRes = await api('/auth/me', {
      headers: { Authorization: `Bearer ${loginRes.data.token}` },
    });
    assert.strictEqual(meRes.status, 200, 'Verified user must access GET /api/auth/me');

    // 12. Existing legacy verified user can still log in
    const legacyHash = await bcrypt.hash(password, 10);
    await User.collection.insertOne({
      name: 'Legacy Verified User',
      email: legacyEmail,
      passwordHash: legacyHash,
      role: 'user',
      isActive: true,
      emailVerifiedAt: new Date('2025-01-01T00:00:00Z'),
      createdAt: new Date('2025-01-01T00:00:00Z'),
      updatedAt: new Date('2025-01-01T00:00:00Z'),
    });
    const legacyLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: legacyEmail, password },
    });
    assert.strictEqual(legacyLogin.status, 200, 'Legacy verified user must still be able to log in');

    // 13. Resend API failure during signup rolls back user and returns 503, then retry succeeds
    resendStub.setFailure({ status: 403, name: 'validation_error', message: 'Domain not verified for sender' });
    const failedSignup = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Resend Fail User', email: failEmail, password, confirmPassword: password },
    });
    assert.strictEqual(failedSignup.status, 503, 'Resend API failure during signup must return 503');
    assert.strictEqual(failedSignup.data.success, false);
    const orphanedUser = await User.findOne({ email: failEmail });
    assert.strictEqual(orphanedUser, null, 'Failed Resend signup must NOT leave orphaned user in MongoDB');

    resendStub.setFailure(null);
    const retrySignup = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Resend Fail User', email: failEmail, password, confirmPassword: password },
    });
    assert.strictEqual(retrySignup.status, 201, 'Retry signup after Resend recovery must succeed without 409');

    // 14. Production FRONTEND_URL validation
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFrontendUrl = process.env.FRONTEND_URL;
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://settleup-ten.vercel.app/';
    const prodUrl = buildVerificationUrl('abc123');
    assert.strictEqual(prodUrl, 'https://settleup-ten.vercel.app/verify-email?token=abc123');
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.CLIENT_ORIGIN = '';
    assert.throws(() => buildVerificationUrl('abc123'), /invalid/i, 'Production must reject http://localhost');
    process.env.NODE_ENV = prevNodeEnv;
    process.env.FRONTEND_URL = prevFrontendUrl;

    console.log('   ✓ All 14 Resend email verification end-to-end assertions passed!');
  } finally {
    resendStub.restore();
    await User.deleteMany({ email: { $in: createdEmails } });
    await new Promise((resolve) => httpServer.close(resolve));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

run().catch((err) => {
  console.error('\n❌ RESEND EMAIL VERIFICATION AUDIT FAILED:', err);
  process.exit(1);
});
