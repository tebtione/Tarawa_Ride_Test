import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createInterface } from 'node:readline';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { acquireStagingLocks, getStagingLockPath } from '../scripts/offlineAssetStagingLock.mjs';
import { syncOfflineAndroidAssets } from '../scripts/sync-offline-android-assets.mjs';

async function createFixture(t, { existingAssets = false } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-offline-assets-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const sourceDir = path.join(root, 'dist');
  const targetParent = path.join(root, 'android-offline', 'assets');
  const targetDir = path.join(targetParent, 'public');
  const capacitorConfigPath = path.join(root, 'android-offline', 'capacitor.config.json');
  const capacitorConfigTarget = path.join(targetParent, 'capacitor.config.json');
  await fs.mkdir(path.join(sourceDir, 'assets'), { recursive: true });
  await fs.mkdir(targetParent, { recursive: true });
  await fs.writeFile(
    path.join(sourceDir, 'index.html'),
    '<script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/app.css">'
  );
  await fs.writeFile(path.join(sourceDir, 'assets', 'app.js'), 'DEVELOPMENT TEST — synthetic bundle');
  await fs.writeFile(path.join(sourceDir, 'assets', 'app.css'), ':root { color-scheme: light; }');
  await fs.writeFile(
    capacitorConfigPath,
    JSON.stringify({
      appId: 'com.tarawaride.app.offline',
      server: { androidScheme: 'https', cleartext: false },
    })
  );
  if (existingAssets) {
    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(path.join(targetDir, 'stale.js'), 'old bundle');
    await fs.writeFile(capacitorConfigTarget, '{"appId":"old.identity"}');
  }

  return {
    root,
    sourceDir,
    targetParent,
    targetDir,
    capacitorConfigPath,
    capacitorConfigTarget,
  };
}

async function assertNoStagingArtifacts(fixture) {
  const entries = await fs.readdir(fixture.targetParent);
  assert.deepEqual(
    entries.filter((entry) =>
      entry.startsWith('.tarawa-offline-stage-lock-') ||
      entry.startsWith('.offline-public-') ||
      entry.includes('.offline-stage-') ||
      entry.includes('.offline-rollback-')
    ),
    []
  );
}

async function assertPreservedExistingAssets(fixture) {
  assert.equal(await fs.readFile(path.join(fixture.targetDir, 'stale.js'), 'utf8'), 'old bundle');
  assert.equal(await fs.readFile(fixture.capacitorConfigTarget, 'utf8'), '{"appId":"old.identity"}');
}

test('offline asset staging replaces stale bundles and can be repeated sequentially', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });

  const first = await syncOfflineAndroidAssets(fixture);
  const second = await syncOfflineAndroidAssets(fixture);

  assert.equal(first.appId, 'com.tarawaride.app.offline');
  assert.equal(first.assetCount, 3);
  assert.notEqual(first.runId, second.runId);
  assert.equal(await fs.readFile(path.join(fixture.targetDir, 'assets', 'app.js'), 'utf8'), 'DEVELOPMENT TEST — synthetic bundle');
  await assert.rejects(fs.readFile(path.join(fixture.targetDir, 'stale.js'), 'utf8'), { code: 'ENOENT' });
  assert.equal(JSON.parse(await fs.readFile(fixture.capacitorConfigTarget, 'utf8')).appId, 'com.tarawaride.app.offline');
  await assertNoStagingArtifacts(fixture);
});

