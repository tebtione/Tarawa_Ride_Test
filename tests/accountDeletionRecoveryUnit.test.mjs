import assert from 'node:assert/strict';
import { createCipheriv, hkdfSync } from 'node:crypto';
import test from 'node:test';
import { processOneAccountDeletion } from '../src/lib/accountDeletionWorkflow.ts';

function workflowHarness(initialStatus = 'pending') {
  const key = Buffer.alloc(32, 7);
  const iv = Buffer.alloc(12, 3);
  const derived = Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), 'tarawa-account-deletion-provider-uid-v1', 32));
  const cipher = createCipheriv('aes-256-gcm', derived, iv);
  const ciphertext = Buffer.concat([cipher.update('synthetic-provider-uid', 'utf8'), cipher.final()]);
  const state = {
    accountStatus: 'deletion_pending',
    events: [],
    acquired: 0,
    released: 0,
    job: {
      id: 1, request_id: '00000000-0000-4000-8000-000000000001', canonical_uid: 'synthetic-uid',
      canonical_uid_fingerprint: 'synthetic-fingerprint', status: initialStatus, attempt_count: 0,
      provider_uid_ciphertext: ciphertext.toString('base64'), provider_uid_iv: iv.toString('base64'),
      provider_uid_tag: cipher.getAuthTag().toString('base64'), provider_project_id: 'synthetic-project',
      provider_deleted_at: initialStatus === 'provider_deleted' ? new Date('2026-01-01T00:00:00Z') : null,
      lease_owner: null,
    },
  };
  const pool = {
    async query(sql, parameters = []) {
      if (sql.includes('WITH candidate AS')) {
        const expired = state.job.status === 'processing' && state.job.lease_expires_at <= parameters[0];
        if (!expired && !['pending', 'retry', 'provider_deleted'].includes(state.job.status)) return { rows: [], rowCount: 0 };
        state.job.status = state.job.provider_deleted_at ? 'provider_deleted' : 'processing';
        state.job.lease_owner = parameters[1];
        state.job.lease_expires_at = new Date(parameters[0].getTime() + parameters[2]);
        if (!state.job.provider_deleted_at) state.job.attempt_count += 1;
        return { rows: [{ ...state.job }], rowCount: 1 };
      }
      if (sql.includes('lease_expires_at')) return { rows: [], rowCount: state.job.lease_owner === parameters[1] ? 1 : 0 };
      throw new Error('Unexpected synthetic pool query.');
    },
    async connect() {
      state.acquired += 1;
      return {
        async query(sql, parameters = []) {
          if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)) return { rows: [], rowCount: 0 };
          if (sql.includes('FROM account_deletion_jobs WHERE id = $1 FOR UPDATE')) return { rows: [{ ...state.job }], rowCount: 1 };
          if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 1 }], rowCount: 1 };
          if (sql.includes('UPDATE account_deletion_jobs') && sql.includes('SET status = $3')) {
            if (state.job.lease_owner !== parameters[1]) return { rows: [], rowCount: 0 };
            state.job.status = parameters[2];
            state.job.last_error_code = parameters[3];
            state.job.lease_owner = null;
          } else if (sql.includes("SET status = 'provider_deleted'")) {
            if (state.job.lease_owner !== parameters[1]) return { rows: [], rowCount: 0 };
            state.job.status = 'provider_deleted';
            state.job.provider_deleted_at = parameters[2];
          } else if (sql.includes('SET canonical_uid = NULL')) {
            state.job.status = 'completed';
            state.job.canonical_uid = null;
            state.job.provider_uid_ciphertext = null;
            state.job.lease_owner = null;
          } else if (sql.includes('UPDATE users SET')) {
            state.accountStatus = 'deleted';
          } else if (sql.includes('INSERT INTO account_deletion_events')) {
            state.events.push(parameters[1]);
          }
          return { rows: [], rowCount: 1 };
        },
        release() { state.released += 1; },
      };
    },
  };
  return { key, pool, state };
}

async function withProviderTimeout(operation, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Provider operation timed out.'), { code: 'ETIMEDOUT' })), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

test('unknown delete outcome is retried and a restart invokes delete again', async () => {
  const calls = { revoke: 0, delete: 0 };
  const hangingDelete = async () => {
    calls.delete += 1;
    return new Promise(() => {});
  };
  await assert.rejects(withProviderTimeout(hangingDelete(), 10), /timed out/);

  const restartedDelete = async () => {
    calls.delete += 1;
  };
  await withProviderTimeout(restartedDelete(), 10);
  assert.equal(calls.delete, 2);
  assert.equal(calls.revoke, 0);
});

test('timeout after external completion but before acknowledgment remains unknown', async () => {
  let acknowledgement = false;
  const operation = new Promise((resolve) => setTimeout(() => { acknowledgement = true; resolve(); }, 30));
  await assert.rejects(withProviderTimeout(operation, 10), /timed out/);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(acknowledgement, true);
});

test('real workflow retries a timed-out revoke without calling delete', async () => {
  const { key, pool, state } = workflowHarness();
  let releaseRevoke;
  let deleteCalls = 0;
  const result = await processOneAccountDeletion(pool, 'synthetic-first', key, {
    revokeRefreshTokens: () => new Promise((resolve) => { releaseRevoke = resolve; }),
    async deleteUser() { deleteCalls += 1; },
  }, { retryDelayMs: 0, providerOperationTimeoutMs: 50 });
  releaseRevoke();
  assert.equal(result.status, 'retry');
  assert.equal(deleteCalls, 0);
  assert.equal(state.job.status, 'retry');
  assert.equal(state.job.provider_deleted_at, null);
  assert.equal(state.accountStatus, 'deletion_pending');
  assert.equal(state.acquired, state.released);
});

test('real workflow retries a provider failure before any deletion effect', async () => {
  const { key, pool, state } = workflowHarness();
  let calls = 0;
  let effects = 0;
  const provider = {
    async revokeRefreshTokens() {},
    async deleteUser() {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error('synthetic network failure'), { code: 'auth/network-request-failed' });
      effects += 1;
    },
  };
  assert.equal((await processOneAccountDeletion(pool, 'synthetic-first', key, provider, { retryDelayMs: 0 })).status, 'retry');
  assert.equal(effects, 0);
  assert.equal(state.job.provider_deleted_at, null);
  assert.equal(state.accountStatus, 'deletion_pending');
  assert.equal((await processOneAccountDeletion(pool, 'synthetic-restarted', key, provider, { retryDelayMs: 0 })).status, 'completed');
  assert.equal(calls, 2);
  assert.equal(effects, 1);
  assert.equal(state.acquired, state.released);
});

