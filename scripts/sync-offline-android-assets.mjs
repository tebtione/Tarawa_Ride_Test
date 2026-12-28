import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { parse } from 'dotenv';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  acquireStagingLocks,
  canonicalizeStagingDestination,
} from './offlineAssetStagingLock.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidAssetsDir = path.join(repositoryRoot, 'android-offline', 'app', 'src', 'main', 'assets');
const offlineCapacitorConfig = path.join(repositoryRoot, 'android-offline', 'capacitor.config.json');

function pathKey(value) {
  const normalized = path.normalize(value);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function assertDisjointPaths(source, target, configTarget) {
  if (isWithin(source, target) || isWithin(target, source)) {
    throw new Error('Offline asset source and staging destination must be separate, non-overlapping trees.');
  }
  if (isWithin(target, configTarget) || isWithin(configTarget, target)) {
    throw new Error('Offline asset and Capacitor config destinations must not overlap.');
  }
  if (pathKey(source) === pathKey(configTarget)) {
    throw new Error('Offline Capacitor config destination must not replace the source tree.');
  }
}

async function lstatIfPresent(filePath) {
  try {
    return await fs.lstat(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function readRegularFile(filePath, label) {
  const fileStat = await fs.lstat(filePath);
  if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
    throw new Error(`${label} must be a regular, non-reparse file: ${filePath}`);
  }
  return fs.readFile(filePath);
}

async function canonicalExistingDirectory(directory, label) {
  const fileStat = await fs.lstat(directory);
  if (!fileStat.isDirectory() || fileStat.isSymbolicLink()) {
    throw new Error(`${label} must be an ordinary directory: ${directory}`);
  }
  return fs.realpath(directory);
}

async function createAssetManifest(directory) {
  const root = await canonicalExistingDirectory(directory, 'Asset tree');
  const manifest = [];

  async function visit(currentPath, relativeDirectory) {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

    for (const entry of entries) {
      const entryPath = path.join(currentPath, entry.name);
      const relativePath = relativeDirectory
        ? `${relativeDirectory}/${entry.name}`
        : entry.name;
      const entryStat = await fs.lstat(entryPath);
      if (entry.isSymbolicLink() || entryStat.isSymbolicLink()) {
        throw new Error(`Offline asset tree contains a symlink, junction, or reparse point: ${relativePath}`);
      }
      if (entryStat.isDirectory()) {
        await visit(entryPath, relativePath);
      } else if (entryStat.isFile()) {
        const content = await fs.readFile(entryPath);
        manifest.push({
          path: relativePath,
          size: content.byteLength,
          sha256: createHash('sha256').update(content).digest('hex').toUpperCase(),
        });
      } else {
        throw new Error(`Offline asset tree contains an unsupported filesystem entry: ${relativePath}`);
      }
    }
  }

  await visit(root, '');
  return manifest;
}

function manifestsMatch(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function localAssetPath(reference) {
  if (/^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(reference)) {
    throw new Error(`Offline HTML references a remote asset: ${reference}`);
  }

  let pathname;
  try {
    pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  } catch (cause) {
    throw new Error(`Offline HTML contains an invalid encoded asset path: ${reference}`, { cause });
  }
  const normalized = pathname.replace(/^[/\\]+/, '');
  const segments = normalized.split(/[\\/]+/);
  if (
    !normalized ||
    /^[a-z][a-z\d+.-]*:/i.test(normalized) ||
    segments.some((segment) =>
      segment === '..' ||
      segment === '.' ||
      segment === '' ||
      segment.includes(':') ||
      segment.includes('\0')
    )
  ) {
    throw new Error(`Offline HTML contains an unsafe local asset path: ${reference}`);
  }
  return segments.join('/');
}

function toSourcePath(sourceDir, relativePath) {
  return path.join(sourceDir, ...relativePath.split('/'));
}

function contentHash(content) {
  return createHash('sha256').update(content).digest('hex').toUpperCase();
}

async function assertOrdinaryDestination(destination, kind) {
  const existing = await lstatIfPresent(destination);
  if (!existing) {
    return null;
  }
  if (existing.isSymbolicLink()) {
    throw new Error(`Staging ${kind} destination must not be a symlink, junction, or reparse point: ${destination}`);
  }
  if (kind === 'asset tree' && !existing.isDirectory()) {
    throw new Error(`Staging asset destination is not a directory: ${destination}`);
  }
  if (kind === 'config file' && !existing.isFile()) {
    throw new Error(`Staging config destination is not a regular file: ${destination}`);
  }
  return existing;
}

async function assertPathAbsent(filePath, label) {
  if (await lstatIfPresent(filePath)) {
    throw new Error(`${label} already exists; refusing to overwrite or clean it: ${filePath}`);
  }
}

function verifyOwnedTemporaryPath(filePath, parentPath, expectedBaseName) {
  if (
    pathKey(path.dirname(filePath)) !== pathKey(parentPath) ||
    path.basename(filePath) !== expectedBaseName
  ) {
    throw new Error(`Refusing cleanup outside this staging run's exact temporary path: ${filePath}`);
  }
}

async function removeOwnedTemporaryDirectory(directoryPath, parentPath, runId) {
  if (!directoryPath) {
    return;
  }
  const prefix = `.offline-public-${runId}-`;
  if (
    pathKey(path.dirname(directoryPath)) !== pathKey(parentPath) ||
    !path.basename(directoryPath).startsWith(prefix)
  ) {
    throw new Error(`Refusing cleanup of a directory not owned by staging run ${runId}: ${directoryPath}`);
  }
  const directoryStat = await lstatIfPresent(directoryPath);
  if (!directoryStat) {
    return;
  }
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
    throw new Error(`Owned staging path is no longer an ordinary directory; leaving it for inspection: ${directoryPath}`);
  }
  const canonical = await fs.realpath(directoryPath);
  if (pathKey(canonical) !== pathKey(directoryPath)) {
    throw new Error(`Owned staging path resolves elsewhere; leaving it for inspection: ${directoryPath}`);
  }
  await fs.rm(directoryPath, { recursive: true, force: false });
}

async function removeOwnedTemporaryFile(filePath, parentPath, expectedBaseName) {
  if (!filePath) {
    return;
  }
  verifyOwnedTemporaryPath(filePath, parentPath, expectedBaseName);
  const fileStat = await lstatIfPresent(filePath);
  if (!fileStat) {
    return;
  }
  if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
    throw new Error(`Owned config staging path is no longer a regular file; leaving it for inspection: ${filePath}`);
  }
  await fs.unlink(filePath);
}

function throwOperationErrors(errors) {
  if (errors.length === 1) {
    throw errors[0];
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, 'Offline asset staging failed and one or more cleanup/lock-release steps also failed.');
  }
}

async function moveExistingToRollback(targetPath, rollbackPath, kind, locks) {
  const existing = await assertOrdinaryDestination(targetPath, kind);
  if (!existing) {
    return false;
  }
  await assertPathAbsent(rollbackPath, 'Run-specific rollback path');
  await locks.verifyOwnership();
  await fs.rename(targetPath, rollbackPath);
  return true;
}

async function restoreRollback(targetPath, rollbackPath, kind, locks, expectedManifest, expectedHash) {
  const rollback = await assertOrdinaryDestination(rollbackPath, kind);
  if (!rollback) {
    throw new Error(`Expected rollback data is absent; preserving current state at ${rollbackPath}.`);
  }
  if (kind === 'asset tree') {
    const manifest = await createAssetManifest(rollbackPath);
    if (!manifestsMatch(expectedManifest, manifest)) {
      throw new Error(`Rollback asset manifest is not the verified pre-stage manifest: ${rollbackPath}`);
    }
  } else {
    const hash = contentHash(await readRegularFile(rollbackPath, 'Rollback config'));
    if (hash !== expectedHash) {
      throw new Error(`Rollback config hash does not match the pre-stage file: ${rollbackPath}`);
    }
  }
  await assertPathAbsent(targetPath, 'Rollback destination');
  await locks.verifyOwnership();
  await fs.rename(rollbackPath, targetPath);
}

async function removeVerifiedRollback(rollbackPath, kind, locks, expectedManifest, expectedHash) {
  const rollback = await assertOrdinaryDestination(rollbackPath, kind);
  if (!rollback) {
    return;
  }
  if (kind === 'asset tree') {
    const manifest = await createAssetManifest(rollbackPath);
    if (!manifestsMatch(expectedManifest, manifest)) {
      throw new Error(`Refusing to remove rollback assets whose manifest changed: ${rollbackPath}`);
    }
  } else {
    const hash = contentHash(await readRegularFile(rollbackPath, 'Rollback config'));
    if (hash !== expectedHash) {
      throw new Error(`Refusing to remove rollback config whose hash changed: ${rollbackPath}`);
    }
  }
  await locks.verifyOwnership();
  if (kind === 'asset tree') {
    await fs.rm(rollbackPath, { recursive: true, force: false });
  } else {
    await fs.unlink(rollbackPath);
  }
}

async function commitStagedOutputs({
  assetStagePath,
  assetTarget,
  assetRollback,
  configStagePath,
  configTarget,
  configRollback,
  expectedManifest,
  configStageHash,
  locks,
}) {
  const previousManifest = await assertOrdinaryDestination(assetTarget, 'asset tree')
    ? await createAssetManifest(assetTarget)
    : null;
  const previousConfigStat = await assertOrdinaryDestination(configTarget, 'config file');
  const previousConfigHash = previousConfigStat
    ? contentHash(await readRegularFile(configTarget, 'Existing Capacitor config'))
    : null;
  await assertPathAbsent(assetRollback, 'Run-specific asset rollback path');
  await assertPathAbsent(configRollback, 'Run-specific config rollback path');

  let hadAssets = false;
  let hadConfig = false;
  let installedAssets = false;
  let installedConfig = false;

  try {
    hadAssets = await moveExistingToRollback(assetTarget, assetRollback, 'asset tree', locks);
    if (hadAssets && !manifestsMatch(previousManifest, await createAssetManifest(assetRollback))) {
      throw new Error(`Existing staged asset manifest changed while moved; preserving ${assetRollback}.`);
    }
    hadConfig = await moveExistingToRollback(configTarget, configRollback, 'config file', locks);
    if (
      hadConfig &&
      contentHash(await readRegularFile(configRollback, 'Rollback config')) !== previousConfigHash
    ) {
      throw new Error(`Existing Capacitor config changed while moved; preserving ${configRollback}.`);
    }

    await locks.verifyOwnership();
    await fs.rename(assetStagePath, assetTarget);
    installedAssets = true;
    await locks.verifyOwnership();
    await fs.rename(configStagePath, configTarget);
    installedConfig = true;

    const finalManifest = await createAssetManifest(assetTarget);
    if (!manifestsMatch(expectedManifest, finalManifest)) {
      throw new Error('Final staged asset manifest does not match the source manifest.');
    }
    const finalConfigHash = contentHash(await readRegularFile(configTarget, 'Staged Capacitor config'));
    if (finalConfigHash !== configStageHash) {
      throw new Error('Final staged Capacitor config hash does not match its validated source.');
    }
  } catch (primaryError) {
    const rollbackErrors = [];
    let ownershipVerified = true;
    try {
      await locks.verifyOwnership();
    } catch (error) {
      ownershipVerified = false;
      rollbackErrors.push(error);
    }

    if (ownershipVerified && installedConfig) {
      try {
        const installedHash = contentHash(await readRegularFile(configTarget, 'New staged Capacitor config'));
        if (installedHash !== configStageHash) {
          throw new Error('Staged config destination no longer contains this run\'s verified file.');
        }
        await locks.verifyOwnership();
        await fs.unlink(configTarget);
      } catch (error) {
        rollbackErrors.push(error);
      }
    }
    if (ownershipVerified && hadConfig) {
      try {
        await restoreRollback(configTarget, configRollback, 'config file', locks, null, previousConfigHash);
      } catch (error) {
        rollbackErrors.push(error);
      }
    }
    if (ownershipVerified && installedAssets) {
      try {
        const installedManifest = await createAssetManifest(assetTarget);
        if (!manifestsMatch(expectedManifest, installedManifest)) {
          throw new Error('Staged destination no longer matches this run\'s manifest; leaving it untouched.');
        }
        await assertPathAbsent(assetStagePath, 'Run-specific asset stage path');
        await locks.verifyOwnership();
        await fs.rename(assetTarget, assetStagePath);
      } catch (error) {
        rollbackErrors.push(error);
      }
    }
    if (ownershipVerified && hadAssets) {
      try {
        await restoreRollback(assetTarget, assetRollback, 'asset tree', locks, previousManifest, null);
      } catch (error) {
        rollbackErrors.push(error);
      }
    }

    if (rollbackErrors.length > 0) {
      throw new AggregateError(
        [primaryError, ...rollbackErrors],
        `Staging commit failed and rollback was incomplete. Preserve and inspect rollback paths: ${assetRollback}; ${configRollback}`
      );
    }
    throw primaryError;
  }

  const cleanupErrors = [];
  if (hadConfig) {
    try {
      await removeVerifiedRollback(configRollback, 'config file', locks, null, previousConfigHash);
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  if (hadAssets) {
    try {
      await removeVerifiedRollback(assetRollback, 'asset tree', locks, previousManifest, null);
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  throwOperationErrors(cleanupErrors);

  return {
    assetCount: expectedManifest.length,
    previousAssetCount: previousManifest?.length ?? 0,
    hadPreviousConfig: Boolean(previousConfigStat),
  };
}

export async function syncOfflineAndroidAssets({
  sourceDir = path.join(repositoryRoot, 'dist'),
  targetDir = path.join(androidAssetsDir, 'public'),
  capacitorConfigPath = offlineCapacitorConfig,
  capacitorConfigTarget = path.join(androidAssetsDir, 'capacitor.config.json'),
} = {}) {
  const canonicalSource = await canonicalExistingDirectory(path.resolve(sourceDir), 'Offline source');
  const canonicalTarget = await canonicalizeStagingDestination(targetDir);
  const canonicalConfigTarget = await canonicalizeStagingDestination(capacitorConfigTarget);
  assertDisjointPaths(canonicalSource, canonicalTarget, canonicalConfigTarget);

  const capacitorConfigContent = await readRegularFile(capacitorConfigPath, 'Offline Capacitor config');
  const config = JSON.parse(capacitorConfigContent.toString('utf8'));
  if (
    config.appId !== 'com.tarawaride.app.offline' ||
    config.server?.url ||
    config.server?.allowNavigation?.length
  ) {
    throw new Error('Offline Capacitor config must use the synthetic identity and have no remote server or navigation allowlist.');
  }

  const sourceManifest = await createAssetManifest(canonicalSource);
  const sourcePaths = new Set(sourceManifest.map((entry) => entry.path));
  if (!sourcePaths.has('index.html')) {
    throw new Error('Offline web build is missing index.html.');
  }
  const html = (await readRegularFile(path.join(canonicalSource, 'index.html'), 'Offline HTML')).toString('utf8');
  const references = Array.from(html.matchAll(/(?:src|href)=["']([^"']+)["']/g), (match) => match[1]);
  const scriptReferences = references.filter((reference) => /\.m?js(?:[?#]|$)/i.test(reference));
  const styleReferences = references.filter((reference) => /\.css(?:[?#]|$)/i.test(reference));
  if (scriptReferences.length === 0 || styleReferences.length === 0) {
    throw new Error('Offline web build is missing its local JavaScript or CSS entrypoint.');
  }

  const localReferences = references.map((reference) => localAssetPath(reference));
  for (const reference of localReferences) {
    if (!sourcePaths.has(reference)) {
      throw new Error(`Offline web build references a missing local asset: ${reference}`);
    }
  }

  const entryScripts = await Promise.all(
    scriptReferences.map(async (reference) => {
      const localPath = localAssetPath(reference);
      return readRegularFile(toSourcePath(canonicalSource, localPath), 'Offline JavaScript entrypoint')
        .then((content) => content.toString('utf8'));
    })
  );
  if (!entryScripts.some((script) => script.includes('DEVELOPMENT TEST'))) {
    throw new Error('Offline web build is missing its synthetic-test marker.');
  }
  const bundleText = entryScripts.join('\n');
  const firebaseConfig = JSON.parse(
    await readRegularFile(path.join(repositoryRoot, 'firebase-applet-config.json'), 'Firebase config')
      .then((content) => content.toString('utf8'))
  );
  const leakedFirebaseFields = Object.entries(firebaseConfig)
    .filter(([, value]) => typeof value === 'string' && value.length > 0 && bundleText.includes(value))
    .map(([field]) => field);
  if (leakedFirebaseFields.length > 0) {
    throw new Error(`Live Firebase configuration appears in offline web assets: ${leakedFirebaseFields.join(', ')}.`);
  }
  const rootEnv = parse(
    await readRegularFile(path.join(repositoryRoot, '.env'), 'Environment config')
      .then((content) => content.toString('utf8'))
  );
  const configuredValues = [
    rootEnv.VITE_GOOGLE_MAPS_API_KEY,
    rootEnv.CAPACITOR_SERVER_URL,
    process.env.VITE_GOOGLE_MAPS_API_KEY,
    process.env.CAPACITOR_SERVER_URL,
  ].filter(Boolean);
  if (configuredValues.some((value) => bundleText.includes(value))) {
    throw new Error('Live Maps or Capacitor server configuration appears in offline web assets.');
  }

  const runId = randomUUID();
  const locks = await acquireStagingLocks([canonicalTarget, canonicalConfigTarget], { runId });
  const targetParent = path.dirname(canonicalTarget);
  const configParent = path.dirname(canonicalConfigTarget);
  const assetStagePrefix = `.offline-public-${runId}-`;
  const configStageName = `.${path.basename(canonicalConfigTarget)}.offline-stage-${runId}.tmp`;
  let assetStagePath = null;
  let configStagePath = null;
  const operationErrors = [];
  let stagedResult;

  try {
    await locks.verifyOwnership();
    const actualTargetParent = await fs.realpath(targetParent);
    const actualConfigParent = await fs.realpath(configParent);
    if (
      pathKey(path.join(actualTargetParent, path.basename(canonicalTarget))) !== pathKey(canonicalTarget) ||
      pathKey(path.join(actualConfigParent, path.basename(canonicalConfigTarget))) !== pathKey(canonicalConfigTarget)
    ) {
      throw new Error('Staging destination parent changed during canonicalization; refusing to modify assets.');
    }

    assetStagePath = await fs.mkdtemp(path.join(targetParent, assetStagePrefix));
    await fs.cp(canonicalSource, assetStagePath, {
      recursive: true,
      force: true,
      dereference: false,
    });
    const postCopySourceManifest = await createAssetManifest(canonicalSource);
    const stagedManifest = await createAssetManifest(assetStagePath);
    if (
      !manifestsMatch(sourceManifest, postCopySourceManifest) ||
      !manifestsMatch(postCopySourceManifest, stagedManifest)
    ) {
      throw new Error('Copied offline assets are incomplete or differ from the source manifest.');
    }

    const configStagePathCandidate = path.join(configParent, configStageName);
    verifyOwnedTemporaryPath(configStagePathCandidate, configParent, configStageName);
    await assertPathAbsent(configStagePathCandidate, 'Run-specific config staging path');
    const configHandle = await fs.open(configStagePathCandidate, 'wx', 0o600);
    configStagePath = configStagePathCandidate;
    try {
      await configHandle.writeFile(capacitorConfigContent);
      await configHandle.sync();
    } finally {
      await configHandle.close();
    }
    const configStageHash = contentHash(await readRegularFile(configStagePath, 'Staged Capacitor config'));
    if (configStageHash !== contentHash(capacitorConfigContent)) {
      throw new Error('Staged Capacitor config differs from its validated source.');
    }

    await locks.verifyOwnership();
    const assetRollback = path.join(targetParent, `.offline-public-rollback-${runId}`);
    const configRollback = path.join(configParent, `.${path.basename(canonicalConfigTarget)}.offline-rollback-${runId}`);
    stagedResult = await commitStagedOutputs({
      assetStagePath,
      assetTarget: canonicalTarget,
      assetRollback,
      configStagePath,
      configTarget: canonicalConfigTarget,
      configRollback,
      expectedManifest: stagedManifest,
      configStageHash,
      locks,
    });
  } catch (error) {
    operationErrors.push(error);
  }

  try {
    await removeOwnedTemporaryDirectory(assetStagePath, targetParent, runId);
  } catch (error) {
    operationErrors.push(error);
  }
  try {
    await removeOwnedTemporaryFile(configStagePath, configParent, configStageName);
  } catch (error) {
    operationErrors.push(error);
  }
  try {
    await locks.release();
  } catch (error) {
    operationErrors.push(error);
  }
  throwOperationErrors(operationErrors);

  return {
    ...stagedResult,
    appId: config.appId,
    runId,
    targetDir: canonicalTarget,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const result = await syncOfflineAndroidAssets();
  console.log(`Staged ${result.assetCount} offline web assets for ${result.appId} at ${result.targetDir} (run ${result.runId})`);
}
