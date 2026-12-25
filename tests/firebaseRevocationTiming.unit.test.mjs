import assert from 'node:assert/strict';
import test from 'node:test';

function isRevoked(authTimeSeconds, validAfterUtc) {
  if (!validAfterUtc) return false;
  return authTimeSeconds * 1000 < new Date(validAfterUtc).getTime();
}

function classifyVerificationError(errorCode) {
  if (errorCode === 'auth/id-token-revoked') return 'revoked';
  if (errorCode === 'auth/user-disabled') return 'disabled';
  if (errorCode) return 'verification-error';
  return 'accepted';
}

test('same-second token issuance and revocation remains valid', () => {
  const validAfter = '2026-12-22T17:38:35Z';
  const authTime = Math.floor(Date.parse(validAfter) / 1000);
  assert.equal(isRevoked(authTime, validAfter), false);
});

test('token minted before revocation is rejected by auth_time comparison', () => {
  const validAfter = '2026-12-22T17:38:35Z';
  const authTime = Math.floor(Date.parse(validAfter) / 1000) - 1;
  assert.equal(isRevoked(authTime, validAfter), true);
});

test('verification errors are distinguished from revocation and disabled account', () => {
  assert.equal(classifyVerificationError('auth/id-token-revoked'), 'revoked');
  assert.equal(classifyVerificationError('auth/user-disabled'), 'disabled');
  assert.equal(classifyVerificationError('auth/network-error'), 'verification-error');
  assert.equal(classifyVerificationError(null), 'accepted');
});
