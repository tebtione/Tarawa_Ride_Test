import crypto from 'crypto';

export interface OwnerBootstrapProof {
  canonicalOwnerUid: string;
  firebaseProjectId: string;
  firebaseUid: string;
  verifiedEmail: string;
  independentApprovalFingerprint: string;
  approverUid: string;
}

export function canPrepareOwnerBootstrap(input: {
  proof: OwnerBootstrapProof;
  existingOwnerCount: number;
  targetRole: 'owner' | 'admin' | 'driver' | 'passenger';
  reviewerRole: 'owner' | 'admin' | 'driver' | 'passenger';
  currentCanonicalUid: string;
  trustedProjectId: string;
}) {
  if (input.proof.firebaseProjectId !== input.trustedProjectId) return false;
  if (!input.proof.firebaseUid.trim() || !input.proof.verifiedEmail.trim()) return false;
  if (!input.proof.independentApprovalFingerprint.trim() || !input.proof.approverUid.trim()) return false;
  if (input.proof.approverUid === input.proof.canonicalOwnerUid) return false;
  if (input.proof.canonicalOwnerUid !== input.currentCanonicalUid) return false;
  if (input.existingOwnerCount !== 1 || input.targetRole !== 'owner') return false;
  if (input.reviewerRole !== 'owner') return false;
  return true;
}

export function ownerBootstrapEvidenceFingerprint(proof: OwnerBootstrapProof): string {
  return crypto.createHash('sha256').update([
    proof.canonicalOwnerUid,
    proof.firebaseProjectId,
    proof.firebaseUid,
    proof.verifiedEmail.trim().toLowerCase(),
    proof.independentApprovalFingerprint,
    proof.approverUid,
  ].join('|')).digest('hex');
}
