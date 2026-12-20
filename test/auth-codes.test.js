const test = require('node:test');
const assert = require('node:assert/strict');

process.env.OTP_HASH_SECRET = 'test-otp-secret-with-more-than-32-characters';
const { hashCode, getDeliveryMode } = require('../src/services/auth-codes');

test('OTP hashes are deterministic HMAC SHA-256 values', () => {
  const hash = hashCode('123456');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, hashCode('123456'));
  assert.notEqual(hash, hashCode('654321'));
});

test('delivery mode reports local development instead of implying a message was sent', () => {
  const keys = ['NODE_ENV', 'DEV_OTP_MODE', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = 'development';
    process.env.DEV_OTP_MODE = 'true';
    for (const key of keys.slice(2)) delete process.env[key];
    assert.equal(getDeliveryMode('email'), 'development_terminal');
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});

test('delivery mode reports unconfigured and configured SMTP delivery', () => {
  const keys = ['NODE_ENV', 'DEV_OTP_MODE', 'EMAIL_PROVIDER', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = 'development';
    process.env.DEV_OTP_MODE = 'false';
    process.env.EMAIL_PROVIDER = 'smtp';
    for (const key of keys.slice(3)) delete process.env[key];
    assert.equal(getDeliveryMode('email'), 'unconfigured');
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_USER = 'user';
    process.env.SMTP_PASSWORD = 'password';
    process.env.SMTP_FROM = 'Campus Nest <noreply@example.test>';
    assert.equal(getDeliveryMode('email'), 'smtp');
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});

test('delivery mode supports Resend email and disabled SMS', () => {
  const keys = ['NODE_ENV', 'DEV_OTP_MODE', 'EMAIL_PROVIDER', 'RESEND_API_KEY', 'RESEND_FROM', 'SMS_ENABLED'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = 'development';
    process.env.DEV_OTP_MODE = 'false';
    process.env.EMAIL_PROVIDER = 'resend';
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM = 'Campus Nest <no-reply@example.test>';
    process.env.SMS_ENABLED = 'false';
    assert.equal(getDeliveryMode('email'), 'resend');
    assert.equal(getDeliveryMode('phone'), 'disabled');
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});
