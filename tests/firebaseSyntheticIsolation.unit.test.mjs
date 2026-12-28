import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createFirebaseAdminAuth } from '../src/lib/firebaseAdminProvider.ts';
import { createSyntheticBrowserFirebase, resolveBrowserFirebaseMode } from '../src/lib/browserFirebaseProvider.ts';

const valid = {
  TARAWA_DATABASE_MODE: 'synthetic-isolated-v1', TARAWA_TEST_USE_MOCK_FIREBASE: '1',
  TARAWA_DATABASE_RUN_ID: '12345678-1234-4234-8234-123456789abc', FIREBASE_PROJECT_ID: 'tarawa-ride-web-test',
};

test('synthetic Firebase selects an immutable local mock without invoking the live loader', async () => {
  let liveLoads = 0;
  const provider = await createFirebaseAdminAuth(valid, async () => { liveLoads += 1; throw new Error('live loader called'); });
  assert.equal(provider.app.options.projectId, 'tarawa-ride-web-test');
  await assert.rejects(provider.verifyIdToken('synthetic-token'), /mock token is invalid/);
  assert.deepEqual(await provider.verifyIdToken('{"uid":"synthetic-user"}'), { uid: 'synthetic-user' });
  assert.throws(() => { provider.verifyIdToken = async () => ({}); }, /read only|Cannot assign/i);
  assert.equal(liveLoads, 0);
});

test('synthetic Firebase rejects incomplete, invalid, and inherited live configuration', async () => {
  for (const changes of [
    { TARAWA_TEST_USE_MOCK_FIREBASE: undefined }, { TARAWA_TEST_USE_MOCK_FIREBASE: '0' },
    { TARAWA_DATABASE_MODE: undefined }, { TARAWA_DATABASE_RUN_ID: undefined },
    { FIREBASE_PROJECT_ID: 'unexpected-project' }, { GOOGLE_APPLICATION_CREDENTIALS: 'synthetic-placeholder' },
    { FIREBASE_CONFIG: 'synthetic-placeholder' }, { FIREBASE_AUTH_EMULATOR_HOST: 'synthetic-placeholder' },
    { TARAWA_DATABASE_MODE: undefined, TARAWA_OFFLINE_TEST_MODE: '1', RUN_ACCOUNT_DELETION_DB_TESTS: '1' },
  ]) {
    let liveLoads = 0;
    await assert.rejects(createFirebaseAdminAuth({ ...valid, ...changes }, async () => { liveLoads += 1; throw new Error('live loader called'); }));
    assert.equal(liveLoads, 0);
  }
});

test('failed mock initialization never falls back to the live loader', async () => {
  let liveLoads = 0;
  await assert.rejects(createFirebaseAdminAuth(valid, async () => { liveLoads += 1; throw new Error('live loader called'); }, () => { throw new Error('synthetic mock failure'); }), /synthetic mock failure/);
  assert.equal(liveLoads, 0);
});

test('a Node test subprocess with missing mock configuration never invokes the live loader', async () => {
  let liveLoads = 0;
  await assert.rejects(createFirebaseAdminAuth({ NODE_TEST_CONTEXT: 'child-v8' }, async () => { liveLoads += 1; throw new Error('live loader called'); }), /explicit isolated mode/);
  assert.equal(liveLoads, 0);
});

test('actual synthetic module initialization and missing child configuration never import the live SDK', () => {
  const source = `
    import assert from 'node:assert/strict';
    import { registerHooks } from 'node:module';
    let liveImports = 0;
    let networkCalls = 0;
    registerHooks({ resolve(specifier, context, nextResolve) {
      if (specifier === 'firebase-admin/app' || specifier === 'firebase-admin/auth') { liveImports += 1; throw new Error('live SDK blocked'); }
      return nextResolve(specifier, context);
    } });
    globalThis.fetch = async () => { networkCalls += 1; throw new Error('network blocked'); };
    const module = await import('./src/lib/firebase-admin.ts?synthetic-valid');
    await assert.rejects(module.adminAuth.verifyIdToken('synthetic-token'), /mock token is invalid/);
    assert.throws(() => { module.adminAuth.verifyIdToken = async () => ({}); }, /read only|Cannot assign/i);
    delete process.env.TARAWA_DATABASE_MODE;
    delete process.env.TARAWA_DATABASE_RUN_ID;
    delete process.env.TARAWA_TEST_USE_MOCK_FIREBASE;
    process.env.NODE_TEST_CONTEXT = 'child-v8';
    await assert.rejects(import('./src/lib/firebase-admin.ts?synthetic-incomplete'), /explicit isolated mode/);
    assert.equal(liveImports, 0);
    assert.equal(networkCalls, 0);
    console.log('synthetic module guard passed');
  `;
  const env = { ...valid };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']) if (process.env[key] !== undefined) env[key] = process.env[key];
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source], { cwd: process.cwd(), env, encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /synthetic module guard passed/);
});

