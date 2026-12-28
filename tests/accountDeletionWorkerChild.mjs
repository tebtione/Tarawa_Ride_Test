import { createHash } from 'node:crypto';
import pg from 'pg';
import {
  assertSyntheticDeletionDatabaseUrl,
  beginAccountDeletion,
  processOneAccountDeletion,
} from '../src/lib/accountDeletionWorkflow.ts';

function sendBarrierMessage(type) {
  return new Promise((resolve, reject) => {
    if (!process.send || !process.connected) return reject(new Error('Synthetic worker barrier is unavailable.'));
    process.send({ type }, (error) => error ? reject(error) : resolve());
  });
}

function waitForBarrierMessage(type) {
  return new Promise((resolve, reject) => {
    process.once('message', (message) => message?.type === type ? resolve() : reject(new Error('Unexpected synthetic worker barrier message.')));
    process.once('disconnect', () => reject(new Error('Synthetic worker barrier disconnected.')));
  });
}

async function main() {
  if (process.env.RUN_ACCOUNT_DELETION_DB_TESTS !== '1') throw new Error('Synthetic deletion test flag is required.');
  const connectionString = assertSyntheticDeletionDatabaseUrl(process.env.ACCOUNT_DELETION_TEST_DATABASE_URL || '');
  const encryptionKey = Buffer.from(process.env.ACCOUNT_DELETION_TEST_KEY || '', 'base64');
  if (encryptionKey.length !== 32) throw new Error('Synthetic deletion test key is invalid.');
  const pool = new pg.Pool({ connectionString, max: 2, connectionTimeoutMillis: 3000 });
  try {
    if (process.env.ACCOUNT_DELETION_CHILD_MODE === 'request') {
      const result = await beginAccountDeletion(pool, {
        requesterUid: process.env.ACCOUNT_DELETION_TEST_UID || '',
        authenticatedUid: process.env.ACCOUNT_DELETION_TEST_UID || '',
        authenticatedAtMs: Number(process.env.ACCOUNT_DELETION_TEST_AUTH_TIME_MS),
        authMethod: 'google',
        sessionId: `synthetic-worker-session-${process.pid}`,
        idempotencyKey: process.env.ACCOUNT_DELETION_TEST_IDEMPOTENCY_KEY || '',
        encryptionKey,
        firebaseProjectId: 'synthetic-deletion-project',
        firebaseUid: process.env.ACCOUNT_DELETION_TEST_FIREBASE_UID || '',
      });
      process.stdout.write(JSON.stringify(result));
      return;
    }

    if (process.env.ACCOUNT_DELETION_CHILD_MODE === 'worker') {
      const synchronized = process.env.ACCOUNT_DELETION_WORKER_BARRIER === '1';
      if (synchronized) {
        const start = waitForBarrierMessage('start');
        await sendBarrierMessage('ready');
        await start;
      }
      const provider = {
        async revokeRefreshTokens(projectId, firebaseUid) {
          if (synchronized) {
            const proceed = waitForBarrierMessage('continue');
            await sendBarrierMessage('claimed');
            await proceed;
          }
          await pool.query(
            `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint, operation)
             VALUES ($1, 'revoke') ON CONFLICT (provider_uid_fingerprint,operation)
             DO UPDATE SET call_count=account_deletion_mock_provider_calls.call_count+1`,
            [createHash('sha256').update(`${projectId}:${firebaseUid}`).digest('hex')]
          );
        },
        async deleteUser(projectId, firebaseUid) {
          const fingerprint = createHash('sha256').update(`${projectId}:${firebaseUid}`).digest('hex');
          await pool.query(
            `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint, operation)
             VALUES ($1, 'delete') ON CONFLICT (provider_uid_fingerprint,operation)
             DO UPDATE SET call_count=account_deletion_mock_provider_calls.call_count+1`,
            [fingerprint]
          );
          if (process.env.ACCOUNT_DELETION_IDEMPOTENT_MOCK === '1') {
            const effect = await pool.query(
              `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint, operation)
               VALUES ($1, 'effect') ON CONFLICT (provider_uid_fingerprint,operation) DO NOTHING RETURNING operation`,
              [fingerprint]
            );
            if (!effect.rowCount) throw Object.assign(new Error('Synthetic provider account is absent.'), { code: 'auth/user-not-found' });
          }
        },
      };
      const result = await processOneAccountDeletion(
        pool,
        `synthetic-worker-${process.pid}`,
        encryptionKey,
        provider
      );
      if (synchronized && !result.processed) await sendBarrierMessage('idle');
      process.stdout.write(JSON.stringify(result));
      return;
    }

    throw new Error('Synthetic deletion child mode is invalid.');
  } finally {
    const before = { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount };
    await pool.end();
    if (before.total !== before.idle || before.waiting !== 0 || pool.totalCount !== 0 || pool.idleCount !== 0 || pool.waitingCount !== 0) {
      throw new Error('Synthetic worker pool teardown was incomplete.');
    }
    if (process.connected) process.disconnect();
  }
}

main().catch((error) => {
  const name = ['Error', 'TypeError', 'RangeError', 'error'].includes(error?.name) ? error.name : 'unknown';
  const code = typeof error?.code === 'string' && /^(?:[A-Z0-9]{5}|E[A-Z0-9_]{1,24})$/.test(error.code) ? error.code : 'unknown';
  process.stderr.write(`Synthetic account deletion child failed (type=${name} code=${code}).`);
  process.exitCode = 1;
});