test('same-destination concurrent staging rejects contenders before shared asset modification', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  let releaseCopy;
  let signalCopyStarted;
  const copyGate = new Promise((resolve) => { releaseCopy = resolve; });
  const copyStarted = new Promise((resolve) => { signalCopyStarted = resolve; });
  const originalCopy = fs.cp.bind(fs);
  let copyCalls = 0;
  t.mock.method(fs, 'cp', async (...args) => {
    copyCalls += 1;
    signalCopyStarted();
    await copyGate;
    return originalCopy(...args);
  });

  let ownerRun;
  try {
    ownerRun = syncOfflineAndroidAssets(fixture);
    await copyStarted;
    const stageDirs = (await fs.readdir(fixture.targetParent)).filter((entry) => entry.startsWith('.offline-public-'));
    assert.equal(stageDirs.length, 1);
    await assertPreservedExistingAssets(fixture);

    const contenders = await Promise.allSettled([
      syncOfflineAndroidAssets(fixture),
      syncOfflineAndroidAssets(fixture),
      syncOfflineAndroidAssets(fixture),
    ]);
    assert.equal(contenders.filter((result) => result.status === 'rejected').length, 3);
    for (const result of contenders) {
      assert.equal(result.reason.code, 'ERR_OFFLINE_STAGING_LOCKED');
    }
    assert.equal(copyCalls, 1);
    assert.equal(
      (await fs.readdir(fixture.targetParent)).filter((entry) => entry.startsWith('.offline-public-')).length,
      1
    );
    await assertPreservedExistingAssets(fixture);
  } finally {
    releaseCopy();
    await ownerRun?.catch(() => {});
  }

  assert.equal((await ownerRun).assetCount, 3);
  await assertNoStagingArtifacts(fixture);
});

test('different staging destinations can proceed independently', async (t) => {
  const fixture = await createFixture(t);
  const targetA = path.join(fixture.targetParent, 'public-a');
  const targetB = path.join(fixture.targetParent, 'public-b');
  const configA = path.join(fixture.targetParent, 'capacitor-a.json');
  const configB = path.join(fixture.targetParent, 'capacitor-b.json');
  const [resultA, resultB] = await Promise.all([
    syncOfflineAndroidAssets({
      sourceDir: fixture.sourceDir,
      targetDir: targetA,
      capacitorConfigPath: fixture.capacitorConfigPath,
      capacitorConfigTarget: configA,
    }),
    syncOfflineAndroidAssets({
      sourceDir: fixture.sourceDir,
      targetDir: targetB,
      capacitorConfigPath: fixture.capacitorConfigPath,
      capacitorConfigTarget: configB,
    }),
  ]);

  assert.equal(resultA.assetCount, 3);
  assert.equal(resultB.assetCount, 3);
  assert.equal(await fs.readFile(path.join(targetA, 'assets', 'app.js'), 'utf8'), 'DEVELOPMENT TEST — synthetic bundle');
  assert.equal(await fs.readFile(path.join(targetB, 'assets', 'app.js'), 'utf8'), 'DEVELOPMENT TEST — synthetic bundle');
  assert.equal(JSON.parse(await fs.readFile(configA, 'utf8')).appId, 'com.tarawaride.app.offline');
  assert.equal(JSON.parse(await fs.readFile(configB, 'utf8')).appId, 'com.tarawaride.app.offline');
});

test('destination lock acquisition is atomic across simultaneous callers', async (t) => {
  const fixture = await createFixture(t);
  const attempts = await Promise.allSettled([
    acquireStagingLocks([fixture.targetDir]),
    acquireStagingLocks([fixture.targetDir]),
  ]);
  const owners = attempts.filter((result) => result.status === 'fulfilled');
  const rejected = attempts.filter((result) => result.status === 'rejected');
  assert.equal(owners.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 'ERR_OFFLINE_STAGING_LOCKED');
  await owners[0].value.verifyOwnership();

  const ownerFile = path.join(owners[0].value.lockPaths[0], 'owner.json');
  const owner = JSON.parse(await fs.readFile(ownerFile, 'utf8'));
  assert.equal(owner.destination, fixture.targetDir);
  assert.equal(owner.runId, owners[0].value.runId);
  assert.ok(owner.token);
  await owners[0].value.release();
  await assert.rejects(fs.lstat(owners[0].value.lockPaths[0]), { code: 'ENOENT' });
});

