import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { accountDeletionAccessAllowed, accountDeletionDeliveryAllowed, canonicalUidFingerprint } from '../src/lib/accountDeletionAccess.ts';

test('two instances consult shared deletion state and deny pending, failed, or completed accounts', async () => {
  const records = new Map();
  const lookup = async (uid) => records.get(uid) || [];
  const first = () => accountDeletionAccessAllowed('synthetic-account', lookup);
  const second = () => accountDeletionAccessAllowed('synthetic-account', lookup);
  assert.equal(await first(), true);
  assert.equal(await second(), true);
  for (const status of ['pending', 'failed', 'completed', 'unknown']) {
    records.set('synthetic-account', [{ status }]);
    assert.equal(await first(), false);
    assert.equal(await second(), false);
  }
  records.set('synthetic-account', [{ status: 'cancelled' }]);
  assert.equal(await first(), false);
});

test('missing identities, malformed records, and unavailable persistence fail closed', async () => {
  assert.equal(await accountDeletionAccessAllowed('', async () => []), false);
  assert.equal(await accountDeletionAccessAllowed('synthetic-account', async () => null), false);
  assert.equal(await accountDeletionAccessAllowed('synthetic-account', async () => [null]), false);
  assert.equal(await accountDeletionAccessAllowed('synthetic-account', async () => { throw new Error('private data'); }), false);
});

test('canonical account fingerprints are deterministic and do not contain the source UID', () => {
  const fingerprint = canonicalUidFingerprint('synthetic-account');
  assert.match(fingerprint, /^[A-Fa-f0-9]{64}$/);
  assert.equal(canonicalUidFingerprint('synthetic-account'), fingerprint);
  assert.notEqual(fingerprint, 'synthetic-account');
});

test('existing custom and Firebase sessions are rejected across instances when deletion is pending', async () => {
  const source = await readFile(new URL('../src/middleware/auth.ts', import.meta.url), 'utf8');
  const start = source.indexOf('export async function verifyAuthToken(');
  const end = source.indexOf('\n}\n\n/**\n * Verifies same-origin', start);
  assert.ok(start >= 0 && end > start);
  const handlerText = source.slice(start + 'export '.length, end + 2);
  const { code } = await transform(`globalThis.verify = ${handlerText};`, { loader: 'ts', target: 'es2022' });
  const shared = { records: [] };
  const user = { uid: 'synthetic-account', email: 'fixture@example.test', fullName: 'Fixture', sessionVersion: 1 };
  function instance() {
    const tables = { users: {}, revoked: {} };
    const context = {
      process: { env: {} },
      users: tables.users,
      authSessionRevocations: tables.revoked,
      eq: () => true,
      db: { select: () => ({ from: (table) => ({ where: () => ({ limit: async () => table === tables.users ? [user] : [] }) }) }) },
      withDbRetry: (operation) => operation(),
      verifySessionToken: () => ({ uid: user.uid, sessionId: 'fixture-session', sessionVersion: 1, authMethod: 'email' }),
      verifyTrustedGoogleToken: async () => ({ uid: 'fixture-firebase' }),
      getOrCreateUser: async () => user,
      adminAuth: { app: { options: { projectId: 'fixture-project' } } },
      isCanonicalAccountAccessible: (uid) => accountDeletionAccessAllowed(uid, async () => shared.records),
    };
    vm.runInNewContext(code, context);
    return context.verify;
  }
  const first = instance();
  const second = instance();
  assert.ok(await first('tr.fixture'));
  assert.ok(await second('firebase-fixture'));
  shared.records = [{ status: 'pending' }];
  for (const verify of [first, second]) {
    assert.equal(await verify('tr.fixture'), null);
    assert.equal(await verify('firebase-fixture'), null);
  }
});

test('new custom sessions are not issued when deletion state is unavailable or pending', async () => {
  const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const start = source.indexOf('async function buildCustomAuthPayload(');
  const end = source.indexOf("\n}\n\napp.post('/api/auth/google/register-passenger'", start);
  assert.ok(start >= 0 && end > start);
  const { code } = await transform(`globalThis.build = ${source.slice(start, end + 2)};`, { loader: 'ts', target: 'es2022' });
  for (const lookup of [async () => [{ status: 'pending' }], async () => { throw new Error('unavailable'); }]) {
    let tokensIssued = 0;
    const context = {
      isCanonicalAccountAccessible: (uid) => accountDeletionAccessAllowed(uid, lookup),
      signSessionToken: () => { tokensIssued++; return 'fixture-token'; },
    };
    vm.runInNewContext(code, context);
    await assert.rejects(context.build({ uid: 'synthetic-account' }, 'email'), /Account access is unavailable/);
    assert.equal(tokensIssued, 0);
  }
});

