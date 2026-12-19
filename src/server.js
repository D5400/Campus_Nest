require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const db = require('./db');
const api = require('./routes/api');
const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET || 'development-only-change-this-secret';
const otpHashSecret = process.env.OTP_HASH_SECRET || process.env.SESSION_SECRET || 'development-only-change-this-secret';
if (isProduction && (sessionSecret.length < 32 || sessionSecret === 'development-only-change-this-secret' || sessionSecret === 'replace-with-a-long-random-secret' || !process.env.OTP_HASH_SECRET || otpHashSecret.length < 32 || otpHashSecret === 'replace-with-a-different-long-random-secret' || otpHashSecret === sessionSecret)) {
  throw new Error('Production requires unique session and OTP hashing secrets of at least 32 characters.');
}
if (isProduction && process.env.DEV_OTP_MODE === 'true') {
  throw new Error('DEV_OTP_MODE must be disabled in production.');
}
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
else if (/^\d+$/.test(process.env.TRUST_PROXY || '')) app.set('trust proxy', Number(process.env.TRUST_PROXY));
const uploadRoot = path.resolve(process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(uploadRoot, { recursive: true });
const sessionStore = new MySQLStore({ host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'campus_nest', clearExpired: true, checkExpirationInterval: 900000, expiration: 30 * 24 * 60 * 60 * 1000 });
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  const referer = req.get('referer');
  if (!origin && !referer) return next();
  let requestOrigin;
  try {
    requestOrigin = new URL(origin || referer).origin;
  } catch {
    return res.status(403).json({ error: 'Request origin is invalid.' });
  }
  const allowedOrigins = new Set();
  try {
    if (process.env.BASE_URL) allowedOrigins.add(new URL(process.env.BASE_URL).origin);
  } catch {
    return res.status(500).json({ error: 'Server origin configuration is invalid.' });
  }
  try {
    allowedOrigins.add(new URL(`${req.protocol}://${req.get('host')}`).origin);
  } catch {
    return res.status(403).json({ error: 'Request origin is invalid.' });
  }
  if (!allowedOrigins.has(requestOrigin)) return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
  next();
});
app.use(session({ name: 'campusnest.sid', secret: sessionSecret, resave: false, saveUninitialized: false, store: sessionStore, cookie: { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 86400000 } }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many authentication attempts. Please wait before trying again.' } }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api', api);
app.use('/uploads', express.static(uploadRoot, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, '../public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '../public/index.html')));
app.use((err, req, res, next) => { console.error(err); res.status(400).json({ error: err.message || 'Request failed.' }); });
async function start() {
  try {
    await db.query('SELECT 1');
    const host = process.env.HOST || '0.0.0.0';
    app.listen(port, host, () => console.log(`Campus Nest running on http://${host}:${port} (localhost: http://localhost:${port})`));
  } catch (e) {
    console.error('Database connection failed. Import database/schema.sql and check .env.', e.message);
    process.exitCode = 1;
  }
}
module.exports = { app, start };
if (require.main === module) start();