test('lock ownership mismatch refuses release without deleting another owner lock', async (t) => {
  const fixture = await createFixture(t);
  const lease = await acquireStagingLocks([fixture.targetDir]);
  const ownerPath = path.join(lease.lockPaths[0], 'owner.json');
  const original = await fs.readFile(ownerPath, 'utf8');
  const replacement = { ...JSON.parse(original), token: 'different-owner-token' };
  await fs.writeFile(ownerPath, `${JSON.stringify(replacement)}\n`);

  await assert.rejects(lease.verifyOwnership(), { code: 'ERR_OFFLINE_STAGING_LOCK_OWNERSHIP' });
  await assert.rejects(lease.release(), { name: 'AggregateError' });
  assert.deepEqual(JSON.parse(await fs.readFile(ownerPath, 'utf8')), replacement);

  await fs.writeFile(ownerPath, original);
  await lease.release();
  await assert.rejects(fs.lstat(lease.lockPaths[0]), { code: 'ENOENT' });
});

test('a replaced lock directory cannot be verified or released by the former owner', async (t) => {
  const fixture = await createFixture(t);
  const lease = await acquireStagingLocks([fixture.targetDir]);
  const lockPath = lease.lockPaths[0];
  const originalOwner = await fs.readFile(path.join(lockPath, 'owner.json'));
  const displacedPath = `${lockPath}.displaced`;

  await fs.rename(lockPath, displacedPath);
  await fs.mkdir(lockPath);
  await fs.writeFile(path.join(lockPath, 'owner.json'), originalOwner, { flag: 'wx' });

  await assert.rejects(lease.verifyOwnership(), { code: 'ERR_OFFLINE_STAGING_LOCK_REPLACED' });
  await assert.rejects(lease.release(), { name: 'AggregateError' });
  assert.deepEqual(await fs.readFile(path.join(lockPath, 'owner.json')), originalOwner);
  assert.deepEqual(await fs.readFile(path.join(displacedPath, 'owner.json')), originalOwner);
});

test('abandoned lock metadata fails closed even when its PID appears reusable', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const lockPath = await getStagingLockPath(fixture.targetDir);
  await fs.mkdir(lockPath);
  const staleOwner = {
    version: 1,
    runId: 'old-run',
    token: 'old-token',
    destination: fixture.targetDir,
    destinationKey: fixture.targetDir,
    processId: process.pid,
    host: os.hostname(),
    executable: process.execPath,
    startedAt: '2000-01-01T00:00:00.000Z',
  };
  const ownerPath = path.join(lockPath, 'owner.json');
  await fs.writeFile(ownerPath, `${JSON.stringify(staleOwner)}\n`, { flag: 'wx' });
  const before = await fs.readFile(ownerPath);

  await assert.rejects(syncOfflineAndroidAssets(fixture), { code: 'ERR_OFFLINE_STAGING_LOCKED' });
  assert.deepEqual(await fs.readFile(ownerPath), before);
  await assertPreservedExistingAssets(fixture);
});

test('interrupted lock owner leaves a recoverable lock and staging does not remove it', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const helperUrl = new URL('../scripts/offlineAssetStagingLock.mjs', import.meta.url).href;
  const childCode = [
    `import { acquireStagingLocks } from ${JSON.stringify(helperUrl)};`,
    `const lease = await acquireStagingLocks([${JSON.stringify(fixture.targetDir)}]);`,
    `console.log(JSON.stringify({ runId: lease.runId, lockPath: lease.lockPaths[0] }));`,
    'await new Promise((resolve) => process.stdin.once("data", resolve));',
  ].join('\n');
  const child = spawn(process.execPath, ['--input-type=module', '-e', childCode], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const readline = createInterface({ input: child.stdout });
  let readySettled = false;
  const ready = new Promise((resolve, reject) => {
    readline.once('line', (line) => {
      readySettled = true;
      resolve(JSON.parse(line));
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (!readySettled) {
        reject(new Error(`Lock owner child exited before acquiring its lock (exit ${code}).`));
      }
    });
  });
  t.after(async () => {
    readline.close();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
    }
  });

  const acquired = await ready;
  assert.equal(path.dirname(acquired.lockPath), fixture.targetParent);
  const ownerPath = path.join(acquired.lockPath, 'owner.json');
  assert.equal(JSON.parse(await fs.readFile(ownerPath, 'utf8')).processId, child.pid);
  child.kill();
  await new Promise((resolve) => child.once('exit', resolve));

  await assert.rejects(syncOfflineAndroidAssets(fixture), { code: 'ERR_OFFLINE_STAGING_LOCKED' });
  assert.equal(JSON.parse(await fs.readFile(ownerPath, 'utf8')).runId, acquired.runId);
  await assertPreservedExistingAssets(fixture);
});

