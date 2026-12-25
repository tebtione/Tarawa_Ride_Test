import assert from 'node:assert/strict';
import test from 'node:test';
import { canPrepareOwnerBootstrap, ownerBootstrapEvidenceFingerprint } from '../src/lib/ownerBootstrap.ts';

const proof = {
  canonicalOwnerUid: 'canonical-owner',
  firebaseProjectId: 'tarawa-ride-web-test',
  firebaseUid: 'synthetic-owner-firebase-uid',
  verifiedEmail: 'synthetic-owner@example.test',
  independentApprovalFingerprint: 'independently-approved-evidence',
  approverUid: 'separate-approved-reviewer',
};

test('owner bootstrap requires exactly one owner, trusted project and separate approval', () => {
  assert.equal(canPrepareOwnerBootstrap({ proof, existingOwnerCount: 1, targetRole: 'owner', reviewerRole: 'owner', currentCanonicalUid: 'canonical-owner', trustedProjectId: 'tarawa-ride-web-test' }), true);
  assert.equal(canPrepareOwnerBootstrap({ proof, existingOwnerCount: 2, targetRole: 'owner', reviewerRole: 'owner', currentCanonicalUid: 'canonical-owner', trustedProjectId: 'tarawa-ride-web-test' }), false);
  assert.equal(canPrepareOwnerBootstrap({ proof: { ...proof, firebaseProjectId: 'phat-gamma-bg33w' }, existingOwnerCount: 1, targetRole: 'owner', reviewerRole: 'owner', currentCanonicalUid: 'canonical-owner', trustedProjectId: 'tarawa-ride-web-test' }), false);
  assert.equal(canPrepareOwnerBootstrap({ proof: { ...proof, approverUid: 'canonical-owner' }, existingOwnerCount: 1, targetRole: 'owner', reviewerRole: 'owner', currentCanonicalUid: 'canonical-owner', trustedProjectId: 'tarawa-ride-web-test' }), false);
  assert.equal(canPrepareOwnerBootstrap({ proof, existingOwnerCount: 1, targetRole: 'passenger', reviewerRole: 'owner', currentCanonicalUid: 'canonical-owner', trustedProjectId: 'tarawa-ride-web-test' }), false);
});

test('owner bootstrap evidence fingerprint is deterministic and hides raw values', () => {
  const fingerprint = ownerBootstrapEvidenceFingerprint(proof);
  assert.match(fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(ownerBootstrapEvidenceFingerprint(proof), fingerprint);
  assert.notEqual(ownerBootstrapEvidenceFingerprint({ ...proof, firebaseUid: 'different-synthetic-uid' }), fingerprint);
});
