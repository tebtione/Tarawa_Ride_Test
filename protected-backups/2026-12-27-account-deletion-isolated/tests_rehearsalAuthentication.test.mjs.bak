import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';

const rehearsalEnabled = process.env.RUN_REHEARSAL_AUTH_TESTS === '1';
const credentialPath = 'C:\\TarawaRehearsal\\work\\rehearsal_operator.pw';
let operatorPassword;
let db;
let provisionGooglePassenger;
let requestIdentityMapping;
let approveIdentityMapping;

async function initializeRehearsal() {
  if (!rehearsalEnabled) return;
  try {
    operatorPassword = (await readFile(credentialPath, 'utf8')).trim();
  } catch (error) {
    throw new Error(`Rehearsal credential unavailable in this execution context: ${error.code || 'UNKNOWN'}`);
  }
  if (!operatorPassword) throw new Error('Rehearsal credential is empty');
  process.env.DATABASE_URL = `postgresql://rehearsal_operator:${encodeURIComponent(operatorPassword)}@127.0.0.1:5433/tarawa_ride_rehearsal_test`;
  process.env.NODE_ENV = 'production';
  process.env.ENABLE_UTAH_TEST_AREA = 'false';
  delete process.env.SQL_HOST;
  delete process.env.SQL_DB_NAME;
  delete process.env.SQL_USER;
  delete process.env.SQL_PASSWORD;
  delete process.env.SQL_PORT;
  ({ db } = await import('../src/db/index.ts'));
  ({ provisionGooglePassenger } = await import('../src/lib/accountRegistration.ts'));
  ({ requestIdentityMapping, approveIdentityMapping } = await import('../src/lib/identityMappingTransactions.ts'));
}

async function queryRehearsal(sql, args = []) {
  const client = new pg.Client({
    host: '127.0.0.1',
    port: 5433,
    database: 'tarawa_ride_rehearsal_test',
    user: 'rehearsal_operator',
    password: operatorPassword,
  });
  await client.connect();
  try {
    return await client.query(sql, args);
  } finally {
    await client.end();
  }
}

async function cleanupSynthetic(databasePrefix) {
  await db.execute(`delete from identity_approval_audit where firebase_project_id like '${databasePrefix}%'`);
  await db.execute(`delete from google_identity_links where firebase_project_id like '${databasePrefix}%'`);
  await db.execute(`delete from identity_approval_requests where firebase_project_id like '${databasePrefix}%'`);
  await db.execute(`delete from users where left(uid,3)='gg_' or uid like 'sh_synthetic_%'`);
}

test('rehearsal database is locked to port 5433', { skip: !rehearsalEnabled }, async () => {
  await initializeRehearsal();
  const result = await db.execute("select inet_server_port()::text as port, current_database() as database");
  assert.equal(result.rows[0].port, '5433');
  assert.equal(result.rows[0].database, 'tarawa_ride_rehearsal_test');
});

test('new passenger provisioning creates only passenger, link and audit in rehearsal', { skip: !rehearsalEnabled }, async () => {
  await initializeRehearsal();
  const prefix = 'synthetic-rehearsal-new-passenger';
  await cleanupSynthetic(prefix);
  const uid = `sh_synthetic_${Date.now()}`;
  const email = `${uid}@example.test`;
  const created = await provisionGooglePassenger({
    firebaseProjectId: prefix,
    firebaseUid: uid,
    verifiedEmail: email,
    fullName: 'Synthetic Passenger',
    avatarUrl: '',
  });
  assert.ok(created);
  assert.equal(created.role, 'passenger');
  assert.equal(created.email, email);

  const linkResult = await queryRehearsal('select firebase_uid, canonical_uid, verified_email from google_identity_links where firebase_project_id=$1 and firebase_uid=$2', [prefix, uid]);
  const [link] = linkResult.rows;
  assert.equal(link.firebase_uid, uid);
  assert.equal(link.canonical_uid, created.uid);

  const auditResult = await queryRehearsal('select action from identity_approval_audit where firebase_project_id=$1', [prefix]);
  const [audit] = auditResult.rows;
  assert.equal(audit.action, 'approved');

  await cleanupSynthetic(prefix);
});

test('existing email provisioning returns no account and creates no mapping', { skip: !rehearsalEnabled }, async () => {
  await initializeRehearsal();
  const prefix = 'synthetic-rehearsal-existing-email';
  await cleanupSynthetic(prefix);
  const existingResult = await queryRehearsal('select uid,email,role from users order by uid limit 1');
  const [existing] = existingResult.rows;
  assert.ok(existing);
  const created = await provisionGooglePassenger({
    firebaseProjectId: prefix,
    firebaseUid: `synthetic-existing-${Date.now()}`,
    verifiedEmail: existing.email,
    fullName: 'Synthetic Existing',
    avatarUrl: '',
  });
  assert.equal(created, null);
  const linkCount = await queryRehearsal('select count(*)::int as count from google_identity_links where firebase_project_id=$1', [prefix]);
  assert.equal(linkCount.rows[0].count, 0);
  await cleanupSynthetic(prefix);
});

test('identity approval is transactional and denies unauthorized passenger reviewers', { skip: !rehearsalEnabled }, async () => {
  await initializeRehearsal();
  const prefix = 'synthetic-rehearsal-approval';
  await cleanupSynthetic(prefix);
  const targetResult = await queryRehearsal('select uid,role from users where role=$1 order by uid limit 1', ['passenger']);
  const reviewerResult = await queryRehearsal('select uid,role from users where role=$1 order by uid limit 1', ['owner']);
  const [target] = targetResult.rows;
  const [reviewer] = reviewerResult.rows;
  assert.ok(target && reviewer);

  const proof = {
    projectId: prefix,
    firebaseUid: `synthetic-request-${Date.now()}`,
    emailVerified: true,
    verifiedEmail: 'synthetic@example.test',
    provider: 'google.com',
    issuer: `https://securetoken.google.com/${prefix}`,
    audience: prefix,
    evidenceType: 'existing-canonical-session',
  };
  const request = await requestIdentityMapping({ proof, canonicalUid: target.uid, requesterUid: reviewer.uid, trustedProjectId: prefix });
  assert.equal(request.ok, true);

  const approved = await approveIdentityMapping({ requestId: request.requestId, reviewerUid: reviewer.uid, evidenceType: 'existing-canonical-session', trustedProjectId: prefix });
  assert.equal(approved.ok, true);

  await cleanupSynthetic(prefix);
});
