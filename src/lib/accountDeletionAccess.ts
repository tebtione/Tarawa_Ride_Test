import { createHash } from 'node:crypto';

export interface DeletionAccessRecord {
  status: string;
}

export type DeletionAccessLookup = (canonicalUid: string) => Promise<readonly DeletionAccessRecord[]>;

export function canonicalUidFingerprint(canonicalUid: string): string {
  return createHash('sha256').update(canonicalUid).digest('hex');
}

export async function accountDeletionAccessAllowed(canonicalUid: string, lookup: DeletionAccessLookup): Promise<boolean> {
  if (typeof canonicalUid !== 'string' || !canonicalUid.trim() || typeof lookup !== 'function') return false;
  try {
    const records = await lookup(canonicalUid);
    if (!Array.isArray(records)) return false;
    return records.length === 0;
  } catch {
    return false;
  }
}

export async function accountDeletionDeliveryAllowed(
  subject: { isAuthenticated: boolean; uid?: string },
  check: (canonicalUid: string) => Promise<boolean>
): Promise<boolean> {
  const uid = subject.uid;
  if (!subject.isAuthenticated || !uid || typeof check !== 'function') return false;
  try {
    return await check(uid) === true && subject.isAuthenticated && subject.uid === uid;
  } catch {
    return false;
  }
}