test('ambiguous lock owner metadata is preserved and blocks staging', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const lockPath = await getStagingLockPath(fixture.targetDir);
  await fs.mkdir(lockPath);
  const ownerPath = path.join(lockPath, 'owner.json');
  await fs.writeFile(ownerPath, '{invalid json', { flag: 'wx' });
  const before = await fs.readFile(ownerPath);

  await assert.rejects(syncOfflineAndroidAssets(fixture), { code: 'ERR_OFFLINE_STAGING_LOCKED' });
  assert.deepEqual(await fs.readFile(ownerPath), before);
  await assertPreservedExistingAssets(fixture);
});

test('copy failure leaves existing assets intact and reports failure', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  t.mock.method(fs, 'cp', async () => {
    throw Object.assign(new Error('synthetic copy failure'), { code: 'EINJECTED_COPY' });
  });

  await assert.rejects(syncOfflineAndroidAssets(fixture), { code: 'EINJECTED_COPY' });
  await assertPreservedExistingAssets(fixture);
  await assertNoStagingArtifacts(fixture);
});

test('rename failure restores the previous asset tree and config without retrying', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const originalRename = fs.rename.bind(fs);
  let injected = false;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (
      !injected &&
      to === fixture.targetDir &&
      path.basename(from).startsWith('.offline-public-') &&
      !path.basename(from).startsWith('.offline-public-rollback-')
    ) {
      injected = true;
      throw Object.assign(new Error('synthetic rename failure'), { code: 'EINJECTED_RENAME' });
    }
    return originalRename(from, to);
  });

  await assert.rejects(syncOfflineAndroidAssets(fixture), { code: 'EINJECTED_RENAME' });
  assert.equal(injected, true);
  await assertPreservedExistingAssets(fixture);
  await assertNoStagingArtifacts(fixture);
});

test('staged manifest mismatch is rejected without replacing the valid destination', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const originalCopy = fs.cp.bind(fs);
  t.mock.method(fs, 'cp', async (source, destination, options) => {
    await originalCopy(source, destination, options);
    await fs.writeFile(path.join(destination, 'extra.js'), 'unexpected synthetic file');
  });

  await assert.rejects(syncOfflineAndroidAssets(fixture), /incomplete or differ from the source manifest/);
  await assertPreservedExistingAssets(fixture);
  await assertNoStagingArtifacts(fixture);
});

test('missing staged files are rejected without replacing the valid destination', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const originalCopy = fs.cp.bind(fs);
  t.mock.method(fs, 'cp', async (source, destination, options) => {
    await originalCopy(source, destination, options);
    await fs.unlink(path.join(destination, 'assets', 'app.js'));
  });

  await assert.rejects(syncOfflineAndroidAssets(fixture), /incomplete or differ from the source manifest/);
  await assertPreservedExistingAssets(fixture);
  await assertNoStagingArtifacts(fixture);
});

