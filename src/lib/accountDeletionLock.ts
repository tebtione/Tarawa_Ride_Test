import { createHash } from 'node:crypto';
import type { Pool } from 'pg';

export type AccountDeletionLockMode = 'shared' | 'exclusive';

function accountLockKey(canonicalUid: string): string {
  return createHash('sha256').update(canonicalUid).digest().readBigInt64BE(0).toString();
}

export async function acquireAccountDeletionLock(
  pool: Pool,
  canonicalUid: string,
  mode: AccountDeletionLockMode
): Promise<() => Promise<void>> {
  if (!canonicalUid) throw new Error('Canonical account identity is required for coordination.');
  const key = accountLockKey(canonicalUid);
  const client = await pool.connect();
  const lockSql = mode === 'shared' ? 'SELECT pg_advisory_lock_shared($1::bigint)' : 'SELECT pg_advisory_lock($1::bigint)';
  const unlockSql = mode === 'shared' ? 'SELECT pg_advisory_unlock_shared($1::bigint)' : 'SELECT pg_advisory_unlock($1::bigint)';
  try {
    await client.query("SET lock_timeout = '5000ms'");
    await client.query(lockSql, [key]);
  } catch (error) {
    client.release(error as Error);
    throw error;
  }

  let released = false;
  return async () => {
    if (released) return;
    released = true;
    let releaseError: Error | undefined;
    try {
      await client.query(unlockSql, [key]);
    } catch (error) {
      releaseError = error instanceof Error ? error : new Error('Account lock release failed.');
    } finally {
      client.release(releaseError);
    }
    if (releaseError) throw new Error('Account lock release failed.');
  };
}