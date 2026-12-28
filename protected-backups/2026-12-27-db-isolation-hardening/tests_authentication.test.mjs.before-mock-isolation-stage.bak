import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { canChangeUserRole } from '../src/lib/authorization.ts';
import { canUseOperatingCountry } from '../src/lib/developmentTestArea.ts';
import { verifyTrustedGoogleToken } from '../src/lib/firebaseTokenVerification.ts';
import { assertSyntheticDatabaseTarget } from '../src/lib/databaseIsolation.ts';

test('privileged role changes require an existing owner', () => {
  assert.equal(canChangeUserRole('passenger', 'passenger', 'admin'), false);
  assert.equal(canChangeUserRole('admin', 'admin', 'owner'), false);
  assert.equal(canChangeUserRole('admin', 'passenger', 'owner'), false);
  assert.equal(canChangeUserRole('admin', 'owner', 'passenger'), false);
  assert.equal(canChangeUserRole('admin', 'passenger', 'driver'), true);
  assert.equal(canChangeUserRole('owner', 'passenger', 'admin'), true);
});

test('isolated project-scoped Firebase authentication and migrations', {
  skip: process.env.RUN_ISOLATED_AUTH_TESTS !== '1',
}, async (suite) => {
  const isolation = assertSyntheticDatabaseTarget(process.env);
  const primaryConfig = { connectionString: isolation.url };
  const admin = new pg.Client({ ...primaryConfig, connectionTimeoutMillis: 10000 });
  const database = `tarawa_auth_isolated_${randomBytes(12).toString('hex')}`;
  let created = false;
  let client;
  const originalEnvironment = {
    DATABASE_URL: process.env.DATABASE_URL,
    TARAWA_ISOLATED_DATABASE_URL: process.env.TARAWA_ISOLATED_DATABASE_URL,
    TARAWA_DATABASE_ALLOWLIST: process.env.TARAWA_DATABASE_ALLOWLIST,
  };
  try {
    await admin.connect();
    const current = (await admin.query('select current_database() as name')).rows[0].name;
    assert.equal(current, 'tarawa_auth_synthetic_test', 'refusing to create an isolated database on an unexpected connection');
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;

    const testUrl = new URL(primaryConfig.connectionString);
    testUrl.pathname = `/${database}`;
    const testConnectionString = testUrl.toString();
    process.env.DATABASE_URL = testConnectionString;
    process.env.TARAWA_ISOLATED_DATABASE_URL = testConnectionString;
    process.env.TARAWA_DATABASE_ALLOWLIST = `${process.env.TARAWA_DATABASE_ALLOWLIST},${database}`;
    const testConfig = { connectionString: assertSyntheticDatabaseTarget(process.env).url };
    process.env.ENABLE_UTAH_TEST_AREA = 'false';
    process.env.FIREBASE_PROJECT_ID = 'tarawa-ride-web-test';
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    client = new pg.Client(testConfig);
    await client.connect();
    assert.equal((await client.query('select current_database() as name')).rows[0].name, database);
    await client.query(`
      CREATE TABLE users (
        id serial PRIMARY KEY, uid text NOT NULL UNIQUE, email text NOT NULL,
        full_name text NOT NULL DEFAULT 'Traveler', phone text NOT NULL DEFAULT '',
        session_version integer NOT NULL DEFAULT 1,
        role text NOT NULL DEFAULT 'passenger', country_code text NOT NULL DEFAULT 'KI',
        preferred_city_id integer, preferred_language text NOT NULL DEFAULT 'en',
        preferred_currency text NOT NULL DEFAULT 'AUD', referral_code text NOT NULL DEFAULT '',
        referred_by text NOT NULL DEFAULT '', rating double precision NOT NULL DEFAULT 4.95,
        reward_points integer NOT NULL DEFAULT 250, avatar_url text NOT NULL DEFAULT '',
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE google_identity_links (
        firebase_uid text PRIMARY KEY, canonical_uid text NOT NULL, verified_email text NOT NULL,
        firebase_project_id text NOT NULL DEFAULT '', created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE user_credentials (
        id serial PRIMARY KEY, user_uid text NOT NULL UNIQUE, auth_method text NOT NULL,
        email_normalized text NOT NULL DEFAULT '', phone_normalized text NOT NULL DEFAULT '',
        password_hash text NOT NULL CHECK (password_hash <> 'invalid'),
        created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
      );
      INSERT INTO users (uid, email, role) VALUES
        ('canonical-owner', 'owner@example.test', 'owner'),
        ('canonical-rider', 'duplicate@example.test', 'passenger'),
        ('canonical-driver', 'duplicate@example.test', 'driver');
    `);
    const deletionJobsMigration = await readFile(new URL('../drizzle/0008_account_deletion_jobs.sql', import.meta.url), 'utf8');
    await client.query(deletionJobsMigration);
    const durableDeletionMigration = await readFile(new URL('../drizzle/0009_durable_account_deletion.sql', import.meta.url), 'utf8');
    await client.query(durableDeletionMigration);
    const forward = await readFile(new URL('../drizzle/0005_scope_google_identity_links.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../drizzle/0005_scope_google_identity_links.rollback.sql', import.meta.url), 'utf8');
    await suite.test('forward migration refuses blank, orphaned, and duplicate legacy mappings', async () => {
      const fixtures = [
        "('','blank-uid','canonical-owner','x@example.test')",
        "('legacy-project','orphan-uid','missing','x@example.test')",
        "('legacy-project','duplicate-1','canonical-owner','x@example.test'), ('legacy-project','duplicate-2','canonical-owner','x@example.test')",
      ];
      for (const fixture of fixtures) {
        await client.query(`insert into google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email) values ${fixture}`);
        await assert.rejects(client.query(forward));
        await client.query('ROLLBACK');
        await client.query('delete from google_identity_links');
      }
      assert.equal((await client.query('select count(*)::int as count from users')).rows[0].count, 3);
    });
    await client.query(forward);
    await client.query(`
      INSERT INTO google_identity_links (firebase_project_id, firebase_uid, canonical_uid, verified_email) VALUES
        ('tarawa-ride-web-test', 'shared-firebase-uid', 'canonical-owner', 'owner@example.test'),
        ('phat-gamma-bg33w', 'shared-firebase-uid', 'canonical-rider', 'duplicate@example.test'),
        ('tarawa-ride-web-test', 'driver-firebase-uid', 'canonical-driver', 'duplicate@example.test')
    `);
    const initialUsers = (await client.query('select uid, email, role, reward_points from users order by uid')).rows;
    const { getOrCreateUser, verifyAuthToken, requireAdmin } = await import('../src/middleware/auth.ts');
    const { adminAuth } = await import('../src/lib/firebase-admin.ts');
    assert.equal(adminAuth.app.options.projectId, 'tarawa-ride-web-test');
    const tokenClaims = {
      uid: 'shared-firebase-uid', aud: 'tarawa-ride-web-test',
      iss: 'https://securetoken.google.com/tarawa-ride-web-test',
      email: 'owner@example.test', email_verified: true,
      firebase: { sign_in_provider: 'google.com' },
    };
    const originalVerify = adminAuth.verifyIdToken;
    await suite.test('mocked Firebase verification rejects an old-project token on the new project', async () => {
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const token = `${encode({ alg: 'RS256', kid: 'synthetic', typ: 'JWT' })}.${encode({
        aud: 'phat-gamma-bg33w', iss: 'https://securetoken.google.com/phat-gamma-bg33w',
        sub: 'synthetic-user', iat: now - 1, exp: now + 3600,
      })}.c2lnbmF0dXJl`;
      const result = await verifyTrustedGoogleToken(token, 'tarawa-ride-web-test', async (value, checkRevoked) => {
        assert.equal(checkRevoked, true);
        const claims = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8'));
        if (claims.aud !== 'tarawa-ride-web-test') throw new Error('Wrong Firebase audience.');
        return claims;
      });
      assert.equal(result, null);
    });
    adminAuth.verifyIdToken = async (token) => JSON.parse(token);

    await suite.test('project-scoped collisions resolve to their own canonical users', async () => {
      assert.equal((await getOrCreateUser('shared-firebase-uid', 'tarawa-ride-web-test')).uid, 'canonical-owner');
      assert.equal((await getOrCreateUser('shared-firebase-uid', 'phat-gamma-bg33w')).uid, 'canonical-rider');
      assert.equal(await getOrCreateUser('shared-firebase-uid', 'untrusted-project'), null);
    });
    await suite.test('tokens reject untrusted project, issuer, provider and unverified email', async () => {
      for (const change of [
        { aud: 'phat-gamma-bg33w' },
        { iss: 'https://securetoken.google.com/phat-gamma-bg33w' },
        { firebase: { sign_in_provider: 'password' } },
        { email_verified: false },
        { email: '' },
      ]) assert.equal(await verifyAuthToken(JSON.stringify({ ...tokenClaims, ...change })), null);
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      try {
        assert.equal(await verifyAuthToken(JSON.stringify(tokenClaims)), null);
      } finally {
        delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
      }
    });
    await suite.test('email matches, including ambiguous matches and owner email, never authorize linking', async () => {
      for (const email of ['duplicate@example.test', 'owner@example.test', 'new@example.test']) {
        assert.equal(await verifyAuthToken(JSON.stringify({ ...tokenClaims, uid: 'unknown-identity', email })), null);
      }
      assert.equal((await client.query('select count(*)::int as count from users')).rows[0].count, 3);
      assert.equal((await client.query('select count(*)::int as count from google_identity_links')).rows[0].count, 3);
    });
    await suite.test('concurrent requests preserve canonical UID, roles, data and Utah authorization', async () => {
      const results = await Promise.all(Array.from({ length: 40 }, () => verifyAuthToken(JSON.stringify(tokenClaims))));
      assert.ok(results.every((result) => result?.dbUser.uid === 'canonical-owner' && result.dbUser.role === 'owner'));
      assert.deepEqual((await client.query('select uid, email, role, reward_points from users order by uid')).rows, initialUsers);
      const utah = { NODE_ENV: 'development', ENABLE_UTAH_TEST_AREA: 'true', ENABLE_DEVELOPMENT_TEST_PAYMENTS: 'true', STRIPE_MODE: 'test', DEVELOPMENT_TEST_ACCOUNT_UIDS: 'canonical-owner' };
      assert.equal(canUseOperatingCountry(results[0].dbUser.uid, 'US', utah), true);
      assert.equal(canUseOperatingCountry(tokenClaims.uid, 'US', utah), false);
    });
    await suite.test('administrator access does not follow token email', async () => {
      let status;
      let passed = false;
      await requireAdmin({ dbUser: { role: 'passenger' }, user: { email: 'owner@example.test' }, authMethod: 'google' }, { status(code) { status = code; return this; }, json() {} }, () => { passed = true; });
      assert.equal(status, 403);
      assert.equal(passed, false);
    });
    await suite.test('constraints prevent conflicting mappings and orphan identities', async () => {
      await assert.rejects(client.query("insert into google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email) values ('tarawa-ride-web-test','shared-firebase-uid','canonical-rider','x@example.test')"), { code: '23505' });
      await assert.rejects(client.query("insert into google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email) values ('tarawa-ride-web-test','another','canonical-owner','x@example.test')"), { code: '23505' });
      await assert.rejects(client.query("insert into google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email) values ('tarawa-ride-web-test','orphan','missing','x@example.test')"), { code: '23503' });
      await assert.rejects(client.query("delete from users where uid='canonical-owner'"), { code: '23001' });
    });
    await suite.test('concurrent conflicting identity approvals cannot overwrite each other', async () => {
      const second = new pg.Client(testConfig);
      await second.connect();
      try {
        const query = 'insert into google_identity_links (firebase_project_id,firebase_uid,canonical_uid,verified_email) values ($1,$2,$3,$4)';
        const results = await Promise.allSettled([
          client.query(query, ['race-project', 'race-uid', 'canonical-owner', 'owner@example.test']),
          second.query(query, ['race-project', 'race-uid', 'canonical-rider', 'duplicate@example.test']),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
        const rejected = results.find((result) => result.status === 'rejected');
        assert.equal(rejected.reason.code, '23505');
        assert.equal((await client.query("select count(*)::int as count from google_identity_links where firebase_project_id='race-project' and firebase_uid='race-uid'")).rows[0].count, 1);
        await client.query("delete from google_identity_links where firebase_project_id='race-project'");
      } finally {
        await second.end();
      }
    });
    await suite.test('rollback refuses UID collisions and preserves all canonical users', async () => {
      await assert.rejects(client.query(rollback));
      await client.query('ROLLBACK');
      assert.deepEqual((await client.query('select uid, email, role, reward_points from users order by uid')).rows, initialUsers);
      await client.query("delete from google_identity_links where firebase_project_id='phat-gamma-bg33w'");
      await client.query(rollback);
      assert.deepEqual((await client.query('select uid, email, role, reward_points from users order by uid')).rows, initialUsers);
      assert.equal((await client.query('select count(*)::int as count from google_identity_links')).rows[0].count, 2);
    });
    await suite.test('concurrent email and phone registration prevents duplicates and partial users', async () => {
      const { registerCanonicalUser, updateCanonicalProfile } = await import('../src/lib/accountRegistration.ts');
      const input = {
        uid: 'new-user', email: 'new@example.test', fullName: 'Test User', phone: '',
        referralCode: 'TEST', authMethod: 'email', emailNormalized: 'new@example.test',
        phoneNormalized: '', passwordHash: 'synthetic-hash',
      };
      const results = await Promise.all(Array.from({ length: 12 }, (_, index) =>
        registerCanonicalUser({ ...input, uid: `new-user-${index}` })
      ));
      assert.equal(results.filter(Boolean).length, 1);
      assert.equal((await client.query("select count(*)::int as count from users where email='new@example.test'")).rows[0].count, 1);
      const phone = '+68612345';
      const phoneResults = await Promise.all([
        registerCanonicalUser({ ...input, uid: 'phone-race-email', email: 'phone@example.test', emailNormalized: 'phone@example.test', phone, phoneNormalized: phone }),
        registerCanonicalUser({ ...input, uid: 'phone-race-phone', email: 'placeholder@example.test', emailNormalized: '', authMethod: 'phone', phone, phoneNormalized: phone }),
      ]);
      assert.equal(phoneResults.filter(Boolean).length, 1);
      const profilePhone = '+68654321';
      const [profileResult, competingRegistration] = await Promise.all([
        updateCanonicalProfile('canonical-rider', { phone: profilePhone }, false),
        registerCanonicalUser({ ...input, uid: 'profile-race-user', email: 'profile-race@example.test', emailNormalized: 'profile-race@example.test', phone: profilePhone, phoneNormalized: profilePhone }),
      ]);
      assert.equal(Number(!profileResult.conflict) + Number(Boolean(competingRegistration)), 1);
      assert.equal((await client.query('select count(*)::int as count from users where phone=$1', [profilePhone])).rows[0].count, 1);
      await assert.rejects(registerCanonicalUser({ ...input, uid: 'rolled-back-user', email: 'rollback@example.test', emailNormalized: 'rollback@example.test', passwordHash: 'invalid' }));
      assert.equal((await client.query("select count(*)::int as count from users where uid='rolled-back-user'")).rows[0].count, 0);
    });
    adminAuth.verifyIdToken = originalVerify;
  } finally {
    for (const [name, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (globalThis._postgresPool) await globalThis._postgresPool.end();
    if (client) await client.end().catch(() => {});
    if (created) await admin.query(`DROP DATABASE "${database}"`);
    await admin.end().catch(() => {});
  }
});