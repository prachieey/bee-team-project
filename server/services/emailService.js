// Reusable email service for SettleUp notifications.
// SMTP configuration is validated only when an email operation is requested.

const nodemailer = require('nodemailer');

let transporter;

const REQUIRED_CONFIG = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'];

const getSafeConfigError = (missing) => {
  if (missing.length > 0) {
    return new Error(`Email service configuration is incomplete. Missing: ${missing.join(', ')}.`);
  }

  return new Error('Email service configuration is invalid.');
};

const parseSecure = (value) => {
  if (value === undefined || value === '') return false;
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  throw getSafeConfigError([]);
};

const getSmtpConfig = () => {
  const missing = REQUIRED_CONFIG.filter((key) => {
    const value = process.env[key];
    return value === undefined || value.trim() === '';
  });

  if (missing.length > 0) {
    throw getSafeConfigError(missing);
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Email service configuration is invalid. SMTP_PORT must be a valid port number.');
  }

  return {
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: parseSecure(process.env.SMTP_SECURE),
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS,
    },
    from: process.env.EMAIL_FROM.trim(),
  };
};

const getTransporter = () => {
  if (!transporter) {
    const config = getSmtpConfig();
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
    });
    transporter.defaultFrom = config.from;
  }

  return transporter;
};

const validateEmailMessage = ({ to, subject, text, html }) => {
  if (!to || typeof to !== 'string') throw new TypeError('Email recipient is required.');
  if (!subject || typeof subject !== 'string') throw new TypeError('Email subject is required.');
  if (!text || typeof text !== 'string') throw new TypeError('Plain-text email content is required.');
  if (!html || typeof html !== 'string') throw new TypeError('HTML email content is required.');
};

const sendEmail = async ({ to, subject, text, html }) => {
  validateEmailMessage({ to, subject, text, html });

  const config = getSmtpConfig();
  const mailTransporter = getTransporter();

  try {
    return await mailTransporter.sendMail({
      from: config.from,
      to,
      subject,
      text,
      html,
    });
  } catch (_err) {
    throw new Error('Email service failed to send the email.');
  }
};

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

const validateVerificationUrl = (verificationUrl) => {
  let parsedUrl;

  try {
    parsedUrl = new URL(verificationUrl);
  } catch (_err) {
    throw new TypeError('Verification URL must be a valid absolute URL.');
  }

  if (!parsedUrl.hostname) {
    throw new TypeError('Verification URL must include a hostname.');
  }

  const isHttps = parsedUrl.protocol === 'https:';
  const isLocalHttp = process.env.NODE_ENV !== 'production'
    && parsedUrl.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(parsedUrl.hostname);

  if (!isHttps && !isLocalHttp) {
    throw new TypeError('Verification URL must use HTTPS, except for local development URLs.');
  }

  return parsedUrl.toString();
};

const sendVerificationEmail = async ({ to, name, verificationUrl }) => {
  if (!name || typeof name !== 'string') throw new TypeError('Recipient name is required.');
  if (!verificationUrl || typeof verificationUrl !== 'string') {
    throw new TypeError('Verification URL is required.');
  }

  const validatedVerificationUrl = validateVerificationUrl(verificationUrl);
  const safeName = escapeHtml(name);
  const safeVerificationUrl = escapeHtml(validatedVerificationUrl);

  return sendEmail({
    to,
    subject: 'Verify your SettleUp email address',
    text: [
      `Hi ${name},`,
      '',
      'Welcome to SettleUp. Please verify your email address using the link below:',
      validatedVerificationUrl,
      '',
      'If you did not create a SettleUp account, you can ignore this email.',
    ].join('\n'),
    html: `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f6f7fb;color:#202235;font-family:Arial,sans-serif;">
    <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
      <div style="background:#ffffff;border-radius:16px;padding:36px;box-shadow:0 8px 28px rgba(32,34,53,.08);">
        <p style="margin:0 0 24px;color:#6757d9;font-size:24px;font-weight:700;">SettleUp</p>
        <h1 style="margin:0 0 16px;font-size:28px;">Verify your email address</h1>
        <p style="margin:0 0 24px;font-size:16px;line-height:1.6;">Hi ${safeName},</p>
        <p style="margin:0 0 28px;font-size:16px;line-height:1.6;">Thanks for joining SettleUp. Verify your email address to finish setting up your account.</p>
        <p style="margin:0 0 28px;"><a href="${safeVerificationUrl}" style="display:inline-block;padding:13px 22px;border-radius:8px;background:#6757d9;color:#ffffff;text-decoration:none;font-weight:700;">Verify email address</a></p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#6b6d80;">If you did not create a SettleUp account, you can ignore this email.</p>
      </div>
    </div>
  </body>
</html>`,
  });
};

const verifyEmailConnection = async () => {
  try {
    await getTransporter().verify();
    return true;
  } catch (_err) {
    throw new Error('Email service connection verification failed.');
  }
};

module.exports = {
  sendEmail,
  sendVerificationEmail,
  verifyEmailConnection,
};
