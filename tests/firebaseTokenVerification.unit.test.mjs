import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { verifyTrustedGoogleToken } from '../src/lib/firebaseTokenVerification.ts';

const project = 'tarawa-ride-web-test';
const claims = {
  uid: 'synthetic-uid',
  aud: project,
  iss: `https://securetoken.google.com/${project}`,
  email: 'synthetic@example.test',
  email_verified: true,
  firebase: { sign_in_provider: 'google.com' },
};

test('Firebase verification requests revocation and disabled-account checks', async () => {
  let received;
  const result = await verifyTrustedGoogleToken('synthetic-token', project, async (...args) => {
    received = args;
    return claims;
  });
  assert.deepEqual(received, ['synthetic-token', true]);
  assert.equal(result, claims);
});

test('revoked, disabled, and unavailable Firebase verification fail closed', async () => {
  for (const code of ['auth/id-token-revoked', 'auth/user-disabled', 'auth/internal-error']) {
    const result = await verifyTrustedGoogleToken('synthetic-token', project, async () => {
      throw Object.assign(new Error('synthetic failure'), { code });
    });
    assert.equal(result, null);
  }
});

test('only verified Google identities from the configured project are accepted', async () => {
  for (const change of [
    { aud: 'other-project' },
    { iss: 'https://securetoken.google.com/other-project' },
    { firebase: { sign_in_provider: 'password' } },
    { email_verified: false },
    { email: '' },
    { uid: '' },
  ]) {
    assert.equal(await verifyTrustedGoogleToken('synthetic-token', project, async () => ({ ...claims, ...change })), null);
  }
});

test('cryptographically signed wrong-project, expired, and invalid-issuer fixtures fail closed', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const sign = (payload) => {
    const header = encode({ alg: 'RS256', typ: 'JWT' });
    const body = encode(payload);
    const signingInput = `${header}.${body}`;
    const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
    return `${signingInput}.${signature}`;
  };
  const verifySigned = async (token, checkRevoked) => {
    assert.equal(checkRevoked, true);
    const [header, body, signature] = token.split('.');
    assert.equal(crypto.verify('RSA-SHA256', Buffer.from(`${header}.${body}`), publicKey, Buffer.from(signature, 'base64url')), true);
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp <= Math.floor(Date.now() / 1000)) throw new Error('expired');
    return payload;
  };
  const now = Math.floor(Date.now() / 1000);
  const wrongProject = sign({ ...claims, aud: 'phat-gamma-bg33w', iss: 'https://securetoken.google.com/phat-gamma-bg33w', exp: now + 3600 });
  const expired = sign({ ...claims, exp: now - 1 });
  const wrongIssuer = sign({ ...claims, iss: 'https://example.invalid/issuer', exp: now + 3600 });
  assert.equal(await verifyTrustedGoogleToken(wrongProject, project, verifySigned), null);
  assert.equal(await verifyTrustedGoogleToken(expired, project, verifySigned), null);
  assert.equal(await verifyTrustedGoogleToken(wrongIssuer, project, verifySigned), null);
});

test('missing configured project never invokes Firebase', async () => {
  let called = false;
  const result = await verifyTrustedGoogleToken('synthetic-token', undefined, async () => {
    called = true;
    return claims;
  });
  assert.equal(result, null);
  assert.equal(called, false);
});