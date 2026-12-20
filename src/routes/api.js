const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../db');
const { AuthCodeError, issueCode, verifyCode, getDeliveryMode } = require('../services/auth-codes');
const { requireAuth, allowRoles } = require('../middleware/auth');
const upload = require('../middleware/upload');
const router = express.Router();
const phoneVerificationEnabled = () => process.env.SMS_ENABLED !== 'false';
const publicUser = u => ({ id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, role: u.role, institution_id: u.institution_id, student_category: u.student_category || null, guardian_name: u.guardian_name || null, guardian_phone: u.guardian_phone || null, guardian_consent: !!u.guardian_consent, programme: u.programme, level: u.level, is_verified: !!u.is_verified, email_verified: !!u.email_verified, phone_verified: !!u.phone_verified, account_status: u.account_status, session_version: u.session_version });
const studentCategories = ['university', 'technical_university', 'shs', 'nursing', 'college_of_education', 'tvet', 'other_tertiary'];
const institutionCategoryMatches = {
  university: ['university'],
  technical_university: ['technical_university'],
  shs: ['shs'],
  nursing: ['nursing'],
  college_of_education: ['teacher_training', 'college_of_education'],
  tvet: ['tvet'],
  other_tertiary: ['other_tertiary', 'other']
};
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const normalizePhone = value => String(value || '').replace(/[\s()-]/g, '');
const verificationTokenHash = token => crypto.createHash('sha256').update(String(token)).digest('hex');
function safeEqualHex(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== 64 || right.length !== 64 || !/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}
async function createVerificationToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.execute("UPDATE users SET verification_token_hash=? WHERE id=? AND account_status='pending_verification'", [verificationTokenHash(token), userId]);
  return token;
}
async function hasVerificationToken(userId, token) {
  if (typeof token !== 'string' || token.length !== 64) return false;
  const [rows] = await db.execute("SELECT verification_token_hash,account_status FROM users WHERE id=?", [userId]);
  return Boolean(rows.length && rows[0].account_status === 'pending_verification' && rows[0].verification_token_hash && safeEqualHex(rows[0].verification_token_hash, verificationTokenHash(token)));
}
async function auditAuth(req, action, userId = null, details = {}) {
  await db.execute('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details,ip_address) VALUES(?,?,?,?,?,?)', [userId, action, userId ? 'user' : 'auth', userId, JSON.stringify(details), req.ip || null]);
}
function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = user;
      req.session.save(saveError => saveError ? reject(saveError) : resolve());
    });
  });
}
async function notify(userId, title, body, category = 'general', link = null) {
  await db.execute('INSERT INTO notifications(user_id,title,body,category,link_url) VALUES(?,?,?,?,?)', [userId, title, body, category, link]);
}
router.get('/health', async (req, res) => { try { await db.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); } catch (e) { res.status(503).json({ status: 'degraded', database: 'unavailable' }); } });
router.get('/institutions', async (req, res) => { const [rows] = await db.query('SELECT id,name,institution_type,region,town FROM institutions WHERE is_active=1 ORDER BY name'); res.json(rows); });
router.post('/auth/register', async (req, res) => {
  let createdUserId = null, createdVerificationToken = null;
  try {
    const { full_name, email, phone, password, confirm_password, role = 'student', institution_id, programme, level, student_id, student_category, guardian_name, guardian_phone, guardian_consent } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (phone !== undefined && phone !== null && phone !== '' && typeof phone !== 'string') return res.status(400).json({ error: 'Enter a valid phone number.' });
    const normalizedPhone = phone ? normalizePhone(phone) : null;
    if (typeof full_name !== 'string' || full_name.trim().length < 2 || full_name.trim().length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 190) {
      return res.status(400).json({ error: 'Enter a valid name and email address.' });
    }
    if (normalizedPhone && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) return res.status(400).json({ error: 'Enter the phone number in international format, for example +233201234567.' });
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72 || password !== confirm_password) {
      return res.status(400).json({ error: 'Use a password of 8 to 72 bytes and make sure both password fields match.' });
    }
    if (!['student', 'landlord', 'property_manager', 'guardian'].includes(role)) return res.status(400).json({ error: 'Invalid public account role.' });
    if (role === 'student' && (!student_category || !studentCategories.includes(student_category))) return res.status(400).json({ error: 'Select a valid student category.' });
    const hasInstitution = institution_id !== undefined && institution_id !== null && institution_id !== '';
    const institutionId = hasInstitution ? Number(institution_id) : null;
    if (hasInstitution && (!Number.isSafeInteger(institutionId) || institutionId < 1)) return res.status(400).json({ error: 'Choose a valid institution.' });
    if (institutionId) {
      const [institutions] = await db.execute('SELECT id,institution_type FROM institutions WHERE id=? AND is_active=TRUE', [institutionId]);
      if (!institutions.length) return res.status(400).json({ error: 'Choose an active institution.' });
      if (role === 'student' && student_category) {
        if (!studentCategories.includes(student_category)) return res.status(400).json({ error: 'Choose a valid student category.' });
        if (!institutionCategoryMatches[student_category]?.includes(institutions[0].institution_type)) return res.status(400).json({ error: 'The selected institution does not match the selected student category.' });
      }
    }
    if (role === 'student' && student_category && !studentCategories.includes(student_category)) return res.status(400).json({ error: 'Choose a valid student category.' });
    if (role === 'student' && student_category === 'shs') {
      if (typeof guardian_name !== 'string' || guardian_name.trim().length < 2 || typeof guardian_phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(normalizePhone(guardian_phone))) {
        return res.status(400).json({ error: 'SHS students must provide guardian name and international-format guardian phone number.' });
      }
      if (guardian_consent !== true) return res.status(400).json({ error: 'Guardian consent is required for SHS account registration.' });
    }
    if (programme != null && (typeof programme !== 'string' || programme.trim().length > 160)) return res.status(400).json({ error: 'Programme must be 160 characters or fewer.' });
    if (level != null && (typeof level !== 'string' || level.trim().length > 40)) return res.status(400).json({ error: 'Academic level must be 40 characters or fewer.' });
    if (student_id != null && (typeof student_id !== 'string' || student_id.trim().length > 100)) return res.status(400).json({ error: 'Student ID must be 100 characters or fewer.' });
    const hash = await bcrypt.hash(password, 12);
    createdVerificationToken = crypto.randomBytes(32).toString('hex');
    const guardianPhone = role === 'student' && student_category === 'shs' ? normalizePhone(guardian_phone) : null;
    const [r] = await db.execute('INSERT INTO users(full_name,email,phone,password_hash,role,institution_id,student_category,guardian_name,guardian_phone,guardian_consent,programme,level,student_id,account_status,verification_token_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?, "pending_verification",?)', [full_name.trim(), normalizedEmail, normalizedPhone, hash, role, institutionId, role === 'student' ? student_category || null : null, role === 'student' && student_category === 'shs' ? guardian_name.trim() : null, guardianPhone, role === 'student' && student_category === 'shs' && guardian_consent === true, programme?.trim() || null, level?.trim() || null, student_id?.trim() || null, verificationTokenHash(createdVerificationToken)]);
    createdUserId = r.insertId;
    const [rows] = await db.execute('SELECT * FROM users WHERE id=?', [r.insertId]);
    const user = publicUser(rows[0]);
    await auditAuth(req, 'auth_registered', user.id, { role });
    const phoneRequired = !!normalizedPhone && phoneVerificationEnabled();
    const verification = { email_required: true, phone_required: phoneRequired };
    const deliveryErrors = [];
    for (const [channel, purpose] of [['email', 'email_verification'], ...(phoneRequired ? [['phone', 'phone_verification']] : [])]) {
      try {
        verification[channel] = await issueCode({ userId: user.id, purpose, channel });
      } catch (deliveryError) {
        if (deliveryError instanceof AuthCodeError) throw deliveryError;
        console.error(`Verification ${channel} delivery failed:`, deliveryError.message);
        verification[channel] = { delivery_mode: getDeliveryMode(channel), error: 'delivery_failed' };
        deliveryErrors.push(channel);
      }
    }
    const response = { user_id: user.id, verification_token: createdVerificationToken, account_status: user.account_status, verification, message: 'Account created. Verify your contact details before signing in.' };
    if (deliveryErrors.length) return res.status(503).json({ ...response, error: 'Your account was created, but one or more verification messages could not be delivered. Check the email/SMS delivery settings and resend the code.', delivery_errors: deliveryErrors });
    res.status(201).json(response);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email address or phone number already exists.' });
    if (error instanceof AuthCodeError) return res.status(error.status).json({ error: error.message, user_id: createdUserId, verification_token: createdVerificationToken });
    if (createdUserId) {
      console.error('Verification delivery failed after account creation:', error);
      return res.status(503).json({ error: 'Account created, but a verification code could not be delivered. Check provider settings and request a new code.', user_id: createdUserId, verification_token: createdVerificationToken });
    }
    console.error('Registration failed:', error);
    res.status(500).json({ error: 'Registration failed.' });
  }
});
router.post('/auth/login', async (req, res) => {
  try {
    const { identifier, password, remember_me, student_category, institution_id } = req.body;
    const normalizedIdentifier = String(identifier || '').trim().toLowerCase();
    const [rows] = await db.execute('SELECT * FROM users WHERE email=? OR phone=? LIMIT 1', [normalizedIdentifier, normalizePhone(identifier)]);
    if (!rows.length || typeof password !== 'string' || !(await bcrypt.compare(password, rows[0].password_hash))) {
      await auditAuth(req, 'auth_login_failed', null, { identifier_type: normalizedIdentifier.includes('@') ? 'email' : 'phone' });
      return res.status(401).json({ error: 'Invalid sign-in details.' });
    }
    const row = rows[0];
    if (row.role === 'student' && student_category && student_category !== row.student_category) return res.status(403).json({ error: 'The selected student category does not match this account.' });
    if (row.role === 'student' && institution_id && Number(institution_id) !== row.institution_id) return res.status(403).json({ error: 'The selected institution does not match this account.' });
    if (row.account_status === 'suspended' || !row.is_active) return res.status(403).json({ error: 'This account cannot sign in. Contact support if you need help.' });
    if (!phoneVerificationEnabled() && row.email_verified && row.account_status === 'pending_verification') {
      await db.execute("UPDATE users SET account_status='active',verification_token_hash=NULL WHERE id=? AND is_active=TRUE", [row.id]);
      row.account_status = 'active';
    }
    if (row.account_status !== 'active' || !row.email_verified || (phoneVerificationEnabled() && row.phone && !row.phone_verified)) {
      const verificationToken = await createVerificationToken(row.id);
      await auditAuth(req, 'auth_verification_required', row.id);
      return res.status(403).json({ error: 'Verify your account before signing in.', verification_required: true, user_id: row.id, verification_token: verificationToken, email_verified: !!row.email_verified, phone_required: phoneVerificationEnabled() && !!row.phone, phone_verified: !!row.phone_verified });
    }
    await db.execute('UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?', [row.id]);
    const user = publicUser({ ...row, last_login_at: new Date() });
    await establishSession(req, user);
    await auditAuth(req, 'auth_login_succeeded', user.id);
    req.session.cookie.maxAge = remember_me === true || remember_me === 'true' ? 30 * 24 * 60 * 60 * 1000 : 4 * 60 * 60 * 1000;
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    res.json({ user });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Could not sign in.' });
  }
});
router.post('/auth/verify-email', async (req, res) => {
  const userId = Number(req.body.user_id), code = String(req.body.code || ''), token = req.body.verification_token;
  if (!Number.isSafeInteger(userId) || userId < 1 || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the six-digit code sent to your email.' });
  try {
    if (!await hasVerificationToken(userId, token)) return res.status(401).json({ error: 'Verification session expired. Sign in again to continue verification.' });
    const result = await verifyCode({ userId, purpose: 'email_verification', channel: 'email', code });
    if (result.error) { await auditAuth(req, 'auth_email_verification_failed', userId); return res.status(result.status).json({ error: result.error }); }
    await auditAuth(req, 'auth_email_verified', userId);
    res.json({ success: true, account_status: result.user.account_status, email_verified: !!result.user.email_verified, phone_required: phoneVerificationEnabled() && !!result.user.phone, phone_verified: !!result.user.phone_verified, delivery_modes: { email: getDeliveryMode('email'), phone: getDeliveryMode('phone') } });
  } catch (error) { console.error('Email verification failed:', error); res.status(500).json({ error: 'Could not verify the email code.' }); }
});
router.post('/auth/verify-phone', async (req, res) => {
  if (!phoneVerificationEnabled()) return res.status(400).json({ error: 'Phone verification is disabled for this installation.' });
  const userId = Number(req.body.user_id), code = String(req.body.code || ''), token = req.body.verification_token;
  if (!Number.isSafeInteger(userId) || userId < 1 || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the six-digit code sent to your phone.' });
  try {
    if (!await hasVerificationToken(userId, token)) return res.status(401).json({ error: 'Verification session expired. Sign in again to continue verification.' });
    const result = await verifyCode({ userId, purpose: 'phone_verification', channel: 'phone', code });
    if (result.error) { await auditAuth(req, 'auth_phone_verification_failed', userId); return res.status(result.status).json({ error: result.error }); }
    await auditAuth(req, 'auth_phone_verified', userId);
    res.json({ success: true, account_status: result.user.account_status, email_verified: !!result.user.email_verified, phone_required: phoneVerificationEnabled() && !!result.user.phone, phone_verified: !!result.user.phone_verified, delivery_modes: { email: getDeliveryMode('email'), phone: getDeliveryMode('phone') } });
  } catch (error) { console.error('Phone verification failed:', error); res.status(500).json({ error: 'Could not verify the phone code.' }); }
});
router.post('/auth/resend-otp', async (req, res) => {
  const userId = Number(req.body.user_id), channel = req.body.channel, token = req.body.verification_token;
  if (!Number.isSafeInteger(userId) || userId < 1 || !['email', 'phone'].includes(channel)) return res.status(400).json({ error: 'Choose a valid verification method.' });
  if (channel === 'phone' && !phoneVerificationEnabled()) return res.status(400).json({ error: 'SMS verification is disabled for this installation.' });
  try {
    if (!await hasVerificationToken(userId, token)) return res.status(401).json({ error: 'Verification session expired. Sign in again to continue verification.' });
    const purpose = channel === 'email' ? 'email_verification' : 'phone_verification';
    const delivery = await issueCode({ userId, purpose, channel });
    await auditAuth(req, 'auth_code_resent', userId, { channel });
    const message = delivery.delivery_mode === 'development_terminal'
      ? 'Development mode: the code was written to the server terminal, not sent to your contact method.'
      : `A new code was sent to your ${channel}.`;
    res.json({ success: true, ...delivery, message });
  } catch (error) {
    if (error instanceof AuthCodeError) return res.status(error.status).json({ error: error.message });
    console.error('OTP resend failed:', error); res.status(503).json({ error: 'Could not send a new code. Check the provider configuration and try again later.' });
  }
});
router.get('/auth/verification-status', async (req, res) => {
  const userId = Number(req.query.user_id);
  if (!Number.isSafeInteger(userId) || userId < 1) return res.status(400).json({ error: 'A valid user ID is required.' });
  try {
    if (!await hasVerificationToken(userId, req.get('X-Verification-Token'))) return res.status(401).json({ error: 'Verification session expired. Sign in again to continue verification.' });
    const [rows] = await db.execute('SELECT email_verified,phone,phone_verified,account_status FROM users WHERE id=?', [userId]);
    if (!rows.length) return res.status(404).json({ error: 'Verification status is unavailable.' });
    res.json({
      email_verified: !!rows[0].email_verified,
      phone_required: phoneVerificationEnabled() && !!rows[0].phone,
      phone_verified: !!rows[0].phone_verified,
      account_status: rows[0].account_status,
      delivery_modes: { email: getDeliveryMode('email'), phone: getDeliveryMode('phone') }
    });
  } catch (error) { console.error('Verification status lookup failed:', error); res.status(500).json({ error: 'Could not load verification status.' }); }
});
router.post('/auth/forgot-password', async (req, res) => {
  const identifier = String(req.body.identifier || '').trim();
  const genericMessage = 'If the account and contact method are eligible, a reset code has been sent.';
  if (!identifier) return res.status(400).json({ error: 'Enter your registered email address or verified phone number.' });
  try {
    const isEmail = identifier.includes('@'), channel = isEmail ? 'email' : 'phone';
    const contact = isEmail ? identifier.toLowerCase() : normalizePhone(identifier);
    const verified = isEmail ? 'email_verified=TRUE' : 'phone_verified=TRUE';
    const [rows] = await db.execute(`SELECT id FROM users WHERE ${isEmail ? 'email' : 'phone'}=? AND ${verified} AND account_status='active' AND is_active=TRUE LIMIT 1`, [contact]);
    if (rows.length) {
      try {
        await issueCode({ userId: rows[0].id, purpose: 'password_reset', channel });
        await auditAuth(req, 'auth_password_reset_requested', rows[0].id, { channel });
      } catch (error) { console.error('Password reset delivery failed:', error); }
    }
    res.status(202).json({ message: genericMessage });
  } catch (error) { console.error('Password reset request failed:', error); res.status(202).json({ message: genericMessage }); }
});
router.post('/auth/reset-password', async (req, res) => {
  const identifier = String(req.body.identifier || '').trim();
  const code = String(req.body.code || '');
  const password = req.body.password, confirmPassword = req.body.confirm_password;
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72 || password !== confirmPassword) return res.status(400).json({ error: 'Use a password of 8 to 72 bytes and make sure both password fields match.' });
  if (!/^\d{6}$/.test(code) || !identifier) return res.status(400).json({ error: 'Enter the contact method and six-digit reset code.' });
  try {
    const isEmail = identifier.includes('@'), channel = isEmail ? 'email' : 'phone';
    const normalized = isEmail ? identifier.toLowerCase() : normalizePhone(identifier);
    const [rows] = await db.execute(`SELECT id FROM users WHERE ${isEmail ? 'email' : 'phone'}=? LIMIT 1`, [normalized]);
    if (!rows.length) return res.status(400).json({ error: 'Reset code is invalid or expired.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await verifyCode({ userId: rows[0].id, purpose: 'password_reset', channel, code, passwordHash });
    if (result.error) return res.status(result.status).json({ error: result.error });
    await auditAuth(req, 'auth_password_reset_completed', rows[0].id);
    res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
  } catch (error) { console.error('Password reset failed:', error); res.status(500).json({ error: 'Could not reset the password.' }); }
});
router.post('/auth/logout', async (req, res) => {
  try { if (req.session.user) await auditAuth(req, 'auth_logout', req.session.user.id); } catch (error) { console.error('Logout audit failed:', error); return res.status(500).json({ error: 'Could not sign out.' }); }
  req.session.destroy(error => {
    if (error) return res.status(500).json({ error: 'Could not sign out.' });
    res.clearCookie('campusnest.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    res.json({ success: true });
  });
});
router.get('/auth/me', async (req, res) => {
  if (!req.session.user) return res.json({ user: null });
  try {
    const [rows] = await db.execute('SELECT * FROM users WHERE id=?', [req.session.user.id]);
    if (!rows.length || rows[0].account_status !== 'active' || !rows[0].is_active || rows[0].session_version !== req.session.user.session_version) {
      return req.session.destroy(error => error ? res.status(500).json({ error: 'Could not refresh account session.' }) : res.json({ user: null }));
    }
    req.session.user = publicUser(rows[0]);
    res.json({ user: req.session.user });
  } catch (error) { console.error('Session lookup failed:', error); res.status(500).json({ error: 'Could not load the current account.' }); }
});
router.patch('/profile', requireAuth, async (req, res) => {
  const allowed = ['full_name', 'phone', 'institution_id', 'programme', 'level', 'student_id', 'profile_photo'];
  const fields = allowed.filter(k => Object.prototype.hasOwnProperty.call(req.body, k));
  if (!fields.length) return res.status(400).json({ error: 'No editable profile fields supplied.' });
  if (fields.includes('phone')) {
    const [rows] = await db.execute('SELECT phone FROM users WHERE id=?', [req.session.user.id]);
    const submitted = req.body.phone ? normalizePhone(req.body.phone) : null;
    if (submitted !== rows[0]?.phone) return res.status(400).json({ error: 'Phone number changes require verification. Contact support to update your verified number.' });
    req.body.phone = submitted;
  }
  if (fields.includes('institution_id')) {
    const institutionId = req.body.institution_id === '' || req.body.institution_id == null ? null : Number(req.body.institution_id);
    if (institutionId != null) {
      if (!Number.isSafeInteger(institutionId) || institutionId < 1) return res.status(400).json({ error: 'Choose a valid institution.' });
      const [institutions] = await db.execute('SELECT institution_type FROM institutions WHERE id=? AND is_active=TRUE', [institutionId]);
      if (!institutions.length) return res.status(400).json({ error: 'Choose an active institution.' });
      const [account] = await db.execute('SELECT student_category FROM users WHERE id=?', [req.session.user.id]);
      const category = account[0]?.student_category;
      if (category && !institutionCategoryMatches[category]?.includes(institutions[0].institution_type)) return res.status(400).json({ error: 'The institution does not match your student category.' });
    }
    req.body.institution_id = institutionId;
  }
  const vals = fields.map(k => req.body[k]); await db.execute(`UPDATE users SET ${fields.map(k => `${k}=?`).join(',')} WHERE id=?`, [...vals, req.session.user.id]);
  const [rows] = await db.execute('SELECT * FROM users WHERE id=?', [req.session.user.id]); req.session.user = publicUser(rows[0]); res.json({ user: req.session.user });
});
router.get('/properties', async (req, res) => {
  const { q, town, type, min_price, max_price, institution_id, gender, amenity, sort = 'newest', page = 1 } = req.query;
  const limit = 12, offset = (Math.max(1, Number(page)) - 1) * limit, where = ["p.listing_status='published'"], args = [];
  if (q) { where.push('(p.title LIKE ? OR p.description LIKE ? OR p.address LIKE ? OR p.landmark LIKE ?)'); args.push(...Array(4).fill(`%${q}%`)); }
  if (town) { where.push('p.town LIKE ?'); args.push(`%${town}%`); }
  if (type) { where.push('p.property_type=?'); args.push(type); }
  if (institution_id) { where.push('p.institution_id=?'); args.push(institution_id); }
  if (gender) { where.push(`(p.gender_policy=? OR p.gender_policy='any')`); args.push(gender); }
  if (min_price || max_price) { where.push(`EXISTS(SELECT 1 FROM rooms rr WHERE rr.property_id=p.id AND rr.availability IN ('available','limited') AND rr.rent_amount BETWEEN ? AND ?)`); args.push(Number(min_price) || 0, Number(max_price) || 999999999); }
  if (amenity) { where.push('EXISTS(SELECT 1 FROM property_amenities pa JOIN amenities a ON a.id=pa.amenity_id WHERE pa.property_id=p.id AND a.name=?)'); args.push(amenity); }
  const order = sort === 'price_low' ? 'min_price ASC' : sort === 'price_high' ? 'min_price DESC' : sort === 'distance' ? 'p.distance_km ASC' : 'p.created_at DESC';
  const sql = `SELECT p.*,u.full_name AS owner_name,i.name AS institution_name,(SELECT MIN(r.rent_amount) FROM rooms r WHERE r.property_id=p.id AND r.availability IN ('available','limited')) AS min_price,(SELECT pi.image_path FROM property_images pi WHERE pi.property_id=p.id ORDER BY pi.is_cover DESC,pi.id LIMIT 1) AS cover_image,(SELECT AVG(rv.rating) FROM reviews rv WHERE rv.property_id=p.id AND rv.status='published') AS average_rating FROM properties p JOIN users u ON u.id=p.owner_id LEFT JOIN institutions i ON i.id=p.institution_id WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`;
  const [rows] = await db.query(sql, args); res.json(rows);
});
router.get('/properties/:id', async (req, res) => {
  const [rows] = await db.execute("SELECT p.*,u.full_name owner_name,u.phone owner_phone,u.email owner_email,i.name institution_name FROM properties p JOIN users u ON u.id=p.owner_id LEFT JOIN institutions i ON i.id=p.institution_id WHERE p.id=? AND (p.listing_status='published' OR p.owner_id=?)", [req.params.id, req.session.user?.id || 0]);
  if (!rows.length) return res.status(404).json({ error: 'Property not found.' });
  await db.execute('UPDATE properties SET view_count=view_count+1 WHERE id=?', [req.params.id]);
  const [rooms] = await db.execute('SELECT * FROM rooms WHERE property_id=? ORDER BY rent_amount', [req.params.id]);
  const [images] = await db.execute('SELECT * FROM property_images WHERE property_id=? ORDER BY is_cover DESC,id', [req.params.id]);
  const [amenities] = await db.execute('SELECT a.name,a.category FROM property_amenities pa JOIN amenities a ON a.id=pa.amenity_id WHERE pa.property_id=?', [req.params.id]);
  res.json({ ...rows[0], rooms, images, amenities });
});
router.post('/properties', requireAuth, allowRoles('landlord', 'property_manager', 'admin'), async (req, res) => {
  const { title, property_type, description, address, town, region, landmark, institution_id, gender_policy = 'any', rental_duration = 'semester', available_from, latitude, longitude, rooms = [] } = req.body;
  if (!title || !property_type || !address || !town || !region) return res.status(400).json({ error: 'Title, property type, address, town and region are required.' });
  const validPropertyTypes = ['hostel', 'private_hostel', 'school_hostel', 'self_contained', 'single_room', 'chamber_hall', 'shared_apartment', 'apartment'];
  if (!validPropertyTypes.includes(property_type)) return res.status(400).json({ error: 'Choose a valid accommodation type.' });
  if (!['any', 'male_only', 'female_only'].includes(gender_policy)) return res.status(400).json({ error: 'Choose a valid gender policy.' });
  if (!['monthly', 'semester', 'academic_year', 'flexible'].includes(rental_duration)) return res.status(400).json({ error: 'Choose a valid rental duration.' });
  if (!Array.isArray(rooms) || rooms.length < 1) return res.status(400).json({ error: 'Add at least one room.' });
  if (String(title).length > 200 || String(address).length > 255 || String(town).length > 120 || String(region).length > 100) return res.status(400).json({ error: 'One or more listing fields is too long.' });
  const hasLatitude = latitude !== undefined && latitude !== null && latitude !== '';
  const hasLongitude = longitude !== undefined && longitude !== null && longitude !== '';
  if (hasLatitude !== hasLongitude) return res.status(400).json({ error: 'Provide both latitude and longitude.' });
  const numericLatitude = hasLatitude ? Number(latitude) : null;
  const numericLongitude = hasLongitude ? Number(longitude) : null;
  if (hasLatitude && (!Number.isFinite(numericLatitude) || !Number.isFinite(numericLongitude) || numericLatitude < -90 || numericLatitude > 90 || numericLongitude < -180 || numericLongitude > 180)) {
    return res.status(400).json({ error: 'Enter valid latitude and longitude coordinates.' });
  }
  const validRoomTypes = ['single', 'double', 'triple', 'shared', 'entire_apartment', 'private_bedroom'];
  for (const room of rooms) {
    if (!room.room_code || String(room.room_code).length > 60 || !Number.isFinite(Number(room.rent_amount)) || Number(room.rent_amount) < 0) {
      return res.status(400).json({ error: 'Every room needs a valid code and non-negative rent amount.' });
    }
    if (room.room_type && !validRoomTypes.includes(room.room_type)) return res.status(400).json({ error: 'Choose a valid room type.' });
  }
  const slug = slugify(title) + '-' + crypto.randomBytes(3).toString('hex');
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const [p] = await c.execute('INSERT INTO properties(owner_id,institution_id,title,slug,property_type,description,address,town,region,landmark,latitude,longitude,gender_policy,rental_duration,available_from) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [req.session.user.id, institution_id || null, title, slug, property_type, description || '', address, town, region, landmark || null, numericLatitude, numericLongitude, gender_policy, rental_duration, available_from || null]);
    for (const room of rooms) { if (!room.room_code || Number(room.rent_amount) < 0) continue; await c.execute('INSERT INTO rooms(property_id,room_code,room_type,capacity,bathrooms,available_beds,rent_amount,deposit_amount,utilities_amount,maintenance_amount,availability,is_furnished) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [p.insertId, room.room_code, room.room_type || 'single', Number(room.capacity) || 1, Number(room.bathrooms) || 1, Number(room.available_beds) || 1, Number(room.rent_amount), Number(room.deposit_amount) || 0, Number(room.utilities_amount) || 0, Number(room.maintenance_amount) || 0, 'available', !!room.is_furnished]); }
    await c.commit(); res.status(201).json({ id: p.insertId, slug, status: 'pending_review', message: 'Listing submitted for administrator review.' });
  } catch (e) { await c.rollback(); res.status(500).json({ error: 'Could not save listing.' }); } finally { c.release(); }
});
router.post('/properties/:id/images', requireAuth, upload.array('images', 12), async (req, res) => {
  const [p] = await db.execute('SELECT owner_id FROM properties WHERE id=?', [req.params.id]);
  if (!p.length) return res.status(404).json({ error: 'Property not found.' });
  if (p[0].owner_id !== req.session.user.id && !['admin', 'moderator'].includes(req.session.user.role)) return res.status(403).json({ error: 'Not your listing.' });
  for (const f of req.files || []) await db.execute('INSERT INTO property_images(property_id,image_path) VALUES(?,?)', [req.params.id, '/uploads/properties/' + f.filename]);
  res.status(201).json({ uploaded: (req.files || []).length });
});
router.get('/my/properties', requireAuth, allowRoles('landlord', 'property_manager', 'admin'), async (req, res) => { const [rows] = await db.execute('SELECT p.*,(SELECT MIN(rent_amount) FROM rooms WHERE property_id=p.id) min_price FROM properties p WHERE owner_id=? ORDER BY created_at DESC', [req.session.user.id]); res.json(rows); });
router.patch('/properties/:id', requireAuth, async (req, res) => {
  const [p] = await db.execute('SELECT owner_id FROM properties WHERE id=?', [req.params.id]); if (!p.length) return res.status(404).json({ error: 'Not found.' });
  if (p[0].owner_id !== req.session.user.id && !['admin'].includes(req.session.user.role)) return res.status(403).json({ error: 'Not permitted.' });
  const keys = ['title', 'description', 'address', 'town', 'region', 'landmark', 'latitude', 'longitude', 'gender_policy', 'rental_duration', 'available_from']; const use = keys.filter(k => k in req.body);
  if (use.includes('latitude') || use.includes('longitude')) {
    const latitude = req.body.latitude === '' || req.body.latitude == null ? null : Number(req.body.latitude);
    const longitude = req.body.longitude === '' || req.body.longitude == null ? null : Number(req.body.longitude);
    if ((latitude === null) !== (longitude === null)) return res.status(400).json({ error: 'Provide both latitude and longitude.' });
    if (latitude !== null && (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)) return res.status(400).json({ error: 'Enter valid latitude and longitude coordinates.' });
    if (use.includes('latitude')) req.body.latitude = latitude;
    if (use.includes('longitude')) req.body.longitude = longitude;
  }
  if (use.length) await db.execute(`UPDATE properties SET ${use.map(k => `${k}=?`).join(',')},listing_status=IF(listing_status='published','pending_review',listing_status) WHERE id=?`, [...use.map(k => req.body[k]), req.params.id]);
  res.json({ success: true, message: 'Listing updated. Material changes may require re-review.' });
});
router.post('/properties/:id/favourite', requireAuth, async (req, res) => {
  const id = req.params.id; const [r] = await db.execute('SELECT 1 FROM favourites WHERE user_id=? AND property_id=?', [req.session.user.id, id]);
  if (r.length) { await db.execute('DELETE FROM favourites WHERE user_id=? AND property_id=?', [req.session.user.id, id]); return res.json({ saved: false }); }
  await db.execute('INSERT INTO favourites(user_id,property_id) VALUES(?,?)', [req.session.user.id, id]); res.json({ saved: true });
});
router.get('/my/favourites', requireAuth, async (req, res) => { const [rows] = await db.execute('SELECT p.*, (SELECT MIN(rent_amount) FROM rooms WHERE property_id=p.id) min_price FROM favourites f JOIN properties p ON p.id=f.property_id WHERE f.user_id=?', [req.session.user.id]); res.json(rows); });
router.post('/bookings', requireAuth, allowRoles('student'), async (req, res) => {
  const { room_id, move_in_date, duration = 'semester', request_type = 'reservation', student_message = '' } = req.body;
  const validDurations = ['monthly', 'semester', 'academic_year', 'flexible'];
  const validRequestTypes = ['viewing', 'reservation', 'roommate'];
  const roomId = Number(room_id);
  const moveInDate = String(move_in_date || '');
  const parsedMoveInDate = new Date(`${moveInDate}T00:00:00Z`);
  const validMoveInDate = /^\d{4}-\d{2}-\d{2}$/.test(moveInDate) && !Number.isNaN(parsedMoveInDate.getTime()) && parsedMoveInDate.toISOString().slice(0, 10) === moveInDate;
  const today = new Date();
  const todayUtc = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`;
  if (validMoveInDate && moveInDate < todayUtc) return res.status(400).json({ error: 'Move-in date cannot be in the past.' });
  if (!Number.isSafeInteger(roomId) || roomId < 1 || !validMoveInDate || !validDurations.includes(duration) || !validRequestTypes.includes(request_type) || typeof student_message !== 'string' || student_message.length > 2000) {
    return res.status(400).json({ error: 'Provide a valid room, move-in date, duration, request type and message.' });
  }
  try {
    const result = await db.withTransaction(async connection => {
      const [rooms] = await connection.execute("SELECT r.id,r.availability,p.owner_id,p.title,p.listing_status FROM rooms r JOIN properties p ON p.id=r.property_id WHERE r.id=? FOR UPDATE", [roomId]);
      if (!rooms.length || rooms[0].listing_status !== 'published' || !['available', 'limited'].includes(rooms[0].availability)) return { error: 'This room is not currently available.', status: 409 };
      const referenceCode = 'CN-' + crypto.randomBytes(5).toString('hex').toUpperCase();
      const [booking] = await connection.execute('INSERT INTO bookings(reference_code,student_id,room_id,move_in_date,duration,request_type,student_message) VALUES(?,?,?,?,?,?,?)', [referenceCode, req.session.user.id, roomId, move_in_date, duration, request_type, student_message]);
      await connection.execute('INSERT INTO notifications(user_id,title,body,category,link_url) VALUES(?,?,?,?,?)', [rooms[0].owner_id, 'New accommodation request', `A student has submitted a ${request_type} request for ${rooms[0].title}.`, 'booking', '/dashboard']);
      return { id: booking.insertId, reference_code: referenceCode, status: 'pending' };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result);
  } catch (error) {
    console.error('Booking request failed:', error);
    res.status(500).json({ error: 'Could not create the booking request.' });
  }
});
router.get('/my/bookings', requireAuth, async (req, res) => {
  const role = req.session.user.role;
  const sql = role === 'student' ? 'SELECT b.*,p.id AS property_id,p.title,r.room_code,u.full_name AS other_party FROM bookings b JOIN rooms r ON r.id=b.room_id JOIN properties p ON p.id=r.property_id JOIN users u ON u.id=p.owner_id WHERE b.student_id=? ORDER BY b.created_at DESC' : 'SELECT b.*,p.id AS property_id,p.title,r.room_code,u.full_name AS other_party FROM bookings b JOIN rooms r ON r.id=b.room_id JOIN properties p ON p.id=r.property_id JOIN users u ON u.id=b.student_id WHERE p.owner_id=? ORDER BY b.created_at DESC';
  const [rows] = await db.execute(sql, [req.session.user.id]); res.json(rows);
});
router.patch('/bookings/:id/status', requireAuth, async (req, res) => {
  const { status, landlord_note, inspection_mode, inspection_at } = req.body;
  const allowed = ['approved', 'rejected', 'inspection_scheduled', 'awaiting_student_acceptance', 'confirmed', 'cancelled', 'completed'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid booking status.' });
  const bookingId = Number(req.params.id);
  if (!Number.isSafeInteger(bookingId) || bookingId < 1) return res.status(400).json({ error: 'Invalid booking ID.' });
  try {
    const result = await db.withTransaction(async connection => {
      const [rows] = await connection.execute('SELECT b.*,p.owner_id,p.title FROM bookings b JOIN rooms r ON r.id=b.room_id JOIN properties p ON p.id=r.property_id WHERE b.id=? FOR UPDATE', [bookingId]);
      if (!rows.length) return { error: 'Booking not found.', status: 404 };
      const booking = rows[0], isOwner = booking.owner_id === req.session.user.id, isStudent = booking.student_id === req.session.user.id, isAdmin = ['admin', 'moderator'].includes(req.session.user.role);
      if (!isOwner && !isStudent && !isAdmin) return { error: 'Not permitted.', status: 403 };
      if (['approved', 'rejected', 'inspection_scheduled', 'awaiting_student_acceptance'].includes(status) && !isOwner && !isAdmin) return { error: 'Only the property owner can make this decision.', status: 403 };
      if (status === 'confirmed' && !isStudent && !isAdmin) return { error: 'The student must confirm after inspection and agreement.', status: 403 };

      const ownerTransitions = { pending: ['approved', 'rejected', 'inspection_scheduled', 'awaiting_student_acceptance'], approved: ['rejected', 'inspection_scheduled', 'awaiting_student_acceptance'], inspection_scheduled: ['rejected', 'awaiting_student_acceptance'] };
      const studentTransitions = { pending: ['cancelled'], approved: ['confirmed', 'cancelled'], inspection_scheduled: ['confirmed', 'cancelled'], awaiting_student_acceptance: ['confirmed', 'cancelled'] };
      if (isOwner && !isAdmin && !ownerTransitions[booking.status]?.includes(status)) return { error: 'This booking can no longer be updated to that status.', status: 409 };
      if (isStudent && !isAdmin && !studentTransitions[booking.status]?.includes(status)) return { error: 'This booking can no longer be updated to that status.', status: 409 };
      if (isAdmin && booking.status === 'confirmed' && status === 'confirmed') return { error: 'This booking is already confirmed.', status: 409 };

      if (status === 'confirmed') {
        const [rooms] = await connection.execute('SELECT availability FROM rooms WHERE id=? FOR UPDATE', [booking.room_id]);
        if (!rooms.length || !['available', 'limited'].includes(rooms[0].availability)) return { error: 'This room has already been reserved or is unavailable.', status: 409 };
        await connection.execute("UPDATE rooms SET availability='reserved' WHERE id=?", [booking.room_id]);
      }
      await connection.execute('UPDATE bookings SET status=?,landlord_note=COALESCE(?,landlord_note),inspection_mode=COALESCE(?,inspection_mode),inspection_at=COALESCE(?,inspection_at) WHERE id=?', [status, landlord_note || null, inspection_mode || null, inspection_at || null, booking.id]);
      const recipient = isOwner ? booking.student_id : booking.owner_id;
      await connection.execute('INSERT INTO notifications(user_id,title,body,category,link_url) VALUES(?,?,?,?,?)', [recipient, 'Booking updated', `Your request for ${booking.title} is now ${status.replaceAll('_', ' ')}.`, 'booking', '/dashboard']);
      return { success: true, status };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result);
  } catch (error) {
    console.error('Booking status update failed:', error);
    res.status(500).json({ error: 'Could not update the booking status.' });
  }
});
router.get('/roommates', requireAuth, async (req, res) => {
  const [rows] = await db.query("SELECT u.id,u.full_name,u.institution_id,u.programme,u.level,rp.* FROM roommate_profiles rp JOIN users u ON u.id=rp.user_id WHERE rp.visibility='visible' AND u.is_active=1 AND u.id<>? ORDER BY rp.created_at DESC LIMIT 100", [req.session.user.id]); res.json(rows);
});
router.put('/roommates/profile', requireAuth, async (req, res) => {
  const v = req.body;
  const budgetMin = v.budget_min === '' || v.budget_min == null ? null : Number(v.budget_min);
  const budgetMax = v.budget_max === '' || v.budget_max == null ? null : Number(v.budget_max);
  if (!['any', 'male', 'female'].includes(v.gender_preference || 'any')) return res.status(400).json({ error: 'Choose a valid gender preference.' });
  if (!['quiet', 'moderate', 'social', 'any'].includes(v.study_habits || 'any')) return res.status(400).json({ error: 'Choose valid study habits.' });
  if (!['visible', 'hidden'].includes(v.visibility || 'visible')) return res.status(400).json({ error: 'Choose a valid profile visibility.' });
  if (budgetMin != null && (!Number.isFinite(budgetMin) || budgetMin < 0)) return res.status(400).json({ error: 'Minimum budget must be zero or greater.' });
  if (budgetMax != null && (!Number.isFinite(budgetMax) || budgetMax < 0)) return res.status(400).json({ error: 'Maximum budget must be zero or greater.' });
  if (budgetMin != null && budgetMax != null && budgetMax < budgetMin) return res.status(400).json({ error: 'Maximum budget cannot be lower than minimum budget.' });
  await db.execute(`INSERT INTO roommate_profiles(user_id,gender_preference,study_habits,lifestyle,smoking,budget_min,budget_max,preferred_town,move_in_date,bio,visibility) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE gender_preference=VALUES(gender_preference),study_habits=VALUES(study_habits),lifestyle=VALUES(lifestyle),smoking=VALUES(smoking),budget_min=VALUES(budget_min),budget_max=VALUES(budget_max),preferred_town=VALUES(preferred_town),move_in_date=VALUES(move_in_date),bio=VALUES(bio),visibility=VALUES(visibility)`, [req.session.user.id, v.gender_preference || 'any', v.study_habits || 'any', v.lifestyle || '', v.smoking || 'no', budgetMin, budgetMax, v.preferred_town || null, v.move_in_date || null, String(v.bio || '').slice(0, 2000), v.visibility || 'visible']);
  res.json({ success: true });
});
router.post('/roommates/:id/request', requireAuth, async (req, res) => {
  const recipientId = Number(req.params.id);
  if (!Number.isSafeInteger(recipientId) || recipientId < 1) return res.status(400).json({ error: 'Invalid roommate profile.' });
  if (recipientId === req.session.user.id) return res.status(400).json({ error: 'You cannot request yourself.' });
  const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
  if (req.body.message != null && typeof req.body.message !== 'string') return res.status(400).json({ error: 'Request message must be text.' });
  const [r] = await db.execute("SELECT user_id FROM roommate_profiles WHERE user_id=? AND visibility='visible'", [req.params.id]); if (!r.length) return res.status(404).json({ error: 'Profile unavailable.' });
  const [existing] = await db.execute("SELECT id FROM roommate_requests WHERE sender_id=? AND recipient_id=? AND status IN ('pending','accepted')", [req.session.user.id, recipientId]);
  if (existing.length) return res.status(409).json({ error: 'A roommate request is already pending or accepted.' });
  await db.execute('INSERT INTO roommate_requests(sender_id,recipient_id,message) VALUES(?,?,?)', [req.session.user.id, recipientId, message || 'I would like to connect about accommodation.']);
  await notify(recipientId, 'Roommate request', `${req.session.user.full_name} sent you a roommate request.`, 'roommate', '/dashboard'); res.status(201).json({ success: true });
});
router.get('/roommate-requests', requireAuth, async (req, res) => { const [rows] = await db.execute('SELECT rr.*,u.full_name sender_name FROM roommate_requests rr JOIN users u ON u.id=rr.sender_id WHERE rr.recipient_id=? ORDER BY rr.created_at DESC', [req.session.user.id]); res.json(rows); });
router.post('/conversations', requireAuth, async (req, res) => {
  const { recipient_id, property_id, booking_id, body } = req.body;
  const recipientId = Number(recipient_id);
  const messageBody = String(body || '').trim();
  if (!Number.isSafeInteger(recipientId) || recipientId < 1 || recipientId === req.session.user.id || !messageBody) {
    return res.status(400).json({ error: 'Choose a valid recipient and enter a message.' });
  }
  if (messageBody.length > 5000) return res.status(400).json({ error: 'Message must be 5000 characters or fewer.' });
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const [recipient] = await c.execute('SELECT id FROM users WHERE id=? AND is_active=TRUE', [recipientId]);
    if (!recipient.length) {
      await c.rollback();
      return res.status(404).json({ error: 'Recipient account not found.' });
    }
    const [r] = await c.execute('INSERT INTO conversations(property_id,booking_id) VALUES(?,?)', [property_id || null, booking_id || null]);
    await c.execute('INSERT INTO conversation_members(conversation_id,user_id) VALUES(?,?),(?,?)', [r.insertId, req.session.user.id, r.insertId, recipientId]);
    await c.execute('INSERT INTO messages(conversation_id,sender_id,body) VALUES(?,?,?)', [r.insertId, req.session.user.id, messageBody]);
    await c.commit();
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    await c.rollback();
    console.error('Could not start conversation:', e);
    res.status(500).json({ error: 'Could not start conversation.' });
  } finally { c.release(); }
});
router.get('/conversations', requireAuth, async (req, res) => { const [rows] = await db.execute('SELECT c.id,c.property_id,c.booking_id,MAX(m.created_at) last_message, (SELECT body FROM messages WHERE conversation_id=c.id ORDER BY id DESC LIMIT 1) last_body FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id LEFT JOIN messages m ON m.conversation_id=c.id WHERE cm.user_id=? GROUP BY c.id ORDER BY last_message DESC', [req.session.user.id]); res.json(rows); });
router.get('/conversations/:id/messages', requireAuth, async (req, res) => {
  const [member] = await db.execute('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?', [req.params.id, req.session.user.id]); if (!member.length) return res.status(403).json({ error: 'Not a member.' });
  const [rows] = await db.execute('SELECT m.*,u.full_name sender_name FROM messages m JOIN users u ON u.id=m.sender_id WHERE conversation_id=? ORDER BY m.created_at', [req.params.id]); res.json(rows);
});
router.post('/conversations/:id/messages', requireAuth, async (req, res) => {
  const [member] = await db.execute('SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?', [req.params.id, req.session.user.id]); if (!member.length) return res.status(403).json({ error: 'Not a member.' });
  const body = String(req.body.body || '').trim(); if (!body) return res.status(400).json({ error: 'Message cannot be empty.' }); if (body.length > 5000) return res.status(400).json({ error: 'Message must be 5000 characters or fewer.' });
  await db.execute('INSERT INTO messages(conversation_id,sender_id,body) VALUES(?,?,?)', [req.params.id, req.session.user.id, body]); res.status(201).json({ success: true });
});
router.get('/notifications', requireAuth, async (req, res) => { const [rows] = await db.execute('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100', [req.session.user.id]); res.json(rows); });
router.patch('/notifications/:id/read', requireAuth, async (req, res) => { await db.execute('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [req.params.id, req.session.user.id]); res.json({ success: true }); });
router.post('/reviews', requireAuth, allowRoles('student'), async (req, res) => {
  const { property_id, rating, cleanliness, security, comment } = req.body;
  const numericRating = Number(rating);
  if (!Number.isSafeInteger(Number(property_id)) || !Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) return res.status(400).json({ error: 'Provide a valid property and rating between 1 and 5.' });
  for (const score of [cleanliness, security]) {
    if (score != null && (!Number.isInteger(Number(score)) || Number(score) < 1 || Number(score) > 5)) return res.status(400).json({ error: 'Cleanliness and security ratings must be between 1 and 5.' });
  }
  if (comment != null && (typeof comment !== 'string' || comment.length > 2000)) return res.status(400).json({ error: 'Review comment must be 2000 characters or fewer.' });
  const [b] = await db.execute("SELECT 1 FROM bookings b JOIN rooms r ON r.id=b.room_id WHERE b.student_id=? AND r.property_id=? AND b.status IN ('confirmed','completed')", [req.session.user.id, property_id]); if (!b.length) return res.status(403).json({ error: 'Only students with a confirmed booking can review this property.' });
  try { await db.execute('INSERT INTO reviews(property_id,student_id,rating,cleanliness,security,comment) VALUES(?,?,?,?,?,?)', [property_id, req.session.user.id, numericRating, cleanliness || null, security || null, String(comment || '').trim()]); res.status(201).json({ success: true, status: 'pending' }); } catch (e) { res.status(409).json({ error: 'You have already reviewed this property.' }); }
});
router.post('/reports', requireAuth, async (req, res) => {
  const { property_id, reported_user_id, reason, details } = req.body;
  const allowedReasons = ['fake_listing', 'misleading_price', 'safety', 'fraud', 'harassment', 'other'];
  if (!allowedReasons.includes(reason)) return res.status(400).json({ error: 'Please select a valid report reason.' });
  if (details != null && (typeof details !== 'string' || details.length > 2000)) return res.status(400).json({ error: 'Report details must be 2000 characters or fewer.' });
  if (property_id != null) {
    if (!Number.isSafeInteger(Number(property_id)) || Number(property_id) < 1) return res.status(400).json({ error: 'Invalid property.' });
    const [properties] = await db.execute('SELECT id FROM properties WHERE id=?', [Number(property_id)]);
    if (!properties.length) return res.status(404).json({ error: 'Property not found.' });
  }
  if (reported_user_id != null) {
    if (!Number.isSafeInteger(Number(reported_user_id)) || Number(reported_user_id) < 1) return res.status(400).json({ error: 'Invalid reported user.' });
    const [users] = await db.execute('SELECT id FROM users WHERE id=?', [Number(reported_user_id)]);
    if (!users.length) return res.status(404).json({ error: 'Reported user not found.' });
  }
  await db.execute('INSERT INTO reports(reporter_id,property_id,reported_user_id,reason,details) VALUES(?,?,?,?,?)', [req.session.user.id, property_id || null, reported_user_id || null, reason, String(details || '').trim()]);
  res.status(201).json({ success: true });
});
router.post('/payments/report', requireAuth, async (req, res) => {
  const { booking_id, amount, payment_method, reference_note } = req.body;
  const numericAmount = Number(amount);
  if (!Number.isSafeInteger(Number(booking_id)) || Number(booking_id) < 1 || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'Provide a valid booking and payment amount.' });
  }
  if (reference_note != null && (typeof reference_note !== 'string' || reference_note.length > 500)) return res.status(400).json({ error: 'Payment reference must be 500 characters or fewer.' });
  if (payment_method != null && (typeof payment_method !== 'string' || payment_method.length > 80)) return res.status(400).json({ error: 'Payment method must be 80 characters or fewer.' });
  const [b] = await db.execute("SELECT b.id,p.owner_id FROM bookings b JOIN rooms r ON r.id=b.room_id JOIN properties p ON p.id=r.property_id WHERE b.id=? AND b.student_id=? AND b.status='confirmed'", [booking_id, req.session.user.id]);
  if (!b.length) return res.status(403).json({ error: 'Payment reporting is available for your confirmed booking only.' });
  await db.execute('INSERT INTO payment_records(booking_id,student_id,amount,payment_method,reference_note) VALUES(?,?,?,?,?)', [booking_id, req.session.user.id, numericAmount, payment_method || 'Direct to landlord', String(reference_note || '').trim() || null]);
  await notify(b[0].owner_id, 'Payment reported', 'A student has reported a rent payment. Please verify it directly.', 'payment', '/dashboard'); res.status(201).json({ success: true, note: 'This is a student-reported payment, not a verified receipt.' });
});
router.get('/admin/overview', requireAuth, allowRoles('admin', 'moderator', 'university_admin'), async (req, res) => {
  const [[users]] = await db.query('SELECT COUNT(*) total FROM users'); const [[props]] = await db.query('SELECT COUNT(*) total FROM properties'); const [[pending]] = await db.query("SELECT COUNT(*) total FROM properties WHERE listing_status='pending_review'"); const [[bookings]] = await db.query('SELECT COUNT(*) total FROM bookings'); const [[reports]] = await db.query("SELECT COUNT(*) total FROM reports WHERE status IN ('open','investigating')"); res.json({ users: users.total, properties: props.total, pendingListings: pending.total, bookings: bookings.total, openReports: reports.total });
});
router.get('/admin/properties', requireAuth, allowRoles('admin', 'moderator', 'university_admin'), async (req, res) => { const [rows] = await db.query("SELECT p.*,u.full_name owner_name FROM properties p JOIN users u ON u.id=p.owner_id WHERE p.listing_status<>'published' ORDER BY p.created_at"); res.json(rows); });
router.patch('/admin/properties/:id/review', requireAuth, allowRoles('admin', 'moderator'), async (req, res) => {
  const { decision, note } = req.body; if (!['published', 'rejected', 'suspended'].includes(decision)) return res.status(400).json({ error: 'Invalid decision.' });
  const propertyId = Number(req.params.id);
  if (!Number.isSafeInteger(propertyId) || propertyId < 1) return res.status(400).json({ error: 'Invalid property ID.' });
  const [property] = await db.execute('SELECT id FROM properties WHERE id=?', [propertyId]);
  if (!property.length) return res.status(404).json({ error: 'Property not found.' });
  await db.execute(`UPDATE properties SET listing_status=?,verification_status=IF(?='published','documents_reviewed',verification_status) WHERE id=?`, [decision, decision, req.params.id]);
  await db.execute('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)', [req.session.user.id, 'property_review', 'property', req.params.id, JSON.stringify({ decision, note })]); res.json({ success: true });
});
router.get('/admin/reports', requireAuth, allowRoles('admin', 'moderator'), async (req, res) => { const [rows] = await db.query('SELECT r.*,u.full_name reporter,p.title property_title FROM reports r JOIN users u ON u.id=r.reporter_id LEFT JOIN properties p ON p.id=r.property_id ORDER BY r.created_at DESC'); res.json(rows); });
router.patch('/admin/reports/:id', requireAuth, allowRoles('admin', 'moderator'), async (req, res) => {
  const reportId = Number(req.params.id);
  if (!Number.isSafeInteger(reportId) || reportId < 1) return res.status(400).json({ error: 'Invalid report ID.' });
  if (!['open', 'investigating', 'resolved', 'dismissed'].includes(req.body.status)) return res.status(400).json({ error: 'Invalid report status.' });
  if (req.body.resolution_note != null && (typeof req.body.resolution_note !== 'string' || req.body.resolution_note.length > 2000)) return res.status(400).json({ error: 'Resolution note must be 2000 characters or fewer.' });
  const [result] = await db.execute('UPDATE reports SET status=?,resolution_note=?,resolved_by=? WHERE id=?', [req.body.status, req.body.resolution_note || '', req.session.user.id, reportId]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Report not found.' });
  res.json({ success: true });
});
router.get('/admin/users', requireAuth, allowRoles('admin'), async (req, res) => {
  const search = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const where = [];
  const args = [];
  if (search) {
    where.push('(full_name LIKE ? OR email LIKE ? OR phone LIKE ?)');
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (['pending_verification', 'active', 'suspended'].includes(status)) {
    where.push('account_status=?');
    args.push(status);
  }
  const sql = `SELECT id,full_name,email,phone,role,student_category,guardian_name,guardian_phone,guardian_consent,is_verified,is_active,email_verified,phone_verified,account_status,created_at FROM users${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 300`;
  const [rows] = await db.query(sql, args);
  res.json(rows);
});
router.patch('/admin/users/:id', requireAuth, allowRoles('admin'), async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId < 1) return res.status(400).json({ error: 'Invalid user ID.' });
  if (userId === req.session.user.id && ('role' in req.body || 'is_active' in req.body)) {
    return res.status(400).json({ error: 'Administrators cannot change their own role or activation status.' });
  }
  const fields = [], values = [];
  if ('is_active' in req.body) {
    if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ error: 'is_active must be a boolean.' });
    fields.push('is_active=?', 'session_version=session_version+1', "account_status=CASE WHEN ?=FALSE THEN 'suspended' WHEN email_verified=TRUE AND (?=TRUE OR phone IS NULL OR phone_verified=TRUE) THEN 'active' ELSE 'pending_verification' END");
    values.push(req.body.is_active, req.body.is_active, !phoneVerificationEnabled());
  }
  if ('is_verified' in req.body) { if (typeof req.body.is_verified !== 'boolean') return res.status(400).json({ error: 'is_verified must be a boolean.' }); fields.push('is_verified=?'); values.push(req.body.is_verified); }
  if ('role' in req.body) {
    const allowedRoles = ['student', 'landlord', 'property_manager', 'guardian', 'moderator', 'university_admin'];
    if (!allowedRoles.includes(req.body.role)) return res.status(400).json({ error: 'Invalid role.' });
    fields.push('role=?', 'session_version=session_version+1');
    values.push(req.body.role);
  }
  if ('account_status' in req.body) {
    if (!['active', 'suspended', 'pending_verification'].includes(req.body.account_status)) return res.status(400).json({ error: 'Invalid account status.' });
    fields.push('is_active=?', 'session_version=session_version+1', 'account_status=?');
    values.push(req.body.account_status !== 'suspended', req.body.account_status);
  }
  if (!fields.length) return res.status(400).json({ error: 'No supported change.' });
  await db.execute(`UPDATE users SET ${fields.join(',')} WHERE id=?`, [...values, userId]);
  await auditAuth(req, 'admin_user_status_changed', userId, { is_active: req.body.is_active, role: req.body.role, account_status: req.body.account_status });
  res.json({ success: true });
});
router.get('/admin/analytics', requireAuth, allowRoles('admin', 'university_admin'), async (req, res) => {
  const [byTown] = await db.query(`SELECT town,COUNT(*) properties FROM properties WHERE listing_status='published' GROUP BY town ORDER BY properties DESC LIMIT 10`);
  const [byType] = await db.query('SELECT property_type,COUNT(*) total FROM properties GROUP BY property_type');
  const [monthly] = await db.query("SELECT DATE_FORMAT(created_at,'%Y-%m') month,COUNT(*) bookings FROM bookings GROUP BY month ORDER BY month DESC LIMIT 12"); res.json({ byTown, byType, monthly });
});
module.exports = router;
