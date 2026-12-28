import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { syncOfflineAndroidAssets } from '../scripts/sync-offline-android-assets.mjs';

test('offline asset staging replaces stale bundles and copies only a local synthetic config', async () => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'tarawa-offline-assets-'));
  try {
    const sourceDir = path.join(temporaryRoot, 'dist');
    const targetDir = path.join(temporaryRoot, 'android-offline', 'assets', 'public');
    const capacitorConfigPath = path.join(temporaryRoot, 'android-offline', 'capacitor.config.json');
    const capacitorConfigTarget = path.join(temporaryRoot, 'android-offline', 'assets', 'capacitor.config.json');
    await mkdir(path.join(sourceDir, 'assets'), { recursive: true });
    await mkdir(targetDir, { recursive: true });
    await writeFile(
      path.join(sourceDir, 'index.html'),
      '<script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/app.css">'
    );
    await writeFile(path.join(sourceDir, 'assets', 'app.js'), 'DEVELOPMENT TEST — synthetic bundle');
    await writeFile(path.join(sourceDir, 'assets', 'app.css'), ':root { color-scheme: light; }');
    await writeFile(path.join(targetDir, 'stale.js'), 'old bundle');
    await writeFile(
      capacitorConfigPath,
      JSON.stringify({
        appId: 'com.tarawaride.app.offline',
        server: { androidScheme: 'https', cleartext: false },
      })
    );
    await writeFile(capacitorConfigTarget, '{"appId":"old.identity"}');

    const result = await syncOfflineAndroidAssets({
      sourceDir,
      targetDir,
      capacitorConfigPath,
      capacitorConfigTarget,
    });

    assert.equal(result.appId, 'com.tarawaride.app.offline');
    assert.equal(result.assetCount, 3);
    assert.equal(await readFile(path.join(targetDir, 'assets', 'app.js'), 'utf8'), 'DEVELOPMENT TEST — synthetic bundle');
    await assert.rejects(readFile(path.join(targetDir, 'stale.js'), 'utf8'), { code: 'ENOENT' });
    assert.equal(JSON.parse(await readFile(capacitorConfigTarget, 'utf8')).appId, 'com.tarawaride.app.offline');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('offline asset staging fails closed on remote HTML assets without replacing existing assets', async () => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'tarawa-offline-assets-'));
  try {
    const sourceDir = path.join(temporaryRoot, 'dist');
    const targetDir = path.join(temporaryRoot, 'android-offline', 'assets', 'public');
    const capacitorConfigPath = path.join(temporaryRoot, 'capacitor.config.json');
    await mkdir(sourceDir, { recursive: true });
    await mkdir(path.join(sourceDir, 'assets'), { recursive: true });
    await mkdir(targetDir, { recursive: true });
    await writeFile(
      path.join(sourceDir, 'index.html'),
      '<script src="https://example.invalid/app.js"></script><link rel="stylesheet" href="/assets/app.css">'
    );
    await writeFile(path.join(sourceDir, 'assets', 'app.css'), ':root { color-scheme: light; }');
    await writeFile(path.join(targetDir, 'preserved.txt'), 'existing asset');
    await writeFile(capacitorConfigPath, JSON.stringify({ appId: 'com.tarawaride.app.offline' }));

    await assert.rejects(
      syncOfflineAndroidAssets({ sourceDir, targetDir, capacitorConfigPath }),
      /references a remote asset/
    );
    assert.equal(await readFile(path.join(targetDir, 'preserved.txt'), 'utf8'), 'existing asset');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('offline asset staging rejects live Firebase configuration before replacing existing assets', async () => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'tarawa-offline-assets-'));
  try {
    const sourceDir = path.join(temporaryRoot, 'dist');
    const targetDir = path.join(temporaryRoot, 'android-offline', 'assets', 'public');
    const capacitorConfigPath = path.join(temporaryRoot, 'capacitor.config.json');
    const liveConfig = JSON.parse(
      await readFile(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')
    );
    const liveValue = Object.values(liveConfig).find((value) => typeof value === 'string' && value.length > 0);
    assert.ok(liveValue);

    await mkdir(path.join(sourceDir, 'assets'), { recursive: true });
    await mkdir(targetDir, { recursive: true });
    await writeFile(
      path.join(sourceDir, 'index.html'),
      '<script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/app.css">'
    );
    await writeFile(path.join(sourceDir, 'assets', 'app.js'), `DEVELOPMENT TEST ${liveValue}`);
    await writeFile(path.join(sourceDir, 'assets', 'app.css'), ':root { color-scheme: light; }');
    await writeFile(path.join(targetDir, 'preserved.txt'), 'existing asset');
    await writeFile(capacitorConfigPath, JSON.stringify({ appId: 'com.tarawaride.app.offline' }));

    await assert.rejects(
      syncOfflineAndroidAssets({ sourceDir, targetDir, capacitorConfigPath }),
      /Live Firebase configuration appears in offline web assets/
    );
    assert.equal(await readFile(path.join(targetDir, 'preserved.txt'), 'utf8'), 'existing asset');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
