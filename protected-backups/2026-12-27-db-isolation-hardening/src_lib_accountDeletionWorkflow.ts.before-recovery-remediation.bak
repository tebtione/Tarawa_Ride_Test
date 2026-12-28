import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { acquireAccountDeletionLock } from './accountDeletionLock.ts';
import { assertSyntheticDatabaseTarget } from './databaseIsolation.ts';

const RECENT_AUTH_WINDOW_MS = 5 * 60 * 1000;
const MAX_FUTURE_AUTH_SKEW_MS = 30 * 1000;
const DEFAULT_LEASE_MS = 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 8;
const DEFAULT_RETRY_DELAY_MS = 1000;
const DEFAULT_PROVIDER_TIMEOUT_MS = 15_000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
const SAFE_PROVIDER_ERROR_CODES = new Set([
  'auth/user-not-found',
  'auth/invalid-argument',
  'auth/insufficient-permission',
  'auth/invalid-credential',
  'auth/project-not-found',
  'auth/internal-error',
  'auth/network-request-failed',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
]);

export function getAccountDeletionEncryptionKey(value = process.env.ACCOUNT_DELETION_ENCRYPTION_KEY): Buffer {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Account deletion encryption key is unavailable.');
  }
  const encoded = value.trim();
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    throw new Error('Account deletion encryption key is invalid.');
  }
  return key;
}

export type DeletionAuthMethod = 'google' | 'email' | 'phone';

export function assertSyntheticDeletionDatabaseUrl(value: string): string {
  const target = assertSyntheticDatabaseTarget({
    ...process.env,
    DATABASE_URL: value,
    TARAWA_ISOLATED_DATABASE_URL: value,
  });
  if (target.database !== 'tarawa_account_deletion_synthetic_test' || target.username !== 'tarawa_deletion_operator') {
    throw new Error('Deletion DB tests require the dedicated synthetic account-deletion database.');
  }
  return target.url;
}

export interface DeletionProvider {
  revokeRefreshTokens(projectId: string, firebaseUid: string): Promise<void>;
  deleteUser(projectId: string, firebaseUid: string): Promise<void>;
}

export interface BeginAccountDeletionInput {
  requesterUid: string;
  authenticatedUid: string;
  authenticatedAtMs: number;
  authMethod: DeletionAuthMethod;
  sessionId?: string;
  idempotencyKey: string;
  encryptionKey: Buffer;
  firebaseProjectId?: string;
  firebaseUid?: string;
  now?: Date;
}

export interface DeletionWorkerOptions {
  leaseMs?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  providerOperationTimeoutMs?: number;
  now?: () => Date;
}

export interface BeginAccountDeletionOptions {
  lockPool?: Pool;
}

interface DeletionJob {
  id: number;
  request_id: string;
  canonical_uid: string | null;
  canonical_uid_fingerprint: string;
  status: string;
  attempt_count: number;
  provider_uid_ciphertext: string | null;
  provider_uid_iv: string | null;
  provider_uid_tag: string | null;
  provider_project_id: string | null;
  provider_deleted_at: Date | null;
  lease_owner: string | null;
}

function accountUidFingerprint(uid: string): string {
  return createHash('sha256').update(uid).digest('hex');
}

function deriveKey(masterKey: Buffer, purpose: string): Buffer {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw new Error('Deletion encryption key must contain exactly 32 bytes.');
  }
  return Buffer.from(hkdfSync('sha256', masterKey, Buffer.alloc(0), purpose, 32));
}

export function isRecentDeletionAuthentication(authenticatedAtMs: number, nowMs = Date.now()): boolean {
  return Number.isFinite(authenticatedAtMs) &&
    authenticatedAtMs <= nowMs + MAX_FUTURE_AUTH_SKEW_MS &&
    nowMs - authenticatedAtMs <= RECENT_AUTH_WINDOW_MS;
}

