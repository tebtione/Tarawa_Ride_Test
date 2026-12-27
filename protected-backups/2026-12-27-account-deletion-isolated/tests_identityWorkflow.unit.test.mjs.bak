import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { validateIdentityProof, canApproveIdentityMapping, isSafeNewPassengerProvisioning } from '../src/lib/identityApproval.ts';
import { isSessionPayloadActive, canRevalidateWebSocket } from '../src/lib/sessionSecurity.ts';
import { planCanonicalAccountDeletion } from '../src/lib/accountDeletion.ts';

const project = 'tarawa-ride-web-test';
const validProof = {
  projectId: project,
  firebaseUid: 'synthetic-firebase-uid',
  emailVerified: true,
  verifiedEmail: 'synthetic@example.test',
  provider: 'google.com',
  issuer: `https://securetoken.google.com/${project}`,
  audience: project,
  evidenceType: 'existing-canonical-session',
};

test('identity approval accepts only trusted verified Google proof', () => {
  assert.equal(validateIdentityProof(validProof, project), true);
  assert.equal(validateIdentityProof({ ...validProof, projectId: 'phat-gamma-bg33w' }, project), false);
  assert.equal(validateIdentityProof({ ...validProof, emailVerified: false }, project), false);
  assert.equal(validateIdentityProof({ ...validProof, provider: 'password' }, project), false);
});

test('privileged mapping approval cannot be self-approved or passanger-approved', () => {
  assert.equal(canApproveIdentityMapping({ reviewerRole: 'owner', reviewerUid: 'owner', targetCanonicalUid: 'target', targetRole: 'owner', evidenceType: 'owner-bootstrap' }), true);
  assert.equal(canApproveIdentityMapping({ reviewerRole: 'owner', reviewerUid: 'owner', targetCanonicalUid: 'owner', targetRole: 'owner', evidenceType: 'owner-bootstrap' }), false);
  assert.equal(canApproveIdentityMapping({ reviewerRole: 'passenger', reviewerUid: 'p', targetCanonicalUid: 'a', targetRole: 'admin', evidenceType: 'independent-admin-review' }), false);
  assert.equal(canApproveIdentityMapping({ reviewerRole: 'admin', reviewerUid: 'a', targetCanonicalUid: 'd', targetRole: 'driver', evidenceType: 'independent-admin-review' }), true);
});

test('new passenger provisioning fails closed for existing or ambiguous accounts', () => {
  assert.deepEqual(isSafeNewPassengerProvisioning({ existingCanonicalEmailMatch: false, approvedIdentityExists: false, tokenProofValid: true, ambiguousExistingAccounts: 0 }), { allowed: true, outcome: 'create-passenger' });
  assert.equal(isSafeNewPassengerProvisioning({ existingCanonicalEmailMatch: true, approvedIdentityExists: false, tokenProofValid: true, ambiguousExistingAccounts: 1 }).outcome, 'existing-account-recovery');
  assert.equal(isSafeNewPassengerProvisioning({ existingCanonicalEmailMatch: false, approvedIdentityExists: false, tokenProofValid: true, ambiguousExistingAccounts: 2 }).outcome, 'ambiguous-account');
  assert.equal(isSafeNewPassengerProvisioning({ existingCanonicalEmailMatch: false, approvedIdentityExists: true, tokenProofValid: true, ambiguousExistingAccounts: 0 }).outcome, 'pending-approval');
});

test('session revocation and security version invalidate privileged sessions', () => {
  const now = 1000;
  const payload = { uid: 'canonical', exp: 2000, sessionVersion: 2, authMethod: 'google' };
  assert.equal(isSessionPayloadActive(payload, 2, new Set(), 'session-a', now), true);
  assert.equal(isSessionPayloadActive(payload, 3, new Set(), 'session-a', now), false);
  assert.equal(isSessionPayloadActive(payload, 2, new Set(['session-a']), 'session-a', now), false);
  assert.equal(isSessionPayloadActive({ ...payload, exp: 999 }, 2, new Set(), 'session-a', now), false);
  assert.equal(canRevalidateWebSocket(payload, true, 2, new Set(), 'session-a', now), true);
  assert.equal(canRevalidateWebSocket(payload, true, 2, new Set(['session-a']), 'session-a', now), false);
});

test('account deletion plans only accessible project revocations and retains pending projects', () => {
  const plan = planCanonicalAccountDeletion({
    canonicalUid: 'canonical',
    currentProjectId: project,
    accessToProjects: new Set([project]),
    identities: [
      { firebaseProjectId: project, firebaseUid: 'new-project-uid' },
      { firebaseProjectId: 'phat-gamma-bg33w', firebaseUid: 'old-project-uid' },
    ],
  });
  assert.deepEqual(plan.revokeInProject.map((identity) => identity.firebaseUid), ['new-project-uid']);
  assert.deepEqual(plan.pendingProjectDeletion.map((identity) => identity.firebaseUid), ['old-project-uid']);
  assert.deepEqual(plan.externalKnownProjects, ['phat-gamma-bg33w']);
});

test('account deletion never marks provider work complete before provider cleanup', async () => {
  const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const start = source.indexOf("app.delete('/api/me'");
  const end = source.indexOf('// Server-side Reverse Geocoding', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  const completion = route.indexOf(".set({ status: 'completed'");
  const providerDeletion = route.indexOf('await adminAuth.deleteUser(');
  const closedGate = route.indexOf('if (!providerCleanupImplemented)');
  const gateIsClosed = /const providerCleanupImplemented: boolean = false;\s*if \(!providerCleanupImplemented\)\s*\{\s*return res\.status\(503\)/.test(route);
  assert.ok((gateIsClosed && closedGate < completion) || completion < 0 || (providerDeletion >= 0 && completion > providerDeletion), 'provider work is marked completed before provider cleanup');
});

test('authenticated deletion requests fail closed before database or provider work', async () => {
  const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const marker = "app.delete('/api/me', requireAuth, ";
  const start = source.indexOf(marker);
  const end = source.indexOf('\n});\n\n// Server-side Reverse Geocoding', start);
  assert.ok(start >= 0 && end > start);
  const handlerText = source.slice(start + marker.length, end + 2);
  const { code } = await transform(`globalThis.handler = ${handlerText};`, { loader: 'ts', target: 'es2022' });
  const context = { URL, console: { error() { throw new Error('Unexpected error path'); } } };
  vm.runInNewContext(code, context);
  const handler = context.handler;
  const response = { statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ headers: { authorization: 'Bearer fixture' }, body: { confirmText: 'DELETE' }, dbUser: { uid: 'private-fixture' } }, response);
  assert.equal(response.statusCode, 503);
  assert.match(response.body.error, /temporarily unavailable/i);
  assert.doesNotMatch(JSON.stringify(response.body), /private-fixture/);
});
