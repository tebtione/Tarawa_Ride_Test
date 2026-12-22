import { and, eq, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { userCredentials, users } from '../db/schema.ts';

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