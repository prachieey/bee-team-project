// server/verifyEmailVerification.js
// End-to-End Automated Verification Suite for SettleUp Email Verification
// Uses a real local TCP SMTP server + Express app + MongoDB and cleans up test records.

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const assert = require('assert');
const net = require('net');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('./models/User');

// Lightweight RFC-compliant local SMTP server for real Nodemailer end-to-end testing
function startMockSmtpServer() {
  const sentMessages = [];
  let failAuth = false;
  let failData = false;

  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    let buffer = '';
    let inData = false;
    let dataBuffer = '';
    let authStage = 0;
    let currentEnvelope = { from: '', to: [] };

    const sendLine = (line) => socket.write(`${line}\r\n`);
    sendLine('220 localhost ESMTP SettleUpTestSMTP');

    socket.on('data', (chunk) => {
      buffer += chunk;

      while (true) {
        if (inData) {
          const endIdx = buffer.indexOf('\r\n.\r\n');
          if (endIdx === -1) {
            break;
          }
          dataBuffer += buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;

          if (failData) {
            sendLine('451 Requested action aborted: simulated SMTP failure');
          } else {
            sentMessages.push({
              from: currentEnvelope.from,
              to: [...currentEnvelope.to],
              raw: dataBuffer,
            });
            sendLine('250 2.0.0 Ok: queued');
          }
          dataBuffer = '';
          continue;
        }

        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd === -1) break;

        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const upper = line.toUpperCase();

        if (authStage === 1) {
          authStage = 2;
          sendLine('334 UGFzc3dvcmQ6'); // Password:
          continue;
        }
        if (authStage === 2) {
          authStage = 0;
          if (failAuth) {
            sendLine('535 5.7.8 Authentication credentials invalid');
          } else {
            sendLine('235 2.7.0 Authentication successful');
          }
          continue;
        }

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          sendLine('250-localhost');
          sendLine('250 AUTH PLAIN LOGIN');
        } else if (upper.startsWith('AUTH PLAIN')) {
          if (failAuth) {
            sendLine('535 5.7.8 Authentication credentials invalid');
          } else {
            sendLine('235 2.7.0 Authentication successful');
          }
        } else if (upper.startsWith('AUTH LOGIN')) {
          authStage = 1;
          sendLine('334 VXNlcm5hbWU6'); // Username:
        } else if (upper.startsWith('MAIL FROM:')) {
          currentEnvelope = { from: line.slice(10).trim(), to: [] };
          sendLine('250 2.1.0 Ok');
        } else if (upper.startsWith('RCPT TO:')) {
          currentEnvelope.to.push(line.slice(8).trim());
          sendLine('250 2.1.5 Ok');
        } else if (upper === 'DATA') {
          inData = true;
          dataBuffer = '';
          sendLine('354 End data with <CR><LF>.<CR><LF>');
        } else if (upper === 'QUIT') {
          sendLine('221 2.0.0 Bye');
          socket.end();
        } else if (upper === 'NOOP') {
          sendLine('250 2.0.0 Ok');
        } else {
          sendLine('502 Command not implemented');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        port,
        sentMessages,
        setFailAuth: (val) => { failAuth = val; },
        setFailData: (val) => { failData = val; },
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

function decodeQuotedPrintable(raw) {
  return raw
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractTokenFromEmail(rawEmail) {
  const decoded = decodeQuotedPrintable(rawEmail);
  const match = decoded.match(/\/verify-email\?token=([a-f0-9]+)/i);
  return match ? match[1] : null;
}

async function run() {
  const smtp = await startMockSmtpServer();

  // Configure env before requiring app/services
  process.env.NODE_ENV = 'test';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(smtp.port);
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'test-smtp-user';
  process.env.SMTP_PASS = 'test-smtp-pass';
  process.env.EMAIL_FROM = 'SettleUp <no-reply@settleup.test>';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';

  const connectDB = require('./config/db');
  const app = require('./server');
  const { getSmtpConfig, verifyEmailConnection } = require('./services/emailService');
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
  const failEmail = `smtp_fail_${ts}@example.com`;
  const legacyEmail = `legacy_user_${ts}@example.com`;
  const password = 'StrongPassword123!';
  const createdEmails = [testEmail, failEmail, legacyEmail];

  try {
    console.log('\n▶ [Email Verification Audit] Starting tests...');

    // 1. Verify SMTP connection check passes
    const smtpOk = await verifyEmailConnection();
    assert.strictEqual(smtpOk, true, 'verifyEmailConnection() should succeed against test SMTP server');

    // 2. New user signs up -> user created (unverified), email delivered, no JWT issued
    const signupRes = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'Verify Test User', email: testEmail, password, confirmPassword: password },
    });
    assert.strictEqual(signupRes.status, 201, `Signup should return 201, got ${signupRes.status}: ${JSON.stringify(signupRes.data)}`);
    assert.strictEqual(signupRes.data.success, true);
    assert.strictEqual(signupRes.data.token, undefined, 'Signup must NOT issue a JWT token');
    assert.ok(!signupRes.cookie || !signupRes.cookie.includes('token='), 'Signup must NOT set auth cookie');
    assert.strictEqual(signupRes.data.user.isVerified, false);

    assert.strictEqual(smtp.sentMessages.length, 1, 'Exactly 1 verification email must be sent');
    const firstEmailRaw = smtp.sentMessages[0].raw;
    const decodedFirstEmail = decodeQuotedPrintable(firstEmailRaw);
    assert.ok(decodedFirstEmail.includes('SettleUp'), 'Email must include SettleUp branding');
    assert.ok(decodedFirstEmail.includes('Verify Email Address'), 'Email must include CTA button text');
    assert.ok(decodedFirstEmail.includes('http://localhost:5173/verify-email?token='), 'Email must include verification URL');
    assert.ok(decodedFirstEmail.includes('24 hours'), 'Email must include expiry details');

    const token1 = extractTokenFromEmail(firstEmailRaw);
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

    // 5. Unverified user cannot access protected APIs even with a forged/prior JWT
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
    assert.strictEqual(smtp.sentMessages.length, 2, 'Resend must send a second verification email');
    const token2 = extractTokenFromEmail(smtp.sentMessages[1].raw);
    assert.ok(token2 && token2 !== token1, 'Resend must issue a fresh token');

    const resendNonExistent = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: `nobody_${ts}@example.com` },
    });
    assert.strictEqual(resendNonExistent.status, 202);
    assert.strictEqual(resendNonExistent.data.message, resendRes.data.message, 'Resend must not leak account existence');
    assert.strictEqual(smtp.sentMessages.length, 2, 'No email sent for non-existent user');

    // Previous token1 should now be invalid because token2 replaced it
    const staleVerify = await api(`/auth/verify-email/${encodeURIComponent(token1)}`);
    assert.strictEqual(staleVerify.status, 400, 'Replaced token must be rejected');

    // 7. Expired token test (simulate expired timestamp in DB, verify rejection, then restore)
    await User.updateOne(
      { _id: dbUserBefore._id },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() - 60000) } }
    );
    const expiredVerify = await api(`/auth/verify-email/${encodeURIComponent(token2)}`);
    assert.strictEqual(expiredVerify.status, 400, 'Expired token must be rejected');
    assert.strictEqual(expiredVerify.data.code, 'TOKEN_EXPIRED');

    // Request a fresh token after expiry
    const resendAfterExpiry = await api('/auth/resend-verification', {
      method: 'POST',
      body: { email: testEmail },
    });
    assert.strictEqual(resendAfterExpiry.status, 202);
    assert.strictEqual(smtp.sentMessages.length, 3);
    const token3 = extractTokenFromEmail(smtp.sentMessages[2].raw);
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

    // 9. Reused token must be rejected (single-use)
    const reuseRes = await api(`/auth/verify-email/${encodeURIComponent(token3)}`);
    assert.strictEqual(reuseRes.status, 400, 'Reused token must be rejected');

    // 10. Invalid token must be rejected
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

    // 12. Existing legacy verified user (emailVerifiedAt set, isVerified not explicitly set) can still log in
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

    // 13. SMTP failure during signup rolls back user and returns 503, then retry succeeds
    smtp.setFailData(true);
    const failedSignup = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'SMTP Fail User', email: failEmail, password, confirmPassword: password },
    });
    assert.strictEqual(failedSignup.status, 503, 'SMTP failure during signup must return 503');
    assert.strictEqual(failedSignup.data.success, false);
    const orphanedUser = await User.findOne({ email: failEmail });
    assert.strictEqual(orphanedUser, null, 'Failed SMTP signup must NOT leave orphaned user in MongoDB');

    smtp.setFailData(false);
    const retrySignup = await api('/auth/signup', {
      method: 'POST',
      body: { name: 'SMTP Fail User', email: failEmail, password, confirmPassword: password },
    });
    assert.strictEqual(retrySignup.status, 201, 'Retry signup after SMTP recovery must succeed without 409');

    // 14. Production FRONTEND_URL check
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFrontendUrl = process.env.FRONTEND_URL;
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://settleup-app.vercel.app/';
    const prodUrl = buildVerificationUrl('abc123');
    assert.strictEqual(prodUrl, 'https://settleup-app.vercel.app/verify-email?token=abc123');
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.CLIENT_ORIGIN = '';
    assert.throws(() => buildVerificationUrl('abc123'), /invalid/i, 'Production must reject http://localhost');
    process.env.NODE_ENV = prevNodeEnv;
    process.env.FRONTEND_URL = prevFrontendUrl;

    // 15. Gmail SMTP config & EMAIL_FROM formatting check
    const prevSmtpHost = process.env.SMTP_HOST;
    const prevSmtpPort = process.env.SMTP_PORT;
    const prevSmtpSecure = process.env.SMTP_SECURE;
    const prevEmailFrom = process.env.EMAIL_FROM;
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.EMAIL_FROM = 'SettleUp settleup.team@gmail.com';
    const gmailCfg = getSmtpConfig();
    assert.strictEqual(gmailCfg.host, 'smtp.gmail.com');
    assert.strictEqual(gmailCfg.port, 587);
    assert.strictEqual(gmailCfg.secure, false);
    assert.strictEqual(gmailCfg.from, 'SettleUp <settleup.team@gmail.com>');
    process.env.SMTP_HOST = prevSmtpHost;
    process.env.SMTP_PORT = prevSmtpPort;
    process.env.SMTP_SECURE = prevSmtpSecure;
    process.env.EMAIL_FROM = prevEmailFrom;

    console.log('   ✓ All 15 email verification & Gmail SMTP assertions passed!');
  } finally {
    await User.deleteMany({ email: { $in: createdEmails } });
    await new Promise((resolve) => httpServer.close(resolve));
    await smtp.close();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

run().catch((err) => {
  console.error('\n❌ EMAIL VERIFICATION AUDIT FAILED:', err);
  process.exit(1);
});
