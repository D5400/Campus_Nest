const test = require('node:test');
const assert = require('node:assert/strict');

process.env.OTP_HASH_SECRET = 'test-otp-secret-with-more-than-32-characters';
const { hashCode } = require('../src/services/auth-codes');

test('OTP hashes are deterministic HMAC SHA-256 values', () => {
  const hash = hashCode('123456');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, hashCode('123456'));
  assert.notEqual(hash, hashCode('654321'));
});
