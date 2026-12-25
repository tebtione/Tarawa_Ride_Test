export type IdentityApprovalStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export interface VerifiedIdentityProof {
  projectId: string;
  firebaseUid: string;
  emailVerified: boolean;
  verifiedEmail?: string;
  provider: 'google.com';
  issuer: string;
  audience: string;
  evidenceType: 'existing-canonical-session' | 'independent-admin-review' | 'owner-bootstrap';
}

export function validateIdentityProof(proof: VerifiedIdentityProof, trustedProjectId: string): boolean {
  return Boolean(
    proof.projectId === trustedProjectId &&
    proof.firebaseUid.length > 0 &&
    proof.emailVerified &&
    Boolean(proof.verifiedEmail?.trim()) &&
    proof.provider === 'google.com' &&
    proof.issuer === `https://securetoken.google.com/${trustedProjectId}` &&
    proof.audience === trustedProjectId
  );
}

export function canApproveIdentityMapping(input: {
  reviewerRole: 'owner' | 'admin' | 'passenger' | 'driver';
  reviewerUid: string;
  targetCanonicalUid: string;
  targetRole: 'owner' | 'admin' | 'passenger' | 'driver';
  evidenceType: VerifiedIdentityProof['evidenceType'];
}): boolean {
  if (input.reviewerUid === input.targetCanonicalUid) return false;
  if (input.targetRole === 'owner') {
    return input.reviewerRole === 'owner' && input.evidenceType === 'owner-bootstrap';
  }
  if (input.targetRole === 'admin') {
    return input.reviewerRole === 'owner' && input.evidenceType === 'independent-admin-review';
  }
  if (input.targetRole === 'driver') {
    return input.reviewerRole === 'owner' ||
      (input.reviewerRole === 'admin' && input.evidenceType === 'independent-admin-review');
  }
  return (
    input.reviewerRole === 'owner' ||
    input.reviewerRole === 'admin'
  ) && input.evidenceType !== 'owner-bootstrap';
}

export function isSafeNewPassengerProvisioning(input: {
  existingCanonicalEmailMatch: boolean;
  approvedIdentityExists: boolean;
  tokenProofValid: boolean;
  ambiguousExistingAccounts: number;
}): { allowed: boolean; outcome: 'create-passenger' | 'existing-account-recovery' | 'pending-approval' | 'ambiguous-account' } {
  if (!input.tokenProofValid) return { allowed: false, outcome: 'pending-approval' };
  if (input.ambiguousExistingAccounts > 1) return { allowed: false, outcome: 'ambiguous-account' };
  if (input.approvedIdentityExists) return { allowed: false, outcome: 'pending-approval' };
  if (input.existingCanonicalEmailMatch) return { allowed: false, outcome: 'existing-account-recovery' };
  return { allowed: true, outcome: 'create-passenger' };
}
