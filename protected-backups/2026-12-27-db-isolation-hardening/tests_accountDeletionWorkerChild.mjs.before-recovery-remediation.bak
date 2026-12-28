import { createHash } from 'node:crypto';
import pg from 'pg';
import {
  assertSyntheticDeletionDatabaseUrl,
  beginAccountDeletion,
  processOneAccountDeletion,
} from '../src/lib/accountDeletionWorkflow.ts';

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
      const provider = {
        async revokeRefreshTokens(projectId, firebaseUid) {
          await pool.query(
            `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint, operation)
             VALUES ($1, 'revoke') ON CONFLICT (provider_uid_fingerprint,operation)
             DO UPDATE SET call_count=account_deletion_mock_provider_calls.call_count+1`,
            [createHash('sha256').update(`${projectId}:${firebaseUid}`).digest('hex')]
          );
        },
        async deleteUser(projectId, firebaseUid) {
          await pool.query(
            `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint, operation)
             VALUES ($1, 'delete') ON CONFLICT (provider_uid_fingerprint,operation)
             DO UPDATE SET call_count=account_deletion_mock_provider_calls.call_count+1`,
            [createHash('sha256').update(`${projectId}:${firebaseUid}`).digest('hex')]
          );
          await new Promise((resolve) => setTimeout(resolve, 200));
        },
      };
      const result = await processOneAccountDeletion(
        pool,
        `synthetic-worker-${process.pid}`,
        encryptionKey,
        provider
      );
      process.stdout.write(JSON.stringify(result));
      return;
    }

    throw new Error('Synthetic deletion child mode is invalid.');
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write('Synthetic account deletion child failed.');
  process.exitCode = 1;
});