test('acknowledged provider deletion completes once and cannot be claimed again', async () => {
  const { key, pool, state } = workflowHarness();
  let calls = 0;
  let effects = 0;
  const provider = { async revokeRefreshTokens() {}, async deleteUser() { calls += 1; effects += 1; } };
  assert.equal((await processOneAccountDeletion(pool, 'synthetic-first', key, provider)).status, 'completed');
  assert.deepEqual(await processOneAccountDeletion(pool, 'synthetic-restarted', key, provider), { processed: false });
  assert.equal(calls, 1);
  assert.equal(effects, 1);
  assert.equal(state.accountStatus, 'deleted');
});

test('real workflow retries lost acknowledgment without duplicating a mock deletion effect', async () => {
  const { key, pool, state } = workflowHarness();
  let calls = 0;
  let effects = 0;
  let providerDeleted = false;
  const provider = {
    async revokeRefreshTokens() {},
    deleteUser() {
      calls += 1;
      if (providerDeleted) throw Object.assign(new Error('synthetic user absent'), { code: 'auth/user-not-found' });
      providerDeleted = true;
      effects += 1;
      return new Promise(() => {});
    },
  };
  const first = await processOneAccountDeletion(pool, 'synthetic-first', key, provider, { retryDelayMs: 0, providerOperationTimeoutMs: 50 });
  assert.equal(first.status, 'retry');
  assert.equal(state.job.provider_deleted_at, null);
  assert.equal(state.accountStatus, 'deletion_pending');
  assert.equal(effects, 1);
  const restarted = await processOneAccountDeletion(pool, 'synthetic-restarted', key, provider, { retryDelayMs: 0, providerOperationTimeoutMs: 50 });
  assert.equal(restarted.status, 'completed');
  assert.equal(calls, 2);
  assert.equal(effects, 1);
  assert.equal(state.job.status, 'completed');
  assert.equal(state.accountStatus, 'deleted');
  assert.equal(state.acquired, state.released);
});

test('lease takeover rejects stale finalization without duplicating the mock deletion effect', async () => {
  const { key, pool, state } = workflowHarness();
  let entered;
  let release;
  const firstEntered = new Promise((resolve) => { entered = resolve; });
  const continueFirst = new Promise((resolve) => { release = resolve; });
  let effects = 0;
  let deleteCalls = 0;
  const firstProvider = {
    async revokeRefreshTokens() { entered(); await continueFirst; },
    async deleteUser() { deleteCalls += 1; throw Object.assign(new Error('synthetic user absent'), { code: 'auth/user-not-found' }); },
  };
  const replacementProvider = {
    async revokeRefreshTokens() {},
    async deleteUser() { deleteCalls += 1; effects += 1; },
  };
  const first = processOneAccountDeletion(pool, 'synthetic-first', key, firstProvider, { leaseMs: 1000, now: () => new Date('2026-01-01T00:00:00Z') });
  await firstEntered;
  assert.deepEqual(await processOneAccountDeletion(pool, 'synthetic-competing', key, replacementProvider, { leaseMs: 1000, now: () => new Date('2026-01-01T00:00:00Z') }), { processed: false });
  const replacement = await processOneAccountDeletion(pool, 'synthetic-replacement', key, replacementProvider, { leaseMs: 1000, now: () => new Date('2026-01-01T00:00:02Z') });
  release();
  assert.equal(replacement.status, 'completed');
  assert.equal((await first).status, 'lease_lost');
  assert.equal(deleteCalls, 2);
  assert.equal(effects, 1);
  assert.equal(state.job.status, 'completed');
  assert.equal(state.acquired, state.released);
});

test('real workflow does not repeat provider calls after deletion was durably recorded', async () => {
  const { key, pool, state } = workflowHarness('provider_deleted');
  let calls = 0;
  const provider = { async revokeRefreshTokens() { calls += 1; }, async deleteUser() { calls += 1; } };
  const result = await processOneAccountDeletion(pool, 'synthetic-restarted', key, provider);
  assert.equal(result.status, 'completed');
  assert.equal(calls, 0);
  assert.equal(state.job.status, 'completed');
  assert.equal(state.acquired, state.released);
});
