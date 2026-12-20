const crypto = require('crypto');
const nodemailer = require('nodemailer');
const db = require('../db');

const CODE_TTL_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

class AuthCodeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AuthCodeError';
    this.status = status;
  }
}

function hashCode(code) {
  const secret = process.env.OTP_HASH_SECRET || process.env.SESSION_SECRET || 'development-only-change-this-secret';
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

function getDeliveryMode(channel) {
  if (channel === 'phone' && process.env.SMS_ENABLED === 'false') return 'disabled';
  if (process.env.NODE_ENV !== 'production' && process.env.DEV_OTP_MODE === 'true') return 'development_terminal';
  if (channel === 'email' && process.env.EMAIL_PROVIDER === 'resend' && process.env.RESEND_API_KEY && process.env.RESEND_FROM) return 'resend';
  if (channel === 'email' && (!process.env.EMAIL_PROVIDER || process.env.EMAIL_PROVIDER === 'smtp') && ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'].every(key => process.env[key])) return 'smtp';
  if (channel === 'phone' && ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'].every(key => process.env[key])) return 'twilio';
  return 'unconfigured';
}

async function deliverCode(channel, destination, code, purpose) {
  const deliveryMode = getDeliveryMode(channel);
  if (deliveryMode === 'development_terminal') {
    console.info(`[Campus Nest DEV OTP] ${purpose} for ${destination}: ${code}`);
    return;
  }

  const reset = purpose === 'password_reset';
  if (channel === 'email') {
    const subject = reset ? 'Campus Nest password reset code' : 'Campus Nest verification code';
    const text = `Your Campus Nest ${reset ? 'password reset' : 'verification'} code is ${code}. It expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, ignore this message.`;
    const html = `<p>Your Campus Nest ${reset ? 'password reset' : 'verification'} code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, ignore this message.</p>`;
    if (deliveryMode === 'resend') {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.RESEND_FROM, to: [destination], subject, text, html })
      });
      if (!response.ok) throw new Error(`Resend email provider returned HTTP ${response.status}.`);
      return;
    }
    if (deliveryMode !== 'smtp') throw new Error('Email delivery is not configured.');
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
    });
    await transport.sendMail({ from: process.env.SMTP_FROM, to: destination, subject, text, html });
    return;
  }

  if (deliveryMode === 'disabled') throw new Error('SMS delivery is disabled.');
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM_NUMBER: from } = process.env;
  if (!sid || !token || !from) throw new Error('Twilio SMS delivery is not configured.');
  const body = new URLSearchParams({
    To: destination,
    From: from,
    Body: `Campus Nest ${reset ? 'password reset' : 'verification'} code: ${code}. Expires in ${CODE_TTL_MINUTES} minutes.`
  });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!response.ok) throw new Error(`SMS provider returned HTTP ${response.status}.`);
}

