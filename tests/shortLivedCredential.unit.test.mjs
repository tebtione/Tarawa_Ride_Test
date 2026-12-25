import assert from 'node:assert/strict';
import test from 'node:test';
import { ShortLivedImpersonatedCredential } from '../src/lib/shortLivedCredential.ts';

test('short-lived credential caches before expiry and fails closed when expired', async () => {
  let calls = 0;
  const now = Date.now();
  const credential = new ShortLivedImpersonatedCredential(async () => {
    calls += 1;
    return { accessToken: 'synthetic-access-token', expiresAtMs: now + 120_000 };
  });
  const first = await credential.getAccessToken();
  const second = await credential.getAccessToken();
  assert.equal(first.access_token, 'synthetic-access-token');
  assert.equal(second.access_token, 'synthetic-access-token');
  assert.equal(calls, 1);
});

test('short-lived credential rejects unavailable or expired tokens', async () => {
  const now = Date.now();
  await assert.rejects(new ShortLivedImpersonatedCredential(async () => ({ accessToken: '', expiresAtMs: now + 60_000 })).getAccessToken(), /unavailable|expired/);
  await assert.rejects(new ShortLivedImpersonatedCredential(async () => ({ accessToken: 'synthetic', expiresAtMs: now - 1 })).getAccessToken(), /unavailable|expired/);
});
