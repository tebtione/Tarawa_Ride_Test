import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, withDbRetry } from '../db/index.ts';
import { googleIdentityLinks, identityApprovalAudit, identityApprovalRequests, users } from '../db/schema.ts';
import { canApproveIdentityMapping, validateIdentityProof, type VerifiedIdentityProof } from './identityApproval.ts';

export function fingerprintIdentityValue(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export async function requestIdentityMapping(input: {
  proof: VerifiedIdentityProof;
  canonicalUid: string;
  requesterUid: string;
  trustedProjectId: string;
}) {
  if (!validateIdentityProof(input.proof, input.trustedProjectId)) return { ok: false as const, reason: 'untrusted_identity' };
  return withDbRetry(() => db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`identity:${input.proof.projectId}:${input.proof.firebaseUid}`}, 0))`);
    const [canonical] = await tx.select({ uid: users.uid }).from(users).where(eq(users.uid, input.canonicalUid)).limit(1);
    if (!canonical) return { ok: false as const, reason: 'canonical_account_not_found' };
    const [existing] = await tx.select().from(identityApprovalRequests).where(and(
      eq(identityApprovalRequests.firebaseProjectId, input.proof.projectId),
      eq(identityApprovalRequests.firebaseUid, input.proof.firebaseUid)
    )).limit(1);
    if (existing) {
      if (existing.status === 'approved') return { ok: false as const, reason: 'already_approved' };
      return { ok: true as const, requestId: existing.id, status: existing.status as 'pending' | 'rejected' };
    }
    const [request] = await tx.insert(identityApprovalRequests).values({
      firebaseProjectId: input.proof.projectId,
      firebaseUid: input.proof.firebaseUid,
      canonicalUid: input.canonicalUid,
      requestedByUid: input.requesterUid,
      evidenceType: input.proof.evidenceType,
      evidenceFingerprint: fingerprintIdentityValue(`${input.proof.projectId}:${input.proof.firebaseUid}:${input.requesterUid}:${input.canonicalUid}`),
      status: 'pending',
    }).returning();
    await tx.insert(identityApprovalAudit).values({
      requestId: request.id,
      actorUid: input.requesterUid,
      action: 'requested',
      firebaseProjectId: input.proof.projectId,
      firebaseUidFingerprint: fingerprintIdentityValue(input.proof.firebaseUid),
      canonicalUid: input.canonicalUid,
      detailsFingerprint: fingerprintIdentityValue(input.proof.evidenceType),
    });
    return { ok: true as const, requestId: request.id, status: 'pending' as const };
  }));
}

export async function approveIdentityMapping(input: {
  requestId: number;
  reviewerUid: string;
  evidenceType: VerifiedIdentityProof['evidenceType'];
  trustedProjectId: string;
}) {
  return withDbRetry(() => db.transaction(async (tx) => {
    const [request] = await tx.select().from(identityApprovalRequests).where(eq(identityApprovalRequests.id, input.requestId)).limit(1);
    if (!request) return { ok: false as const, reason: 'request_not_found' };
    if (request.status !== 'pending') return { ok: false as const, reason: 'request_not_pending' };
    if (request.firebaseProjectId !== input.trustedProjectId) return { ok: false as const, reason: 'untrusted_project' };
    const [target] = await tx.select({ uid: users.uid, role: users.role }).from(users).where(eq(users.uid, request.canonicalUid)).limit(1);
    if (!target) return { ok: false as const, reason: 'canonical_account_not_found' };
    const [reviewer] = await tx.select({ role: users.role }).from(users).where(eq(users.uid, input.reviewerUid)).limit(1);
    if (!reviewer) return { ok: false as const, reason: 'reviewer_not_found' };
    const targetRole = target.role as 'owner' | 'admin' | 'passenger' | 'driver';
    const reviewerRole = reviewer.role as 'owner' | 'admin' | 'passenger' | 'driver';
    if (!canApproveIdentityMapping({ reviewerRole, reviewerUid: input.reviewerUid, targetCanonicalUid: request.canonicalUid, targetRole, evidenceType: input.evidenceType })) {
      return { ok: false as const, reason: 'unauthorized_approval' };
    }
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`identity:${request.firebaseProjectId}:${request.firebaseUid}`}, 0))`);
    const [mapping] = await tx.insert(googleIdentityLinks).values({
      firebaseProjectId: request.firebaseProjectId,
      firebaseUid: request.firebaseUid,
      canonicalUid: request.canonicalUid,
      verifiedEmail: '',
    }).onConflictDoNothing().returning();
    if (!mapping) return { ok: false as const, reason: 'mapping_conflict' };
    await tx.update(identityApprovalRequests).set({
      status: 'approved', reviewedByUid: input.reviewerUid, evidenceType: input.evidenceType, reviewedAt: new Date(), updatedAt: new Date(),
    }).where(eq(identityApprovalRequests.id, request.id));
    await tx.insert(identityApprovalAudit).values({
      requestId: request.id,
      actorUid: input.reviewerUid,
      action: 'approved',
      firebaseProjectId: request.firebaseProjectId,
      firebaseUidFingerprint: fingerprintIdentityValue(request.firebaseUid),
      canonicalUid: request.canonicalUid,
      detailsFingerprint: fingerprintIdentityValue(input.evidenceType),
    });
    return { ok: true as const };
  }));
}
