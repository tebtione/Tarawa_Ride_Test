import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import test from 'node:test';
import { runSynchronizedWorkers } from './accountDeletionWorkerBarrier.mjs';
import {
  accountDeletionAccessAllowed,
} from '../src/lib/accountDeletionAccess.ts';
import {
  assertSyntheticDeletionDatabaseUrl,
  beginAccountDeletion,
  processOneAccountDeletion,
} from '../src/lib/accountDeletionWorkflow.ts';

const databaseTestsEnabled = process.env.RUN_ACCOUNT_DELETION_DB_TESTS === '1';
const workerScript = fileURLToPath(new URL('./accountDeletionWorkerChild.mjs', import.meta.url));

function runChild(environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', workerScript], {
      cwd: process.cwd(),
      env: { ...process.env, ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (data) => { stdout += data; });
    child.stderr.setEncoding('utf8').on('data', (data) => { stderr += data; });
    child.once('error', () => reject(new Error('Synthetic deletion child could not start.')));
    child.once('close', (code) => {
      if (code !== 0) return reject(new Error(`Synthetic deletion child exited with ${code}: ${stderr.slice(0, 300)}`));
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new Error('Synthetic deletion child returned malformed output.')); }
    });
  });
}

test('isolated PostgreSQL deletion saga, recovery, and multi-process enforcement', {
  skip: !databaseTestsEnabled,
}, async (suite) => {
  const connectionString = assertSyntheticDeletionDatabaseUrl(process.env.ACCOUNT_DELETION_TEST_DATABASE_URL || '');
  const encryptionKey = Buffer.from(process.env.ACCOUNT_DELETION_TEST_KEY || '', 'base64');
  assert.equal(encryptionKey.length, 32, 'synthetic deletion key must be 32 bytes');
  const pool = new pg.Pool({ connectionString, max: 8, connectionTimeoutMillis: 3000 });
  suite.after(async () => {
    const started = process.hrtime.bigint();
    const before = { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount };
    await pool.end();
    const after = { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount };
    const elapsedMs = Number((process.hrtime.bigint() - started) / 1000000n);
    suite.diagnostic(`synthetic-pool-teardown:${JSON.stringify({ before, after, elapsedMs })}`);
    assert.equal(before.total, before.idle, 'all synthetic clients must be released before pool shutdown');
    assert.equal(before.waiting, 0, 'no synthetic client may remain queued');
    assert.deepEqual(after, { total: 0, idle: 0, waiting: 0 });
  });
  const mockKey = encryptionKey.toString('base64');
  const proof = await pool.query(`
    SELECT current_database() AS database, inet_server_addr()::text AS address,
           inet_server_port() AS port, current_user AS role,
           r.rolsuper AS is_superuser, r.rolcreatedb AS can_create_database
    FROM pg_roles r WHERE r.rolname = current_user
  `);
  assert.deepEqual(proof.rows[0], {
    database: 'tarawa_account_deletion_synthetic_test',
    address: '127.0.0.1/32',
    port: 5433,
    role: 'tarawa_deletion_operator',
    is_superuser: false,
    can_create_database: false,
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS account_deletion_mock_provider_calls (
      provider_uid_fingerprint text NOT NULL,
      operation text NOT NULL,
      call_count integer NOT NULL DEFAULT 1,
      PRIMARY KEY (provider_uid_fingerprint, operation)
    )
  `);

  async function resetSyntheticRows() {
    const unexpectedUsers = await pool.query(
      `SELECT count(*)::int AS count FROM users
       WHERE email NOT LIKE 'deletion-synthetic-%@example.test'
         AND email NOT LIKE '%@deleted.invalid'`
    );
    const unexpectedJobs = await pool.query(
      `SELECT count(*)::int AS count FROM account_deletion_jobs
       WHERE (canonical_uid IS NOT NULL AND canonical_uid NOT LIKE 'deletion-synthetic-%')
          OR (requested_by_uid IS NOT NULL AND requested_by_uid NOT LIKE 'deletion-synthetic-%')`
    );
    const unexpectedIdentityRows = await pool.query(
      `SELECT count(*)::int AS count FROM identity_approval_requests
       WHERE firebase_project_id NOT LIKE 'synthetic-%'
       UNION ALL
       SELECT count(*)::int AS count FROM identity_approval_audit
       WHERE firebase_project_id NOT LIKE 'synthetic-%'`
    );
    if (unexpectedUsers.rows[0].count || unexpectedJobs.rows[0].count || unexpectedIdentityRows.rows.some((row) => row.count)) {
      throw new Error('Refusing to reset non-synthetic rows in the deletion test database.');
    }
    await pool.query(`TRUNCATE TABLE
      account_deletion_mock_provider_calls, account_deletion_jobs, auth_session_revocations,
      google_identity_links, identity_approval_requests, identity_approval_audit, user_credentials,
      passenger_documents, passenger_payment_methods,
      drivers, rides, financial_ledger, payout_requests, safety_incidents, reward_transactions,
      ride_messages, users RESTART IDENTITY CASCADE`);
  }
  await resetSyntheticRows();
  suite.afterEach(resetSyntheticRows);

  async function createAccount({ google = true, role = 'passenger' } = {}) {
    const uid = `deletion-synthetic-${randomUUID()}`;
    const email = `${uid}@example.test`;
    const inserted = await pool.query(
      `INSERT INTO users (uid, email, full_name, phone, role, account_status)
       VALUES ($1, $2, 'Synthetic Deletion Account', '+68670000000', $3, 'active')
       RETURNING id, uid`,
      [uid, email, role]
    );
    const firebaseUid = google ? `firebase-${randomUUID()}` : null;
    if (google) {
      await pool.query(
        `INSERT INTO google_identity_links (firebase_project_id, firebase_uid, canonical_uid, verified_email)
         VALUES ('synthetic-deletion-project', $1, $2, $3)`,
        [firebaseUid, uid, email]
      );
    }
    return { id: inserted.rows[0].id, uid, email, firebaseUid, google };
  }

  function requestInput(account, overrides = {}) {
    return {
      requesterUid: account.uid,
      authenticatedUid: account.uid,
      authenticatedAtMs: Date.now() - 1000,
      authMethod: account.google ? 'google' : 'email',
      sessionId: `synthetic-session-${randomUUID()}`,
      idempotencyKey: randomUUID(),
      encryptionKey,
      ...(account.google ? {
        firebaseProjectId: 'synthetic-deletion-project',
        firebaseUid: account.firebaseUid,
      } : {}),
      ...overrides,
    };
  }

  function childEnvironment(mode, account, idempotencyKey) {
    return {
      RUN_ACCOUNT_DELETION_DB_TESTS: '1',
      ACCOUNT_DELETION_TEST_DATABASE_URL: connectionString,
      ACCOUNT_DELETION_TEST_KEY: mockKey,
      ACCOUNT_DELETION_CHILD_MODE: mode,
      ACCOUNT_DELETION_TEST_UID: account.uid,
      ACCOUNT_DELETION_TEST_FIREBASE_UID: account.firebaseUid,
      ACCOUNT_DELETION_TEST_IDEMPOTENCY_KEY: idempotencyKey,
      ACCOUNT_DELETION_TEST_AUTH_TIME_MS: String(Date.now() - 1000),
      DATABASE_URL: connectionString,
      SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
      RUN_ISOLATED_AUTH_TESTS: '0', RUN_REHEARSAL_AUTH_TESTS: '0',
    };
  }

  await suite.test('ownership, stale authentication, and failed DB connection fail closed', async () => {
    const account = await createAccount({ google: false });
    await assert.rejects(beginAccountDeletion(pool, requestInput(account, { authenticatedUid: 'different-account' })), /ownership/i);
    await assert.rejects(beginAccountDeletion(pool, requestInput(account, { authenticatedAtMs: Date.now() - 10 * 60 * 1000 })), /recent authentication/i);
    const jobs = await pool.query('SELECT count(*)::int AS count FROM account_deletion_jobs WHERE canonical_uid = $1', [account.uid]);
    assert.equal(jobs.rows[0].count, 0);

    const offlinePool = new pg.Pool({ host: '127.0.0.1', port: 65432, database: 'not_a_service', user: 'synthetic-only', password: 'synthetic-only', connectionTimeoutMillis: 150 });
    try { await assert.rejects(beginAccountDeletion(offlinePool, requestInput(account)), /connect|timeout/i); }
    finally { await offlinePool.end(); }
  });

  await suite.test('idempotency, pending access denial, and session revocation are durable', async () => {
    const account = await createAccount();
    const input = requestInput(account);
    const first = await beginAccountDeletion(pool, input);
    const repeated = await beginAccountDeletion(pool, input);
    assert.equal(first.replayed, false);
    assert.equal(repeated.replayed, true);
    assert.equal(repeated.requestId, first.requestId);
    const fingerprint = createHash('sha256').update(account.uid).digest('hex');
    const rows = await pool.query(
      'SELECT status FROM account_deletion_jobs WHERE request_id = $1 AND canonical_uid_fingerprint = $2',
      [first.requestId, fingerprint]
    );
    assert.equal(rows.rows.length, 1);
    assert.equal(await accountDeletionAccessAllowed(account.uid, async () => rows.rows), false);
    const user = await pool.query('SELECT account_status, session_version FROM users WHERE id = $1', [account.id]);
    assert.deepEqual(user.rows[0], { account_status: 'deletion_pending', session_version: 2 });
    const revoked = await pool.query('SELECT reason FROM auth_session_revocations WHERE session_id = $1', [input.sessionId]);
    assert.equal(revoked.rows[0].reason, 'account_deletion_requested');
    const job = await pool.query('SELECT provider_uid_ciphertext, provider_uid_iv, provider_uid_tag FROM account_deletion_jobs WHERE request_id=$1', [first.requestId]);
    assert.ok(job.rows[0].provider_uid_ciphertext);
    assert.ok(!JSON.stringify(job.rows[0]).includes(account.firebaseUid));
  });

  await suite.test('real auth middleware rejects a custom session after deletion is requested', async () => {
    const account = await createAccount({ google: false });
    const sessionId = `synthetic-session-${randomUUID()}`;
    const previousEnv = {
      DATABASE_URL: process.env.DATABASE_URL,
      TARAWA_ISOLATED_DATABASE_URL: process.env.TARAWA_ISOLATED_DATABASE_URL,
      SQL_HOST: process.env.SQL_HOST,
      SQL_PORT: process.env.SQL_PORT,
      SQL_USER: process.env.SQL_USER,
      SQL_PASSWORD: process.env.SQL_PASSWORD,
      SQL_DB_NAME: process.env.SQL_DB_NAME,
      AUTH_SESSION_SECRET: process.env.AUTH_SESSION_SECRET,
      NODE_ENV: process.env.NODE_ENV,
      ENABLE_UTAH_TEST_AREA: process.env.ENABLE_UTAH_TEST_AREA,
      ENABLE_DEVELOPMENT_TEST_PAYMENTS: process.env.ENABLE_DEVELOPMENT_TEST_PAYMENTS,
      STRIPE_MODE: process.env.STRIPE_MODE,
      PGSSLMODE: process.env.PGSSLMODE,
    };
    process.env.DATABASE_URL = connectionString;
    process.env.TARAWA_ISOLATED_DATABASE_URL = connectionString;
    process.env.SQL_HOST = '';
    process.env.SQL_PORT = '';
    process.env.SQL_USER = '';
    process.env.SQL_PASSWORD = '';
    process.env.SQL_DB_NAME = '';
    process.env.NODE_ENV = 'production';
    process.env.ENABLE_UTAH_TEST_AREA = 'false';
    process.env.ENABLE_DEVELOPMENT_TEST_PAYMENTS = 'false';
    process.env.STRIPE_MODE = 'test';
    process.env.PGSSLMODE = 'disable';
    process.env.AUTH_SESSION_SECRET = randomBytes(32).toString('hex');
    try {
      const { isCanonicalAccountAccessible, requireAuth, signSessionToken, verifyAuthToken, verifySessionToken } = await import('../src/middleware/auth.ts');
      const token = signSessionToken({
        uid: account.uid,
        email: account.email,
        name: 'Synthetic Deletion Account',
        authMethod: 'email',
        sessionId,
        sessionVersion: 1,
      });
      assert.equal(verifySessionToken(token)?.uid, account.uid);
      assert.equal(await isCanonicalAccountAccessible(account.uid), true);
      assert.ok(await verifyAuthToken(token));
      const response = new EventEmitter();
      response.status = function status(code) { this.statusCode = code; return this; };
      response.json = function json(body) { this.body = body; return this; };
      let nextCalled = false;
      await requireAuth(
        { headers: { authorization: `Bearer ${token}` }, method: 'PATCH', path: '/api/me/preferences' },
        response,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, true);
      let deletionCommitted = false;
      const deletionPromise = beginAccountDeletion(pool, requestInput(account, { sessionId }))
        .then((result) => { deletionCommitted = true; return result; });
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(deletionCommitted, false, 'deletion must wait for the in-flight authenticated mutation lease');
      response.emit('finish');
      const deletion = await deletionPromise;
      assert.equal(deletion.status, 'pending');
      assert.equal(await verifyAuthToken(token), null);
      await processOneAccountDeletion(pool, 'synthetic-local-worker', encryptionKey, {
        async revokeRefreshTokens() {},
        async deleteUser() {},
      });
      assert.equal(await verifyAuthToken(token), null);
    } finally {
      for (const [name, value] of Object.entries(previousEnv)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  await suite.test('two separate request processes create one durable job', async () => {
    const account = await createAccount();
    const idempotencyKey = randomUUID();
    const env = childEnvironment('request', account, idempotencyKey);
    const [first, second] = await Promise.all([runChild(env), runChild(env)]);
    assert.equal(first.requestId, second.requestId);
    assert.equal([first, second].filter((result) => !result.replayed).length, 1);
    const count = await pool.query('SELECT count(*)::int AS count FROM account_deletion_jobs WHERE canonical_uid=$1', [account.uid]);
    assert.equal(count.rows[0].count, 1);
  });

  await suite.test('active rides and unsettled payouts require review and create no job', async () => {
    const active = await createAccount({ google: false });
    await pool.query(
      `INSERT INTO rides (ride_code, passenger_uid, pickup_address, pickup_lat, pickup_lng,
       dropoff_address, dropoff_lat, dropoff_lng, distance_km, duration_min, gross_fare_usd, status)
       VALUES ($1, $2, 'Synthetic pickup', 1, 1, 'Synthetic destination', 1.1, 1.1, 1, 5, 5, 'in_progress')`,
      [`${randomUUID()}`, active.uid]
    );
    await assert.rejects(beginAccountDeletion(pool, requestInput(active)), /active rides/i);

    const payout = await createAccount({ google: false, role: 'driver' });
    await pool.query(
      `INSERT INTO payout_requests (driver_uid, driver_name, country_code, currency_code, amount_usd, payout_method, status)
       VALUES ($1, 'Synthetic Driver', 'KI', 'AUD', 5, 'synthetic', 'processing')`,
      [payout.uid]
    );
    await assert.rejects(beginAccountDeletion(pool, requestInput(payout)), /financial records/i);
    const jobs = await pool.query('SELECT count(*)::int AS count FROM account_deletion_jobs WHERE canonical_uid IN ($1, $2)', [active.uid, payout.uid]);
    assert.equal(jobs.rows[0].count, 0);
  });

  await suite.test('ambiguous cross-project identities and approval history require review', async () => {
    const linked = await createAccount();
    await pool.query(
      `INSERT INTO google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email)
       VALUES ('synthetic-legacy-project',$1,$2,$3)`,
      [`legacy-${randomUUID()}`, linked.uid, linked.email]
    );
    await assert.rejects(beginAccountDeletion(pool, requestInput(linked)), /Cross-project or ambiguous provider identity/i);

    const reviewed = await createAccount({ google: false });
    await pool.query(
      `INSERT INTO identity_approval_requests
       (firebase_project_id,firebase_uid,canonical_uid,status,requested_by_uid,evidence_type,evidence_fingerprint)
       VALUES ('synthetic-approval-project',$1,$2,'pending',$2,'synthetic-test','synthetic-fingerprint')`,
      [`approval-${randomUUID()}`, reviewed.uid]
    );
    await assert.rejects(beginAccountDeletion(pool, requestInput(reviewed)), /Retention review is required/i);
    const jobs = await pool.query('SELECT count(*)::int AS count FROM account_deletion_jobs WHERE canonical_uid IN ($1,$2)', [linked.uid, reviewed.uid]);
    assert.equal(jobs.rows[0].count, 0);
  });

  await suite.test('request transaction interruption rolls back job, account lock, and audit event', async () => {
    const account = await createAccount({ google: false });
    await pool.query(`CREATE OR REPLACE FUNCTION fail_synthetic_deletion_event() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.event_type = 'requested' THEN RAISE EXCEPTION 'synthetic interruption'; END IF; RETURN NEW; END $$`);
    await pool.query(`CREATE TRIGGER fail_synthetic_deletion_event BEFORE INSERT ON account_deletion_events
      FOR EACH ROW EXECUTE FUNCTION fail_synthetic_deletion_event()`);
    try { await assert.rejects(beginAccountDeletion(pool, requestInput(account)), /synthetic interruption/i); }
    finally {
      await pool.query('DROP TRIGGER fail_synthetic_deletion_event ON account_deletion_events');
      await pool.query('DROP FUNCTION fail_synthetic_deletion_event()');
    }
    const user = await pool.query('SELECT account_status, session_version FROM users WHERE id=$1', [account.id]);
    assert.deepEqual(user.rows[0], { account_status: 'active', session_version: 1 });
    const jobs = await pool.query('SELECT count(*)::int AS count FROM account_deletion_jobs WHERE canonical_uid=$1', [account.uid]);
    assert.equal(jobs.rows[0].count, 0);
  });

  await suite.test('permanent mocked provider failure keeps account denied with recovery evidence', async () => {
    const account = await createAccount();
    const request = await beginAccountDeletion(pool, requestInput(account));
    let deleteCalls = 0;
    const result = await processOneAccountDeletion(pool, 'synthetic-worker-permanent-failure', encryptionKey, {
      async revokeRefreshTokens() {
        throw Object.assign(new Error('synthetic permission denial'), { code: 'auth/insufficient-permission' });
      },
      async deleteUser() { deleteCalls++; },
    });
    assert.equal(result.status, 'failed');
    assert.equal(deleteCalls, 0);
    const job = await pool.query(
      'SELECT status,last_error_code,provider_uid_ciphertext,canonical_uid FROM account_deletion_jobs WHERE request_id=$1',
      [request.requestId]
    );
    assert.equal(job.rows[0].status, 'failed');
    assert.equal(job.rows[0].last_error_code, 'auth/insufficient-permission');
    assert.match(job.rows[0].provider_uid_ciphertext, /^[A-Za-z0-9+/]+=*$/);
    assert.equal(job.rows[0].canonical_uid, account.uid);
    const user = await pool.query('SELECT account_status FROM users WHERE uid=$1', [account.uid]);
    assert.equal(user.rows[0].account_status, 'deletion_pending');
    assert.equal(await accountDeletionAccessAllowed(account.uid, async () => job.rows), false);
    const events = await pool.query('SELECT event_type,error_code FROM account_deletion_events WHERE job_id=(SELECT id FROM account_deletion_jobs WHERE request_id=$1) ORDER BY id', [request.requestId]);
    assert.deepEqual(events.rows.at(-1), { event_type: 'provider_retry_exhausted', error_code: 'auth/insufficient-permission' });
  });

  await suite.test('rollback refuses to remove a pending deletion job or its audit state', async () => {
    const account = await createAccount({ google: false });
    const request = await beginAccountDeletion(pool, requestInput(account));
    const rollbackSql = await readFile(new URL('../drizzle/0009_durable_account_deletion.rollback.sql', import.meta.url), 'utf8');
    const client = await pool.connect();
    try {
      await assert.rejects(client.query(rollbackSql), /Refusing rollback while deletion request\/audit records exist/);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    const preserved = await pool.query('SELECT status FROM account_deletion_jobs WHERE request_id=$1', [request.requestId]);
    assert.equal(preserved.rows[0].status, 'pending');
    const columns = await pool.query(
      `SELECT count(*)::int AS count FROM information_schema.columns
       WHERE table_schema='public' AND table_name='account_deletion_jobs' AND column_name='request_id'`
    );
    assert.equal(columns.rows[0].count, 1);
  });

  await suite.test('mocked provider timeout retries after restart and preserves audit/financial records', async (subtest) => {
    const account = await createAccount({ role: 'driver' });
    const driver = await pool.query(
      `INSERT INTO drivers (user_id, uid, full_name, email, vehicle_make, vehicle_model, plate_number, license_number,
       available_balance_usd, is_online) VALUES ($1,$2,'Synthetic Driver',$3,'Synthetic','Vehicle','SYNTH-01','SYNTH-LICENSE',0,true)
       RETURNING id`,
      [account.id, account.uid, account.email]
    );
    const ride = await pool.query(
      `INSERT INTO rides (ride_code, passenger_uid, passenger_name, driver_uid, driver_name, pickup_address,
       pickup_lat,pickup_lng,dropoff_address,dropoff_lat,dropoff_lng,distance_km,duration_min,gross_fare_usd,
       payment_status,status)
       VALUES ($1,$2,'Synthetic Passenger',$2,'Synthetic Driver','Synthetic pickup',1,1,'Synthetic dropoff',1.1,1.1,1,5,9.5,'captured','completed') RETURNING id`,
      [randomUUID(), account.uid]
    );
    await pool.query(`INSERT INTO financial_ledger (ride_id,entry_type,country_code,currency_code,amount_usd,description)
      VALUES ($1,'gross_booking','KI','AUD',9.5,'Synthetic retained ledger row')`, [ride.rows[0].id]);
    await pool.query(`INSERT INTO payout_requests (driver_uid,driver_name,country_code,currency_code,amount_usd,payout_method,status)
      VALUES ($1,'Synthetic Driver','KI','AUD',5,'synthetic','paid')`, [account.uid]);
    await pool.query(`INSERT INTO safety_incidents (ride_id,reporter_uid,reporter_name,reporter_role,category,description)
      VALUES ($1,$2,'Synthetic Driver','driver','complaint','Synthetic audit detail')`, [ride.rows[0].id, account.uid]);
    await pool.query(`INSERT INTO reward_transactions (user_uid,ride_id,type,points_delta,description)
      VALUES ($1,$2,'ride_earned',10,'Synthetic reward audit')`, [account.uid, ride.rows[0].id]);
    await pool.query(`INSERT INTO ride_messages (ride_id,sender_uid,sender_name,sender_role,body)
      VALUES ($1,$2,'Synthetic Driver','driver','Synthetic retained message')`, [ride.rows[0].id, account.uid]);

    const input = requestInput(account);
    const request = await beginAccountDeletion(pool, input);
    let firstRevokeCalls = 0;
    let firstDeleteCalls = 0;
    let firstRevokeRecorded = false;
    let firstDeleteRecorded = false;
    let simulatedEffects = 0;
    let simulatedProviderDeleted = false;
    const provider = {
      async revokeRefreshTokens() {
        firstRevokeCalls += 1;
        firstRevokeRecorded = true;
      },
      async deleteUser() {
        firstDeleteCalls += 1;
        firstDeleteRecorded = true;
        if (!simulatedProviderDeleted) {
          simulatedProviderDeleted = true;
          simulatedEffects += 1;
        }
        return new Promise(() => {});
      },
    };
    const first = await processOneAccountDeletion(pool, 'synthetic-worker-first', encryptionKey, provider, { retryDelayMs: 0, providerOperationTimeoutMs: 50 });
    assert.equal(first.status, 'retry');
    assert.equal(firstRevokeCalls, 1);
    assert.equal(firstRevokeRecorded, true, 'first attempt must finish recording revoke before the restart');
    assert.equal(firstDeleteCalls, 1, 'first attempt must reach mocked deletion before the restart');
    assert.equal(firstDeleteRecorded, true, 'first attempt must finish recording mocked deletion before the restart');
     assert.equal(simulatedEffects, 1);
     assert.equal(simulatedProviderDeleted, true);
     const pending = await pool.query('SELECT status,attempt_count,lease_owner,provider_deleted_at FROM account_deletion_jobs WHERE request_id=$1', [request.requestId]);
     assert.deepEqual(pending.rows[0], { status: 'retry', attempt_count: 1, lease_owner: null, provider_deleted_at: null });
     const revokedBefore = await pool.query('SELECT reason FROM auth_session_revocations WHERE session_id=$1', [input.sessionId]);
     assert.equal(revokedBefore.rows[0].reason, 'account_deletion_requested');
     subtest.diagnostic(`synthetic-qualification:${JSON.stringify({ phase: 'after-timeout', revokeCalls: 1, deleteCalls: 1, effects: simulatedEffects, providerDeleted: simulatedProviderDeleted, jobStatus: 'retry', leaseOwned: false, providerResultPersisted: false, sessionRevoked: true })}`);
    await pool.query(
      `INSERT INTO account_deletion_mock_provider_calls (provider_uid_fingerprint,operation)
       VALUES ($1,'revoke'), ($1,'delete'), ($1,'effect')`,
      [createHash('sha256').update(`synthetic-deletion-project:${account.firebaseUid}`).digest('hex')]
    );

    const restarted = await runChild({
      RUN_ACCOUNT_DELETION_DB_TESTS: '1',
      ACCOUNT_DELETION_TEST_DATABASE_URL: connectionString,
      ACCOUNT_DELETION_TEST_KEY: mockKey,
      ACCOUNT_DELETION_CHILD_MODE: 'worker',
      ACCOUNT_DELETION_IDEMPOTENT_MOCK: '1',
      ACCOUNT_DELETION_TEST_UID: account.uid,
      ACCOUNT_DELETION_TEST_FIREBASE_UID: account.firebaseUid,
      DATABASE_URL: connectionString,
      SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
      RUN_ISOLATED_AUTH_TESTS: '0', RUN_REHEARSAL_AUTH_TESTS: '0',
    });
    assert.equal(restarted.status, 'completed');
    const providerOutcomes = await pool.query("SELECT operation,call_count FROM account_deletion_mock_provider_calls WHERE operation IN ('delete','revoke') ORDER BY operation");
    assert.deepEqual(providerOutcomes.rows, [{ operation: 'delete', call_count: 2 }, { operation: 'revoke', call_count: 2 }]);
    const effect = await pool.query("SELECT call_count FROM account_deletion_mock_provider_calls WHERE operation='effect'");
    assert.deepEqual(effect.rows, [{ call_count: 1 }]);
    const finalJob = await pool.query(
      `SELECT status,canonical_uid,requested_by_uid,canonical_uid_fingerprint,
              provider_uid_ciphertext,anonymized_uid FROM account_deletion_jobs WHERE request_id=$1`,
      [request.requestId]
    );
    assert.equal(finalJob.rows[0].status, 'completed');
    assert.equal(finalJob.rows[0].canonical_uid, null);
    assert.equal(finalJob.rows[0].requested_by_uid, null);
    assert.equal(finalJob.rows[0].provider_uid_ciphertext, null);
    assert.equal(finalJob.rows[0].canonical_uid_fingerprint, createHash('sha256').update(account.uid).digest('hex'));
    const tombstoneUid = finalJob.rows[0].anonymized_uid;
    const user = await pool.query('SELECT uid,email,account_status,role,session_version FROM users WHERE id=$1', [account.id]);
    assert.equal(user.rows[0].uid, tombstoneUid);
    assert.equal(user.rows[0].account_status, 'deleted');
    assert.equal(user.rows[0].role, 'passenger');
    assert.match(user.rows[0].email, /@deleted\.invalid$/);
    assert.equal(user.rows[0].session_version, 3);
    const rideAfter = await pool.query('SELECT passenger_uid,passenger_name,driver_uid,driver_name,gross_fare_usd,payment_status FROM rides WHERE id=$1', [ride.rows[0].id]);
    assert.deepEqual(rideAfter.rows[0], { passenger_uid: tombstoneUid, passenger_name: 'Deleted Passenger', driver_uid: null, driver_name: 'Deleted Driver', gross_fare_usd: 9.5, payment_status: 'captured' });
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM financial_ledger WHERE ride_id=$1', [ride.rows[0].id])).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM payout_requests WHERE driver_uid=$1 AND status=$2', [tombstoneUid, 'paid'])).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM safety_incidents WHERE reporter_uid=$1 AND description=$2', [tombstoneUid, 'Synthetic audit detail'])).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM reward_transactions WHERE user_uid=$1', [tombstoneUid])).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM ride_messages WHERE sender_uid=$1 AND body=$2', [tombstoneUid, 'Synthetic retained message'])).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM google_identity_links WHERE canonical_uid=$1', [account.uid])).rows[0].count, 0);
    const events = await pool.query('SELECT event_type FROM account_deletion_events WHERE job_id=(SELECT id FROM account_deletion_jobs WHERE request_id=$1) ORDER BY id', [request.requestId]);
    assert.deepEqual(events.rows.map((row) => row.event_type), ['requested','provider_retry_scheduled','provider_deleted','completed']);
    const accessRows = await pool.query('SELECT status FROM account_deletion_jobs WHERE canonical_uid_fingerprint=$1', [finalJob.rows[0].canonical_uid_fingerprint]);
    assert.equal(await accountDeletionAccessAllowed(account.uid, async () => accessRows.rows), false);
    assert.ok(driver.rows[0].id);
    const revokedAfter = await pool.query('SELECT reason FROM auth_session_revocations WHERE session_id=$1', [input.sessionId]);
    assert.equal(revokedAfter.rows[0].reason, 'account_deletion_requested');
    subtest.diagnostic(`synthetic-qualification:${JSON.stringify({ phase: 'after-restart', revokeCalls: 2, deleteCalls: 2, effects: effect.rows[0].call_count, providerDeleted: true, jobStatus: 'completed', leaseOwned: false, providerResultPersisted: true, sessionRevoked: true, retentionVerified: true })}`);
  });

  await suite.test('stale worker cannot finalize after ownership changes', async () => {
    const account = await createAccount();
    const request = await beginAccountDeletion(pool, requestInput(account));
    let notifyEntered;
    let releaseProvider;
    const entered = new Promise((resolve) => { notifyEntered = resolve; });
    const proceed = new Promise((resolve) => { releaseProvider = resolve; });
    const worker = processOneAccountDeletion(pool, 'synthetic-stale-worker', encryptionKey, {
      async revokeRefreshTokens() { notifyEntered(); await proceed; },
      async deleteUser() {},
    });
    await Promise.race([entered, worker.then(() => { throw new Error('Synthetic worker ended before entering the provider.'); })]);
    let updateError;
    try {
      const update = await pool.query("UPDATE account_deletion_jobs SET lease_owner='synthetic-successor' WHERE request_id=$1 AND lease_owner='synthetic-stale-worker'", [request.requestId]);
      assert.equal(update.rowCount, 1);
    } catch (error) {
      updateError = error;
    } finally {
      releaseProvider();
    }
    const result = await worker;
    if (updateError) throw updateError;
    assert.equal(result.status, 'lease_lost');
    const job = await pool.query('SELECT status,lease_owner,provider_deleted_at FROM account_deletion_jobs WHERE request_id=$1', [request.requestId]);
    assert.deepEqual(job.rows[0], { status: 'processing', lease_owner: 'synthetic-successor', provider_deleted_at: null });
    const user = await pool.query('SELECT account_status FROM users WHERE uid=$1', [account.uid]);
    assert.equal(user.rows[0].account_status, 'deletion_pending');
  });

  await suite.test('two separate worker processes claim one job and call only the mocked provider', async () => {
    const account = await createAccount();
    await pool.query('TRUNCATE account_deletion_mock_provider_calls');
    const request = await beginAccountDeletion(pool, requestInput(account));
    const environment = {
      RUN_ACCOUNT_DELETION_DB_TESTS: '1',
      ACCOUNT_DELETION_TEST_DATABASE_URL: connectionString,
      ACCOUNT_DELETION_TEST_KEY: mockKey,
      ACCOUNT_DELETION_CHILD_MODE: 'worker',
      ACCOUNT_DELETION_WORKER_BARRIER: '1',
      ACCOUNT_DELETION_TEST_UID: account.uid,
      ACCOUNT_DELETION_TEST_FIREBASE_UID: account.firebaseUid,
      DATABASE_URL: connectionString,
      SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
      RUN_ISOLATED_AUTH_TESTS: '0', RUN_REHEARSAL_AUTH_TESTS: '0',
    };
    const results = await runSynchronizedWorkers({
      args: ['--import', 'tsx', workerScript],
      environment,
    });
    assert.equal(results.filter((result) => result.status === 'completed').length, 1);
    const job = await pool.query('SELECT status FROM account_deletion_jobs WHERE request_id=$1', [request.requestId]);
    assert.equal(job.rows[0].status, 'completed');
    const providerCalls = await pool.query('SELECT operation,call_count FROM account_deletion_mock_provider_calls ORDER BY operation');
    assert.deepEqual(providerCalls.rows, [{ operation: 'delete', call_count: 1 }, { operation: 'revoke', call_count: 1 }]);
  });
});