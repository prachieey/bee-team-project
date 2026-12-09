// Reusable email service for SettleUp notifications.
// SMTP configuration is read from environment variables and validated on demand.

const crypto = require('crypto');
const nodemailer = require('nodemailer');

let transporter = null;
let transporterSignature = '';

const REQUIRED_CONFIG = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'];

const getSafeConfigError = (missing) => {
  if (missing.length > 0) {
    return new Error(`Email service configuration is incomplete. Missing: ${missing.join(', ')}.`);
  }

  return new Error('Email service configuration is invalid.');
};

const parseSecure = (value, port) => {
  if (value === undefined || String(value).trim() === '') {
    return port === 465;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || value === true) return true;
  if (normalized === 'false' || value === false) return false;
  throw new Error('Email service configuration is invalid. SMTP_SECURE must be "true" or "false".');
};

const formatFromAddress = (rawFrom, rawFromName) => {
  const trimmedFrom = rawFrom.trim();
  if (trimmedFrom.includes('<') && trimmedFrom.includes('>')) {
    return trimmedFrom;
  }

  // Support "Display Name user@gmail.com" format as well as bare "user@gmail.com"
  const nameAndEmailMatch = trimmedFrom.match(/^(.+?)\s+([^\s<>]+@[^\s<>]+\.[^\s<>]+)$/);
  if (nameAndEmailMatch) {
    const parsedName = nameAndEmailMatch[1].trim().replace(/[<>"]/g, '');
    const parsedEmail = nameAndEmailMatch[2].trim();
    return parsedName ? `${parsedName} <${parsedEmail}>` : parsedEmail;
  }

  const senderName = (rawFromName || 'SettleUp').trim().replace(/[<>"]/g, '');
  return senderName ? `${senderName} <${trimmedFrom}>` : trimmedFrom;
};

const getSmtpConfig = () => {
  const missing = REQUIRED_CONFIG.filter((key) => {
    const value = process.env[key];
    return value === undefined || String(value).trim() === '';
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
    secure: parseSecure(process.env.SMTP_SECURE, port),
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS,
    },
    from: formatFromAddress(process.env.EMAIL_FROM, process.env.EMAIL_FROM_NAME),
  };
};

const sanitizeLogText = (value) => {
  if (!value) return 'Unknown error';
  return String(value)
    .replace(/([?&]token=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]');
};

const logSmtpError = (context, err, config = null) => {
  const details = {
    context,
    code: err?.code || undefined,
    responseCode: err?.responseCode || undefined,
    command: err?.command || undefined,
    host: config?.host || process.env.SMTP_HOST?.trim() || undefined,
    port: config?.port || (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined),
    secure: config?.secure,
    message: sanitizeLogText(err?.message),
  };
  console.error('[EmailService]', JSON.stringify(details));
};

const getTransporter = () => {
  const config = getSmtpConfig();
  const passDigest = crypto.createHash('sha256').update(String(config.auth.pass)).digest('hex');
  const requireTLS = !config.secure && (
    config.host.toLowerCase() === 'smtp.gmail.com'
    || String(process.env.SMTP_REQUIRE_TLS || '').trim().toLowerCase() === 'true'
  );
  const signature = `${config.host}|${config.port}|${config.secure}|${requireTLS}|${config.auth.user}|${passDigest}|${config.from}`;

  if (!transporter || transporterSignature !== signature) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS,
      auth: config.auth,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    transporter.defaultFrom = config.from;
    transporterSignature = signature;
  }

  return { mailTransporter: transporter, config };
};

const validateEmailMessage = ({ to, subject, text, html }) => {
  if (!to || typeof to !== 'string') throw new TypeError('Email recipient is required.');
  if (!subject || typeof subject !== 'string') throw new TypeError('Email subject is required.');
  if (!text || typeof text !== 'string') throw new TypeError('Plain-text email content is required.');
  if (!html || typeof html !== 'string') throw new TypeError('HTML email content is required.');
};

const sendEmail = async ({ to, subject, text, html }) => {
  validateEmailMessage({ to, subject, text, html });

  let mailTransporter;
  let config;
  try {
    ({ mailTransporter, config } = getTransporter());
  } catch (configErr) {
    logSmtpError('config_validation', configErr);
    throw configErr;
  }

  try {
    const info = await mailTransporter.sendMail({
      from: config.from,
      to,
      subject,
      text,
      html,
    });

    if (
      (Array.isArray(info?.rejected) && info.rejected.length > 0)
      || (Array.isArray(info?.accepted) && info.accepted.length === 0)
    ) {
      const rejectionError = new Error('SMTP server rejected the email recipient.');
      rejectionError.code = 'ERECIPIENT';
      logSmtpError('recipient_rejected', rejectionError, config);
      throw rejectionError;
    }

    return info;
  } catch (err) {
    logSmtpError('send_mail', err, config);
    const wrapped = new Error('Email service failed to send the email.');
    wrapped.code = err?.code;
    wrapped.responseCode = err?.responseCode;
    throw wrapped;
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

const sendVerificationEmail = async ({ to, name, verificationUrl, expiresInHours = 24 }) => {
  if (!name || typeof name !== 'string') throw new TypeError('Recipient name is required.');
  if (!verificationUrl || typeof verificationUrl !== 'string') {
    throw new TypeError('Verification URL is required.');
  }

  const validatedVerificationUrl = validateVerificationUrl(verificationUrl);
  const safeName = escapeHtml(name.trim());
  const safeVerificationUrl = escapeHtml(validatedVerificationUrl);
  const expiryLabel = `${expiresInHours} hour${expiresInHours === 1 ? '' : 's'}`;
  const currentYear = new Date().getFullYear();

  const text = [
    `Welcome to SettleUp, ${name.trim()}!`,
    '',
    'SettleUp helps you track personal finances, split group expenses with precision, and settle balances effortlessly.',
    '',
    'Please verify your email address to activate your account by opening the link below:',
    validatedVerificationUrl,
    '',
    `This verification link will expire in ${expiryLabel} and can only be used once.`,
    '',
    'If you did not create a SettleUp account, you can safely ignore this email.',
    '',
    `© ${currentYear} SettleUp Finance. All rights reserved.`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Verify your SettleUp email address</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F1EA;color:#1B1A17;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F4F1EA;padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E3DDD0;border-radius:24px;overflow:hidden;box-shadow:0 14px 36px rgba(62,53,36,0.08);">
            <!-- Brand Header -->
            <tr>
              <td style="background-color:#1B1A17;padding:28px 36px;">
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
                  <tr>
                    <td>
                      <span style="display:inline-block;background-color:#d7f26b;color:#1B1A17;font-size:13px;font-weight:700;letter-spacing:0.03em;padding:6px 14px;border-radius:999px;">
                        SettleUp
                      </span>
                      <span style="display:inline-block;margin-left:10px;color:#F4F1EA;font-size:14px;font-weight:500;">
                        Personal &amp; Group Finance
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Main Content -->
            <tr>
              <td style="padding:36px 36px 28px;">
                <h1 style="margin:0 0 14px;font-size:26px;line-height:1.25;font-weight:700;color:#1B1A17;">
                  Welcome to SettleUp, ${safeName}!
                </h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4B473F;">
                  SettleUp is your shared money workspace—track personal income and expenses, split group bills cleanly down to the exact paise, and settle up with friends in seconds.
                </p>
                <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#4B473F;">
                  Before you sign in, please confirm that this email address belongs to you.
                </p>

                <!-- CTA Button -->
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
                  <tr>
                    <td align="center" bgcolor="#1F6B4F" style="border-radius:999px;">
                      <a href="${safeVerificationUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                        Verify Email Address
                      </a>
                    </td>
                  </tr>
                </table>

                <!-- Expiry Notice -->
                <div style="background-color:#EFEAE0;border-left:4px solid #1F6B4F;border-radius:10px;padding:14px 16px;margin:0 0 24px;">
                  <p style="margin:0;font-size:13px;line-height:1.55;color:#1B1A17;">
                    <strong>Single-use security link:</strong> This verification link expires in <strong>${expiryLabel}</strong>. Once verified, it cannot be reused.
                  </p>
                </div>

                <!-- Fallback Plain Link -->
                <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#5E5A52;">
                  Button not working? Copy and paste this secure link into your browser:
                </p>
                <p style="margin:0;padding:12px 14px;background-color:#FAF8F4;border:1px solid #E3DDD0;border-radius:10px;font-size:12px;line-height:1.5;word-break:break-all;color:#1F6B4F;">
                  <a href="${safeVerificationUrl}" target="_blank" rel="noopener noreferrer" style="color:#1F6B4F;text-decoration:underline;">${safeVerificationUrl}</a>
                </p>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="padding:20px 36px 28px;border-top:1px solid #E3DDD0;background-color:#FAF8F4;">
                <p style="margin:0 0 6px;font-size:12px;line-height:1.55;color:#5E5A52;">
                  If you didn&rsquo;t create a SettleUp account, no action is needed and you can safely ignore this email.
                </p>
                <p style="margin:0;font-size:12px;line-height:1.55;color:#777268;">
                  &copy; ${currentYear} SettleUp Finance &middot; Automated account security notification
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendEmail({
    to,
    subject: 'Verify your SettleUp email address',
    text,
    html,
  });
};

const verifyEmailConnection = async () => {
  let mailTransporter;
  let config;
  try {
    ({ mailTransporter, config } = getTransporter());
  } catch (configErr) {
    logSmtpError('verify_config', configErr);
    throw configErr;
  }

  try {
    await mailTransporter.verify();
    return true;
  } catch (err) {
    logSmtpError('verify_connection', err, config);
    const wrapped = new Error('Email service connection verification failed.');
    wrapped.code = err?.code;
    wrapped.responseCode = err?.responseCode;
    throw wrapped;
  }
};

module.exports = {
  getSmtpConfig,
  sendEmail,
  sendVerificationEmail,
  verifyEmailConnection,
};