function encryptFirebaseUid(firebaseUid: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(key, 'tarawa-account-deletion-provider-uid-v1'), iv);
  const ciphertext = Buffer.concat([cipher.update(firebaseUid, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

function decryptFirebaseUid(job: DeletionJob, key: Buffer): string {
  if (!job.provider_uid_ciphertext || !job.provider_uid_iv || !job.provider_uid_tag) {
    throw new Error('Encrypted provider identity is incomplete.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveKey(key, 'tarawa-account-deletion-provider-uid-v1'),
    Buffer.from(job.provider_uid_iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(job.provider_uid_tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(job.provider_uid_ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

function idempotencyHash(uid: string, key: string, encryptionKey: Buffer): string {
  if (typeof key !== 'string' || key.trim().length < 16 || key.length > 200) {
    throw new Error('A valid deletion idempotency key is required.');
  }
  const secret = deriveKey(encryptionKey, 'tarawa-account-deletion-idempotency-v1');
  return createHmac('sha256', secret).update(`${uid}\0${key}`).digest('hex');
}

function providerErrorCode(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';
  return SAFE_PROVIDER_ERROR_CODES.has(code) ? code : 'provider_operation_failed';
}

async function withProviderTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('Provider operation timed out.'), { code: 'ETIMEDOUT' })), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isProviderUserMissing(error: unknown): boolean {
  return providerErrorCode(error) === 'auth/user-not-found';
}

function providerErrorIsPermanent(error: unknown): boolean {
  return new Set([
    'auth/invalid-argument',
    'auth/insufficient-permission',
    'auth/invalid-credential',
    'auth/project-not-found',
  ]).has(providerErrorCode(error));
}

export async function beginAccountDeletion(
  pool: Pool,
  input: BeginAccountDeletionInput,
  options: BeginAccountDeletionOptions = {}
): Promise<{ requestId: string; status: string; replayed: boolean }> {
  const now = input.now || new Date();
  if (!input.requesterUid || !input.authenticatedUid || input.requesterUid !== input.authenticatedUid) {
    throw new Error('Account ownership verification failed.');
  }
  if (!isRecentDeletionAuthentication(input.authenticatedAtMs, now.getTime())) {
    throw new Error('Recent authentication is required.');
  }
  const uidFingerprint = accountUidFingerprint(input.requesterUid);
  const keyHash = idempotencyHash(input.requesterUid, input.idempotencyKey, input.encryptionKey);
  let encryptedIdentity: ReturnType<typeof encryptFirebaseUid> | null = null;
  if (input.authMethod === 'google') {
    if (!input.firebaseProjectId?.trim() || !input.firebaseUid?.trim()) {
      throw new Error('Verified provider identity is required.');
    }
    encryptedIdentity = encryptFirebaseUid(input.firebaseUid, input.encryptionKey);
  } else if (input.firebaseUid || input.firebaseProjectId) {
    throw new Error('Unexpected provider identity for this authentication method.');
  }

  const releaseAccountLock = await acquireAccountDeletionLock(options.lockPool || pool, input.requesterUid, 'exclusive');
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const userResult = await client.query(
      'SELECT id, uid, session_version, account_status FROM users WHERE uid = $1 FOR UPDATE',
      [input.requesterUid]
    );
    const user = userResult.rows[0];
    if (!user) throw new Error('Account was not found.');

    const priorResult = await client.query(
      `SELECT request_id, status FROM account_deletion_jobs
       WHERE (canonical_uid = $1 OR canonical_uid_fingerprint = $2)
         AND idempotency_key_hash = $3
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [input.requesterUid, uidFingerprint, keyHash]
    );
    if (priorResult.rows[0]) {
      await client.query('COMMIT');
      return { requestId: priorResult.rows[0].request_id, status: priorResult.rows[0].status, replayed: true };
    }

    const activeResult = await client.query(
      `SELECT request_id, status FROM account_deletion_jobs
       WHERE (canonical_uid = $1 OR canonical_uid_fingerprint = $2)
         AND status IN ('pending', 'processing', 'retry', 'provider_deleted')
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [input.requesterUid, uidFingerprint]
    );
    if (activeResult.rows[0]) {
      await client.query('COMMIT');
      return { requestId: activeResult.rows[0].request_id, status: activeResult.rows[0].status, replayed: true };
    }
    if (user.account_status !== 'active') throw new Error('Account is not eligible for deletion.');

    const approvalResult = await client.query(
      `SELECT 1 FROM identity_approval_audit WHERE canonical_uid = $1
       UNION ALL
       SELECT 1 FROM identity_approval_requests WHERE canonical_uid = $1
       LIMIT 1`,
      [input.requesterUid]
    );
    if (approvalResult.rowCount) throw new Error('Retention review is required for this identity.');

    const activeRideResult = await client.query(
      `SELECT 1 FROM rides WHERE (passenger_uid = $1 OR driver_uid = $1)
       AND status IN ('requested', 'accepted', 'arriving', 'in_progress') LIMIT 1`,
      [input.requesterUid]
    );
    if (activeRideResult.rowCount) throw new Error('Active rides must be resolved before deletion.');

    const unsettledResult = await client.query(
      `SELECT 1 FROM payout_requests WHERE driver_uid = $1 AND status IN ('pending', 'processing')
       UNION ALL
       SELECT 1 FROM drivers WHERE uid = $1 AND available_balance_usd > 0
       LIMIT 1`,
      [input.requesterUid]
    );
    if (unsettledResult.rowCount) throw new Error('Unsettled financial records require retention review.');

    const identitiesResult = await client.query(
      `SELECT firebase_project_id, firebase_uid FROM google_identity_links
       WHERE canonical_uid = $1 FOR UPDATE`,
      [input.requesterUid]
    );
    if (encryptedIdentity && (
      identitiesResult.rowCount !== 1 ||
      identitiesResult.rows[0].firebase_project_id !== input.firebaseProjectId ||
      identitiesResult.rows[0].firebase_uid !== input.firebaseUid
    )) {
      throw new Error('Cross-project or ambiguous provider identity requires retention review.');
    }
    if (!encryptedIdentity && identitiesResult.rows.length > 0) {
      throw new Error('A linked provider identity requires recent provider authentication.');
    }

    const requestId = randomUUID();
    const jobResult = await client.query(
      `INSERT INTO account_deletion_jobs (
         request_id, canonical_uid, canonical_uid_fingerprint, idempotency_key_hash,
         requested_by_uid, status, provider_project_id, provider_uid_ciphertext,
         provider_uid_iv, provider_uid_tag
       ) VALUES ($1, $2, $3, $4, $2, 'pending', $5, $6, $7, $8)
       RETURNING id, request_id, status`,
      [
        requestId,
        input.requesterUid,
        uidFingerprint,
        keyHash,
        encryptedIdentity ? input.firebaseProjectId : null,
        encryptedIdentity?.ciphertext || null,
        encryptedIdentity?.iv || null,
        encryptedIdentity?.tag || null,
      ]
    );
    const job = jobResult.rows[0];

    if (encryptedIdentity) {
      await client.query(
        `INSERT INTO account_deletion_identity_outbox
         (job_id, firebase_project_id, firebase_uid_fingerprint, action, status)
         VALUES ($1, $2, $3, 'delete', 'pending')`,
        [job.id, input.firebaseProjectId, createHash('sha256').update(input.firebaseUid!).digest('hex')]
      );
    }

    await client.query(
      `UPDATE users SET account_status = 'deletion_pending', session_version = session_version + 1
       WHERE uid = $1`,
      [input.requesterUid]
    );
    if (input.sessionId) {
      await client.query(
        `INSERT INTO auth_session_revocations (session_id, canonical_uid, revoked_by_uid, reason)
         VALUES ($1, $2, $2, 'account_deletion_requested') ON CONFLICT (session_id) DO NOTHING`,
        [input.sessionId, input.requesterUid]
      );
    }
    await client.query(
      `INSERT INTO account_deletion_events (job_id, event_type, attempt_count)
       VALUES ($1, 'requested', 0)`,
      [job.id]
    );
    await client.query('COMMIT');
    return { requestId: job.request_id, status: job.status, replayed: false };
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client?.release();
    await releaseAccountLock();
  }
}

async function claimNextJob(pool: Pool, workerId: string, now: Date, leaseMs: number): Promise<DeletionJob | null> {
  const result = await pool.query<DeletionJob>(
    `WITH candidate AS (
       SELECT id FROM account_deletion_jobs
       WHERE (status IN ('pending', 'retry') AND next_attempt_at <= $1)
          OR (status = 'processing' AND lease_expires_at <= $1)
          OR status = 'provider_deleted'
       ORDER BY created_at, id
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     UPDATE account_deletion_jobs AS jobs
     SET status = CASE WHEN jobs.provider_deleted_at IS NULL THEN 'processing' ELSE 'provider_deleted' END,
         attempt_count = jobs.attempt_count + CASE WHEN jobs.provider_deleted_at IS NULL THEN 1 ELSE 0 END,
         lease_owner = $2,
         lease_expires_at = $1 + ($3 * interval '1 millisecond'),
         updated_at = $1
     FROM candidate WHERE jobs.id = candidate.id
     RETURNING jobs.id, jobs.request_id, jobs.canonical_uid, jobs.canonical_uid_fingerprint,
       jobs.status, jobs.attempt_count, jobs.provider_uid_ciphertext, jobs.provider_uid_iv,
       jobs.provider_uid_tag, jobs.provider_project_id, jobs.provider_deleted_at, jobs.lease_owner`,
    [now, workerId, leaseMs]
  );
  return result.rows[0] || null;
}

async function writeProviderState(
  pool: Pool,
  job: DeletionJob,
  workerId: string,
  status: 'retry' | 'failed',
  errorCode: string,
  now: Date,
  nextAttemptAt: Date
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const update = await client.query(
      `UPDATE account_deletion_jobs
       SET status = $3, last_error_code = $4, next_attempt_at = $5,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = $6
       WHERE id = $1 AND lease_owner = $2 AND status = 'processing'`,
      [job.id, workerId, status, errorCode, nextAttemptAt, now]
    );
    if (update.rowCount) {
      await client.query(
        `UPDATE account_deletion_identity_outbox
         SET status = $2, attempt_count = $3, last_error = $4,
             next_attempt_at = $5, lease_owner = NULL, lease_expires_at = NULL, updated_at = $6
         WHERE job_id = $1`,
        [job.id, status, job.attempt_count, errorCode, nextAttemptAt, now]
      );
      await client.query(
        `INSERT INTO account_deletion_events (job_id, event_type, error_code, attempt_count)
         VALUES ($1, $2, $3, $4)`,
        [job.id, status === 'retry' ? 'provider_retry_scheduled' : 'provider_retry_exhausted', errorCode, job.attempt_count]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function persistProviderDeleted(pool: Pool, job: DeletionJob, workerId: string, now: Date): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE account_deletion_jobs
       SET status = 'provider_deleted', provider_deleted_at = $3, last_error_code = '', updated_at = $3
       WHERE id = $1 AND lease_owner = $2 AND status = 'processing'`,
      [job.id, workerId, now]
    );
    if (result.rowCount) {
      await client.query(
        `UPDATE account_deletion_identity_outbox
         SET status = 'completed', completed_at = $2, updated_at = $2
         WHERE job_id = $1`,
        [job.id, now]
      );
      await client.query(
        `INSERT INTO account_deletion_events (job_id, event_type, attempt_count)
         VALUES ($1, 'provider_deleted', $2)`,
        [job.id, job.attempt_count]
      );
    }
    await client.query('COMMIT');
    return Boolean(result.rowCount);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function finalizeDeletion(pool: Pool, job: DeletionJob, workerId: string, now: Date): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query<DeletionJob>(
      `SELECT id, request_id, canonical_uid, canonical_uid_fingerprint, status,
              attempt_count, provider_uid_ciphertext, provider_uid_iv, provider_uid_tag,
              provider_project_id, provider_deleted_at, lease_owner
       FROM account_deletion_jobs WHERE id = $1 FOR UPDATE`,
      [job.id]
    );
    const current = locked.rows[0];
    if (!current || current.lease_owner !== workerId || !current.provider_deleted_at) {
      await client.query('ROLLBACK');
      return false;
    }
    if (current.status === 'completed') {
      await client.query('COMMIT');
      return true;
    }
    if (!current.canonical_uid) throw new Error('Deletion job lost its account binding before finalization.');

    const uid = current.canonical_uid;
    const tombstoneUid = `deleted_${current.request_id.replaceAll('-', '')}`;
    const deletedEmail = `${current.request_id}@deleted.invalid`;
    const user = await client.query('SELECT id FROM users WHERE uid = $1 FOR UPDATE', [uid]);
    if (!user.rowCount) throw new Error('Account tombstone target is missing.');
    const userId = user.rows[0].id;

    await client.query(
      `UPDATE rides SET passenger_uid = $2, passenger_name = 'Deleted Passenger'
       WHERE passenger_uid = $1`,
      [uid, tombstoneUid]
    );
    await client.query(
      `UPDATE rides SET driver_uid = NULL, driver_name = 'Deleted Driver'
       WHERE driver_uid = $1`,
      [uid]
    );
    await client.query(
      `UPDATE ride_messages SET sender_uid = $2, sender_name = 'Deleted Account'
       WHERE sender_uid = $1`,
      [uid, tombstoneUid]
    );
    await client.query(
      `UPDATE payout_requests SET driver_uid = $2, driver_name = 'Deleted Driver'
       WHERE driver_uid = $1`,
      [uid, tombstoneUid]
    );
    await client.query(
      `UPDATE safety_incidents SET reporter_uid = $2, reporter_name = 'Deleted Account'
       WHERE reporter_uid = $1`,
      [uid, tombstoneUid]
    );
    await client.query('UPDATE reward_transactions SET user_uid = $2 WHERE user_uid = $1', [uid, tombstoneUid]);
    await client.query('UPDATE auth_session_revocations SET canonical_uid = $2 WHERE canonical_uid = $1', [uid, tombstoneUid]);

    await client.query('DELETE FROM driver_documents WHERE driver_uid = $1 OR driver_id IN (SELECT id FROM drivers WHERE uid = $1 OR user_id = $2)', [uid, userId]);
    await client.query('DELETE FROM passenger_documents WHERE user_uid = $1', [uid]);
    await client.query('DELETE FROM passenger_payment_methods WHERE user_uid = $1', [uid]);
    await client.query('DELETE FROM user_credentials WHERE user_uid = $1', [uid]);
    await client.query('DELETE FROM google_identity_links WHERE canonical_uid = $1', [uid]);
    await client.query(
      `UPDATE drivers SET uid = $3, full_name = 'Deleted Driver', email = $4, phone = '',
         vehicle_make = 'Deleted', vehicle_model = 'Deleted', vehicle_color = '',
         plate_number = 'DELETED', license_number = 'DELETED', insurance_policy = '',
         avatar_url = '', safety_rules_accepted_at = NULL, safety_checklist_done = false,
         is_online = false, current_lat = 0, current_lng = 0, heading = 0,
         last_location_at = NULL, last_availability_at = NULL, updated_at = $5
       WHERE uid = $1 OR user_id = $2`,
      [uid, userId, tombstoneUid, deletedEmail, now]
    );
    await client.query(
      `UPDATE users SET uid = $2, email = $3, full_name = 'Deleted Account', phone = '',
        account_status = 'deleted', role = 'passenger', session_version = session_version + 1,
         country_code = 'KI', preferred_city_id = NULL, preferred_language = 'en',
         preferred_currency = 'AUD', referral_code = '', referred_by = '',
         reward_points = 0, avatar_url = ''
       WHERE uid = $1`,
      [uid, tombstoneUid, deletedEmail]
    );
    await client.query(
      `UPDATE account_deletion_jobs
        SET canonical_uid = NULL, requested_by_uid = NULL, anonymized_uid = $2, status = 'completed',
           provider_uid_ciphertext = NULL, provider_uid_iv = NULL, provider_uid_tag = NULL,
           lease_owner = NULL, lease_expires_at = NULL, last_error_code = '',
           completed_at = $3, updated_at = $3
       WHERE id = $1`,
      [job.id, tombstoneUid, now]
    );
    await client.query(
      `INSERT INTO account_deletion_events (job_id, event_type, attempt_count)
       VALUES ($1, 'completed', $2)`,
      [job.id, current.attempt_count]
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function processOneAccountDeletion(
  pool: Pool,
  workerId: string,
  encryptionKey: Buffer,
  provider: DeletionProvider,
  options: DeletionWorkerOptions = {}
): Promise<{ processed: boolean; requestId?: string; status?: string }> {
  if (!workerId || workerId.length > 128) throw new Error('A valid worker identifier is required.');
  const now = options.now || (() => new Date());
  const leaseMs = Math.max(1000, options.leaseMs || DEFAULT_LEASE_MS);
  const maxAttempts = Math.max(1, options.maxAttempts || DEFAULT_MAX_ATTEMPTS);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const providerOperationTimeoutMs = Math.max(50, options.providerOperationTimeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS);
  const job = await claimNextJob(pool, workerId, now(), leaseMs);
  if (!job) return { processed: false };

  if (!job.provider_deleted_at && !job.provider_uid_ciphertext) {
    const saved = await persistProviderDeleted(pool, job, workerId, now());
    if (!saved) return { processed: true, requestId: job.request_id, status: 'lease_lost' };
    job.status = 'provider_deleted';
    job.provider_deleted_at = now();
  }

  if (!job.provider_deleted_at && job.provider_uid_ciphertext) {
    if (!provider || !job.provider_project_id) {
      await writeProviderState(pool, job, workerId, 'failed', 'provider_configuration_missing', now(), now());
      return { processed: true, requestId: job.request_id, status: 'failed' };
    }
    let uid: string;
    try {
      uid = decryptFirebaseUid(job, encryptionKey);
    } catch {
      await writeProviderState(pool, job, workerId, 'failed', 'provider_identity_unavailable', now(), now());
      return { processed: true, requestId: job.request_id, status: 'failed' };
    }

    let leaseLost = false;
    let heartbeatTask: Promise<void> = Promise.resolve();
    const heartbeatInterval = setInterval(() => {
      heartbeatTask = pool.query(
        `UPDATE account_deletion_jobs SET lease_expires_at = $3, updated_at = $4
         WHERE id = $1 AND lease_owner = $2 AND status = 'processing'`,
        [job.id, workerId, new Date(now().getTime() + leaseMs), now()]
      ).then((result) => { if (!result.rowCount) leaseLost = true; }).catch(() => { leaseLost = true; });
    }, Math.max(100, Math.floor(leaseMs / 3)));
    heartbeatInterval.unref?.();
    try {
      let providerUserMissing = false;
      try {
        await withProviderTimeout(provider.revokeRefreshTokens(job.provider_project_id, uid), providerOperationTimeoutMs);
      } catch (error) {
        if (isProviderUserMissing(error)) providerUserMissing = true;
        else throw error;
      }
      if (!providerUserMissing) {
        try {
          await withProviderTimeout(provider.deleteUser(job.provider_project_id, uid), providerOperationTimeoutMs);
        } catch (error) {
          if (!isProviderUserMissing(error)) throw error;
        }
      }
    } catch (error) {
      clearInterval(heartbeatInterval);
      await heartbeatTask;
      if (leaseLost) return { processed: true, requestId: job.request_id, status: 'lease_lost' };
      const status = providerErrorIsPermanent(error) || job.attempt_count >= maxAttempts ? 'failed' : 'retry';
      const delay = Math.min(retryDelayMs * 2 ** Math.max(0, job.attempt_count - 1), MAX_RETRY_DELAY_MS);
      await writeProviderState(pool, job, workerId, status, providerErrorCode(error), now(), new Date(now().getTime() + delay));
      return { processed: true, requestId: job.request_id, status };
    }
    clearInterval(heartbeatInterval);
    await heartbeatTask;
    if (leaseLost) return { processed: true, requestId: job.request_id, status: 'lease_lost' };
    const saved = await persistProviderDeleted(pool, job, workerId, now());
    if (!saved) return { processed: true, requestId: job.request_id, status: 'lease_lost' };
    job.status = 'provider_deleted';
    job.provider_deleted_at = now();
  }

  const completed = await finalizeDeletion(pool, job, workerId, now());
  return { processed: true, requestId: job.request_id, status: completed ? 'completed' : 'lease_lost' };
}