async function issueCode({ userId, purpose, channel }) {
  const result = await db.withTransaction(async connection => {
    const [users] = await connection.execute('SELECT id,email,phone,email_verified,phone_verified,account_status FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!users.length) throw new AuthCodeError('Unable to issue a code for this account.', 404);
    const user = users[0];
    if (user.account_status === 'suspended') throw new AuthCodeError('Unable to issue a code for this account.', 404);
    const destination = channel === 'email' ? user.email : user.phone;
    if (!destination) throw new AuthCodeError('That verification method is unavailable for this account.');
    if (purpose === 'email_verification' && user.email_verified) throw new AuthCodeError('This contact method is already verified.', 409);
    if (purpose === 'phone_verification' && user.phone_verified) throw new AuthCodeError('This contact method is already verified.', 409);
    if (purpose === 'password_reset' && (user.account_status === 'suspended' || (channel === 'email' && !user.email_verified) || (channel === 'phone' && !user.phone_verified))) {
      throw new AuthCodeError('Unable to issue a code for this account.', 404);
    }

    const [recent] = await connection.execute('SELECT TIMESTAMPDIFF(SECOND,created_at,CURRENT_TIMESTAMP) AS age_seconds FROM auth_codes WHERE user_id=? AND purpose=? AND channel=? ORDER BY id DESC LIMIT 1 FOR UPDATE', [userId, purpose, channel]);
    if (recent.length && recent[0].age_seconds < RESEND_COOLDOWN_SECONDS) throw new AuthCodeError('Please wait before requesting another code.', 429);
    await connection.execute('UPDATE auth_codes SET consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose=? AND channel=? AND consumed_at IS NULL', [userId, purpose, channel]);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const [insert] = await connection.execute('INSERT INTO auth_codes(user_id,purpose,channel,destination,code_hash,expires_at) VALUES(?,?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ? MINUTE))', [userId, purpose, channel, destination, hashCode(code), CODE_TTL_MINUTES]);
    return { id: insert.insertId, code, destination };
  });

  try {
    await deliverCode(channel, result.destination, result.code, purpose);
  } catch (error) {
    await db.execute('DELETE FROM auth_codes WHERE id=?', [result.id]);
    throw error;
  }
  return { expires_in_seconds: CODE_TTL_MINUTES * 60, resend_after_seconds: RESEND_COOLDOWN_SECONDS, delivery_mode: getDeliveryMode(channel) };
}

async function verifyCode({ userId, purpose, channel, code, passwordHash }) {
  return db.withTransaction(async connection => {
    const [users] = await connection.execute('SELECT id,phone,email_verified,phone_verified,account_status FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!users.length || users[0].account_status === 'suspended') return { error: 'Code is invalid or expired.', status: 400 };
    const [codes] = await connection.execute('SELECT id,code_hash,attempts,(expires_at>CURRENT_TIMESTAMP) AS is_unexpired FROM auth_codes WHERE user_id=? AND purpose=? AND channel=? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1 FOR UPDATE', [userId, purpose, channel]);
    if (!codes.length) return { error: 'Code is invalid or expired.', status: 400 };
    const otp = codes[0];
    if (!otp.is_unexpired || otp.attempts >= MAX_ATTEMPTS) {
      await connection.execute('UPDATE auth_codes SET consumed_at=CURRENT_TIMESTAMP WHERE id=?', [otp.id]);
      return { error: 'Code is invalid or expired.', status: 400 };
    }

    const supplied = Buffer.from(hashCode(String(code)));
    const expected = Buffer.from(otp.code_hash);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      const attempts = otp.attempts + 1;
      await connection.execute('UPDATE auth_codes SET attempts=?,consumed_at=IF(? >= ?,CURRENT_TIMESTAMP,consumed_at) WHERE id=?', [attempts, attempts, MAX_ATTEMPTS, otp.id]);
      return { error: 'Code is invalid or expired.', status: 400 };
    }

    await connection.execute('UPDATE auth_codes SET consumed_at=CURRENT_TIMESTAMP WHERE id=?', [otp.id]);
    if (purpose === 'email_verification') {
      const phoneVerificationDisabled = process.env.SMS_ENABLED === 'false';
      await connection.execute("UPDATE users SET email_verified=TRUE,account_status=IF(?=TRUE OR phone IS NULL OR phone_verified=TRUE,'active','pending_verification'),verification_token_hash=IF(?=TRUE OR phone IS NULL OR phone_verified=TRUE,NULL,verification_token_hash) WHERE id=?", [phoneVerificationDisabled, phoneVerificationDisabled, userId]);
    } else if (purpose === 'phone_verification') {
      await connection.execute("UPDATE users SET phone_verified=TRUE,account_status=IF(email_verified=TRUE,'active','pending_verification'),verification_token_hash=IF(email_verified=TRUE,NULL,verification_token_hash) WHERE id=?", [userId]);
    } else {
      await connection.execute('UPDATE users SET password_hash=?,session_version=session_version+1 WHERE id=?', [passwordHash, userId]);
      await connection.execute('UPDATE auth_codes SET consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose=? AND consumed_at IS NULL', [userId, 'password_reset']);
    }
    const [updated] = await connection.execute('SELECT email_verified,phone_verified,phone,account_status FROM users WHERE id=?', [userId]);
    return { success: true, user: updated[0] };
  });
}

module.exports = { AuthCodeError, issueCode, verifyCode, hashCode, getDeliveryMode };
