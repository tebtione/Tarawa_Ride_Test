import crypto from 'crypto';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { googleIdentityLinks, identityApprovalAudit, identityApprovalRequests, userCredentials, users } from '../db/schema.ts';
import { fingerprintIdentityValue } from './identityMappingTransactions.ts';

export async function registerCanonicalUser(input: {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  referralCode: string;
  authMethod: 'email' | 'phone';
  emailNormalized: string;
  phoneNormalized: string;
  passwordHash: string;
}) {
  return db.transaction(async (tx) => {
    const locks = [`email:${input.email.toLowerCase()}`];
    if (input.phoneNormalized) locks.push(`phone:${input.phoneNormalized}`);
    for (const key of locks.sort()) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }

    const userConditions = [sql`lower(${users.email}) = ${input.email.toLowerCase()}`];
    if (input.phoneNormalized) userConditions.push(eq(users.phone, input.phoneNormalized));
    const credentialConditions = [];
    if (input.emailNormalized) credentialConditions.push(eq(userCredentials.emailNormalized, input.emailNormalized));
    if (input.phoneNormalized) credentialConditions.push(eq(userCredentials.phoneNormalized, input.phoneNormalized));

    const [existingUser, existingCredential] = await Promise.all([
      tx.select({ uid: users.uid }).from(users).where(or(...userConditions)).limit(1),
      credentialConditions.length
        ? tx.select({ uid: userCredentials.userUid }).from(userCredentials).where(or(...credentialConditions)).limit(1)
        : Promise.resolve([]),
    ]);
    if (existingUser.length || existingCredential.length) return null;

    const [created] = await tx.insert(users).values({
      uid: input.uid,
      email: input.email,
      fullName: input.fullName,
      phone: input.phone,
      role: 'passenger',
      countryCode: 'KI',
      preferredLanguage: 'en',
      preferredCurrency: 'AUD',
      referralCode: input.referralCode,
    }).returning();
    await tx.insert(userCredentials).values({
      userUid: input.uid,
      authMethod: input.authMethod,
      emailNormalized: input.emailNormalized,
      phoneNormalized: input.phoneNormalized,
      passwordHash: input.passwordHash,
    });
    return created;
  });
}

export async function provisionGooglePassenger(input: {
  firebaseProjectId: string;
  firebaseUid: string;
  verifiedEmail: string;
  fullName: string;
  avatarUrl: string;
}) {
  const normalizedEmail = input.verifiedEmail.trim().toLowerCase();
  if (!input.firebaseProjectId.trim() || !input.firebaseUid.trim() || !normalizedEmail) return null;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`google:${input.firebaseProjectId}:${input.firebaseUid}`}, 0))`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`email:${normalizedEmail}`}, 0))`);

    const [existingLink] = await tx.select({ canonicalUid: googleIdentityLinks.canonicalUid })
      .from(googleIdentityLinks)
      .where(and(
        eq(googleIdentityLinks.firebaseProjectId, input.firebaseProjectId),
        eq(googleIdentityLinks.firebaseUid, input.firebaseUid)
      ))
      .limit(1);
    if (existingLink) return null;

    const matchingUsers = await tx.select({ uid: users.uid })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(2);
    if (matchingUsers.length > 0) return null;

    const canonicalUid = `gg_${crypto.randomBytes(12).toString('hex')}`;
    const [created] = await tx.insert(users).values({
      uid: canonicalUid,
      email: normalizedEmail,
      fullName: input.fullName.trim().slice(0, 100) || normalizedEmail.split('@')[0] || 'Traveler',
      role: 'passenger',
      countryCode: 'KI',
      preferredLanguage: 'en',
      preferredCurrency: 'AUD',
      referralCode: `TRW-${canonicalUid.slice(3, 9).toUpperCase()}`,
      avatarUrl: input.avatarUrl.trim().slice(0, 2048),
    }).returning();

    await tx.insert(googleIdentityLinks).values({
      firebaseProjectId: input.firebaseProjectId,
      firebaseUid: input.firebaseUid,
      canonicalUid,
      verifiedEmail: normalizedEmail,
    });

    const [request] = await tx.insert(identityApprovalRequests).values({
      firebaseProjectId: input.firebaseProjectId,
      firebaseUid: input.firebaseUid,
      canonicalUid,
      status: 'approved',
      requestedByUid: canonicalUid,
      reviewedByUid: canonicalUid,
      evidenceType: 'existing-canonical-session',
      evidenceFingerprint: fingerprintIdentityValue(`${input.firebaseProjectId}:${input.firebaseUid}:${canonicalUid}`),
      reviewedAt: new Date(),
    }).returning();
    await tx.insert(identityApprovalAudit).values({
      requestId: request.id,
      actorUid: canonicalUid,
      action: 'approved',
      firebaseProjectId: input.firebaseProjectId,
      firebaseUidFingerprint: fingerprintIdentityValue(input.firebaseUid),
      canonicalUid,
      detailsFingerprint: fingerprintIdentityValue('new-google-passenger'),
    });
    return created;
  });
}

export async function updateCanonicalProfile(
  uid: string,
  updates: Partial<typeof users.$inferInsert>,
  phoneAuth: boolean
) {
  return db.transaction(async (tx) => {
    if (updates.phone) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`phone:${updates.phone}`}, 0))`);
      const [existingUser, existingCredential] = await Promise.all([
        tx.select({ uid: users.uid }).from(users)
          .where(and(eq(users.phone, updates.phone), ne(users.uid, uid))).limit(1),
        tx.select({ uid: userCredentials.userUid }).from(userCredentials)
          .where(and(eq(userCredentials.phoneNormalized, updates.phone), ne(userCredentials.userUid, uid))).limit(1),
      ]);
      if (existingUser.length || existingCredential.length) return { conflict: true, user: null };
    }
    const [updated] = await tx.update(users).set(updates).where(eq(users.uid, uid)).returning();
    if (updates.phone !== undefined && phoneAuth) {
      await tx.update(userCredentials).set({ phoneNormalized: updates.phone }).where(eq(userCredentials.userUid, uid));
    }
    return { conflict: false, user: updated ?? null };
  });
}