test('unsafe traversal and reparse-point inputs fail before touching existing assets', async (t) => {
  const traversalFixture = await createFixture(t, { existingAssets: true });
  await fs.writeFile(
    path.join(traversalFixture.sourceDir, 'index.html'),
    '<script src="../outside.js"></script><link rel="stylesheet" href="/assets/app.css">'
  );
  await assert.rejects(syncOfflineAndroidAssets(traversalFixture), /unsafe local asset path/);
  await assertPreservedExistingAssets(traversalFixture);

  for (const reference of ['%2e%2e/outside.js', '\\\\server\\share\\app.js', 'assets:stream/app.js']) {
    const unsafeFixture = await createFixture(t, { existingAssets: true });
    await fs.writeFile(
      path.join(unsafeFixture.sourceDir, 'index.html'),
      `<script src="${reference}"></script><link rel="stylesheet" href="/assets/app.css">`
    );
    await assert.rejects(
      syncOfflineAndroidAssets(unsafeFixture),
      /unsafe local asset path|references a remote asset/
    );
    await assertPreservedExistingAssets(unsafeFixture);
  }

  const reparseFixture = await createFixture(t, { existingAssets: true });
  const outside = path.join(reparseFixture.root, 'outside');
  await fs.mkdir(outside);
  await fs.symlink(
    outside,
    path.join(reparseFixture.sourceDir, 'linked-directory'),
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  await assert.rejects(syncOfflineAndroidAssets(reparseFixture), /contains a symlink, junction, or reparse point/);
  await assertPreservedExistingAssets(reparseFixture);
});

test('a symlink or junction destination is rejected without touching its target', async (t) => {
  const fixture = await createFixture(t);
  const externalTarget = path.join(fixture.root, 'external-public');
  await fs.mkdir(externalTarget);
  await fs.writeFile(path.join(externalTarget, 'preserved.txt'), 'outside destination');
  await fs.symlink(
    externalTarget,
    fixture.targetDir,
    process.platform === 'win32' ? 'junction' : 'dir'
  );

  await assert.rejects(syncOfflineAndroidAssets(fixture), /must not be a symlink, junction, or reparse point/);
  assert.equal(await fs.readFile(path.join(externalTarget, 'preserved.txt'), 'utf8'), 'outside destination');
});

test('cleanup failure is reported and never returns a success-shaped result', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const originalCopy = fs.cp.bind(fs);
  const originalRemove = fs.rm.bind(fs);
  t.mock.method(fs, 'cp', async (...args) => {
    await originalCopy(...args);
    throw Object.assign(new Error('synthetic copy failure'), { code: 'EINJECTED_COPY' });
  });
  t.mock.method(fs, 'rm', async (target, options) => {
    if (path.basename(String(target)).startsWith('.offline-public-')) {
      throw Object.assign(new Error('synthetic cleanup failure'), { code: 'EINJECTED_CLEANUP' });
    }
    return originalRemove(target, options);
  });

  await assert.rejects(syncOfflineAndroidAssets(fixture), (error) => {
    assert.equal(error.name, 'AggregateError');
    assert.ok(error.errors.some((entry) => entry.code === 'EINJECTED_COPY'));
    assert.ok(error.errors.some((entry) => entry.code === 'EINJECTED_CLEANUP'));
    return true;
  });
  await assertPreservedExistingAssets(fixture);
  const locks = await Promise.all([
    getStagingLockPath(fixture.targetDir),
    getStagingLockPath(fixture.capacitorConfigTarget),
  ]);
  for (const lock of locks) {
    await assert.rejects(fs.lstat(lock), { code: 'ENOENT' });
  }
});

test('offline asset staging fails closed on remote HTML assets without replacing existing assets', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  await fs.writeFile(
    path.join(fixture.sourceDir, 'index.html'),
    '<script src="https://example.invalid/app.js"></script><link rel="stylesheet" href="/assets/app.css">'
  );

  await assert.rejects(
    syncOfflineAndroidAssets(fixture),
    /references a remote asset/
  );
  await assertPreservedExistingAssets(fixture);
});

test('offline asset staging rejects live Firebase configuration before replacing existing assets', async (t) => {
  const fixture = await createFixture(t, { existingAssets: true });
  const liveConfig = JSON.parse(
    await fs.readFile(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')
  );
  const liveValue = Object.values(liveConfig).find((value) => typeof value === 'string' && value.length > 0);
  assert.ok(liveValue);
  await fs.writeFile(path.join(fixture.sourceDir, 'assets', 'app.js'), `DEVELOPMENT TEST ${liveValue}`);

  await assert.rejects(
    syncOfflineAndroidAssets(fixture),
    /Live Firebase configuration appears in offline web assets/
  );
  await assertPreservedExistingAssets(fixture);
});