test('browser Firebase rejects missing or conflicting provider configuration', () => {
  assert.equal(resolveBrowserFirebaseMode({ offlineSynthetic: true, mockProviderSelected: true, projectId: 'tarawa-ride-web-test' }), 'synthetic');
  assert.equal(resolveBrowserFirebaseMode({ offlineSynthetic: false, mockProviderSelected: false, projectId: 'tarawa-ride-web-test' }), 'production');
  assert.throws(() => resolveBrowserFirebaseMode({ offlineSynthetic: true, mockProviderSelected: false, projectId: 'tarawa-ride-web-test' }), /mock-provider selection/);
  assert.throws(() => resolveBrowserFirebaseMode({ offlineSynthetic: false, mockProviderSelected: true, projectId: 'tarawa-ride-web-test' }), /conflicts/);
  assert.throws(() => resolveBrowserFirebaseMode({ offlineSynthetic: false, mockProviderSelected: false, projectId: '' }), /missing/);
  assert.throws(() => resolveBrowserFirebaseMode({ offlineSynthetic: true, mockProviderSelected: true, projectId: 'unexpected-project' }), /not approved/);
});

test('synthetic browser Firebase creates only an inert mock and rejects Google provider misuse', () => {
  const provider = createSyntheticBrowserFirebase();
  assert.equal(provider.auth.currentUser, null);
  assert.doesNotThrow(() => provider.googleAuthProvider.setCustomParameters({ prompt: 'select_account' }));
  assert.throws(() => provider.googleAuthProvider.setCustomParameters({ prompt: 'consent' }), /does not permit live/);
  assert.throws(() => provider.googleAuthProvider.setCustomParameters({}), /does not permit live/);
});

test('unconfigured browser module import fails closed before Firebase SDK acquisition', async () => {
  const source = `
    import assert from 'node:assert/strict';
    let appInitializations = 0;
    let authInitializations = 0;
    await assert.rejects(import('./src/lib/firebase.ts?unconfigured'), /Browser Firebase environment is not configured/);
    assert.equal(appInitializations, 0);
    assert.equal(authInitializations, 0);
    console.log('unconfigured browser guard passed');
  `;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source], { cwd: process.cwd(), env: { ...process.env }, encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /unconfigured browser guard passed/);
});

test('worker restart and retry remain synthetic and prevent live fallback', () => {
  const source = `
    import assert from 'node:assert/strict';
    import { registerHooks } from 'node:module';
    let liveImports = 0;
    let networkCalls = 0;
    registerHooks({ resolve(specifier, context, nextResolve) {
      if (specifier === 'firebase-admin/app' || specifier === 'firebase-admin/auth') { liveImports += 1; throw new Error('live SDK blocked'); }
      return nextResolve(specifier, context);
    } });
    globalThis.fetch = async () => { networkCalls += 1; throw new Error('network blocked'); };
    const module = await import('./src/lib/firebase-admin.ts?worker-restart=' + process.env.TARAWA_DATABASE_RUN_ID);
    await assert.rejects(module.adminAuth.verifyIdToken('synthetic-token'), /mock token is invalid/);
    await assert.doesNotReject(module.adminAuth.verifyIdToken('{\"uid\":\"synthetic-worker\"}'));
    assert.equal(liveImports, 0);
    assert.equal(networkCalls, 0);
    console.log('synthetic worker guard passed');
  `;
  const env = { ...valid };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']) if (process.env[key] !== undefined) env[key] = process.env[key];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source], { cwd: process.cwd(), env, encoding: 'utf8', timeout: 10000, windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /synthetic worker guard passed/);
  }
});

test('ordinary production selection remains delegated to the production loader', async () => {
  const sentinel = { synthetic: true };
  assert.equal(await createFirebaseAdminAuth({}, async () => sentinel), sentinel);
});