test('cached socket identities on separate instances recheck shared deletion state', async () => {
  const shared = { records: [] };
  const check = (uid) => accountDeletionAccessAllowed(uid, async () => shared.records);
  const first = { isAuthenticated: true, uid: 'synthetic-account' };
  const second = { isAuthenticated: true, uid: 'synthetic-account' };
  assert.equal(await accountDeletionDeliveryAllowed(first, check), true);
  shared.records = [{ status: 'pending' }];
  assert.equal(await accountDeletionDeliveryAllowed(first, check), false);
  assert.equal(await accountDeletionDeliveryAllowed(second, check), false);
  assert.equal(await accountDeletionDeliveryAllowed(first, async () => { throw new Error('unavailable'); }), false);
  assert.equal(await accountDeletionDeliveryAllowed(first, async () => { first.uid = 'other'; return true; }), false);
});

test('actual broadcast handler checks shared deletion state on two simulated instances', async () => {
  const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const start = source.indexOf('function broadcastEvent(');
  const end = source.indexOf('\n}\n\nfunction broadcastToParticipants', start);
  assert.ok(start >= 0 && end > start);
  const { code } = await transform(`globalThis.broadcast = ${source.slice(start, end + 2)};`, { loader: 'ts', target: 'es2022' });
  const shared = { records: [] };
  function instance() {
    const socket = { readyState: 1, messages: [], send(message) { this.messages.push(message); }, close() { this.readyState = 2; } };
    const client = { ws: socket, isAuthenticated: true, uid: 'synthetic-account' };
    const context = { wsClients: new Set([client]), WebSocket: { OPEN: 1 }, accountDeletionDeliveryAllowed,
      getAccountDeletionLockPool: () => ({}),
      acquireAccountDeletionLock: async () => async () => {},
      isCanonicalAccountAccessible: (uid) => accountDeletionAccessAllowed(uid, async () => shared.records) };
    vm.runInNewContext(code, context);
    return { client, socket, broadcast: context.broadcast };
  }
  const first = instance();
  const second = instance();
  for (const server of [first, second]) {
    server.broadcast('fixture', { value: 1 });
    await server.client.deliveryTail;
    assert.equal(server.socket.messages.length, 1);
  }
  shared.records = [{ status: 'pending' }];
  for (const server of [first, second]) {
    server.broadcast('fixture', { value: 2 });
    await server.client.deliveryTail;
    assert.equal(server.socket.messages.length, 1);
    assert.equal(server.socket.readyState, 2);
    assert.equal(server.client.isAuthenticated, false);
  }
});

test('database-backed account guard denies pending jobs and persistence failures', async () => {
  const source = await readFile(new URL('../src/middleware/auth.ts', import.meta.url), 'utf8');
  const start = source.indexOf('export async function isCanonicalAccountAccessible(');
  const end = source.indexOf('\n}\n\nexport async function revokeCanonicalAccountSessions', start);
  assert.ok(start >= 0 && end > start);
  const { code } = await transform(`globalThis.check = ${source.slice(start + 'export '.length, end + 2)};`, { loader: 'ts', target: 'es2022' });
  const state = { records: [], unavailable: false };
  const queriedColumns = [];
  const context = {
    accountDeletionAccessAllowed,
    canonicalUidFingerprint,
    accountDeletionJobs: { status: 'status', canonicalUid: 'canonicalUid', canonicalUidFingerprint: 'canonicalUidFingerprint' },
    eq: (column, value) => { queriedColumns.push([column, value]); return true; },
    or: (...conditions) => conditions.some(Boolean),
    withDbRetry: (operation) => operation(),
    db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => { assert.deepEqual(queriedColumns.map(([column]) => column), ['canonicalUid', 'canonicalUidFingerprint']); assert.equal(queriedColumns[1][1], canonicalUidFingerprint('synthetic-account')); if (state.unavailable) throw new Error('private data'); return state.records; } }) }) }) },
  };
  vm.runInNewContext(code, context);
  assert.equal(await context.check('synthetic-account'), true);
  state.records = [{ status: 'pending' }];
  assert.equal(await context.check('synthetic-account'), false);
  state.unavailable = true;
  assert.equal(await context.check('synthetic-account'), false);
});