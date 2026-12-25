import assert from 'node:assert/strict';
import test from 'node:test';

function validateImpersonatedCredential(input) {
  if (!input.serviceAccountEmail || !input.serviceAccountEmail.endsWith('@tarawa-ride-web-test.iam.gserviceaccount.com')) return false;
  if (!input.projectId || input.projectId !== 'tarawa-ride-web-test') return false;
  if (!input.expiresInSeconds || input.expiresInSeconds > 3600) return false;
  if (!input.scopes.every((scope) => ['firebase','identitytoolkit','cloud-platform'].some((allowed) => scope.includes(allowed)))) return false;
  return true;
}

test('rehearsal impersonated credential stays project, service-account and lifetime bounded', () => {
  assert.equal(validateImpersonatedCredential({
    serviceAccountEmail: 'tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com',
    projectId: 'tarawa-ride-web-test', expiresInSeconds: 3600,
    scopes: ['https://www.googleapis.com/auth/firebase','https://www.googleapis.com/auth/cloud-platform'],
  }), true);
  assert.equal(validateImpersonatedCredential({
    serviceAccountEmail: 'owner@tarawa-ride-web-test.iam.gserviceaccount.com',
    projectId: 'phat-gamma-bg33w', expiresInSeconds: 86400,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  }), false);
});
