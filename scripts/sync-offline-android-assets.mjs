import { cp, copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { parse } from 'dotenv';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidAssetsDir = path.join(repositoryRoot, 'android-offline', 'app', 'src', 'main', 'assets');
const offlineCapacitorConfig = path.join(repositoryRoot, 'android-offline', 'capacitor.config.json');

async function countFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    count += entry.isDirectory() ? await countFiles(entryPath) : 1;
  }
  return count;
}

function localAssetPath(reference) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference)) {
    throw new Error(`Offline HTML references a remote asset: ${reference}`);
  }
  const pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  return pathname.replace(/^[/\\]+/, '');
}

export async function syncOfflineAndroidAssets({
  sourceDir = path.join(repositoryRoot, 'dist'),
  targetDir = path.join(androidAssetsDir, 'public'),
  capacitorConfigPath = offlineCapacitorConfig,
  capacitorConfigTarget = path.join(androidAssetsDir, 'capacitor.config.json'),
} = {}) {
  const config = JSON.parse(await readFile(capacitorConfigPath, 'utf8'));
  if (
    config.appId !== 'com.tarawaride.app.offline' ||
    config.server?.url ||
    config.server?.allowNavigation?.length
  ) {
    throw new Error('Offline Capacitor config must use the synthetic identity and have no remote server or navigation allowlist.');
  }

  const html = await readFile(path.join(sourceDir, 'index.html'), 'utf8');
  const references = Array.from(html.matchAll(/(?:src|href)=["']([^"']+)["']/g), (match) => match[1]);
  const scriptReferences = references.filter((reference) => /\.m?js(?:[?#]|$)/i.test(reference));
  const styleReferences = references.filter((reference) => /\.css(?:[?#]|$)/i.test(reference));
  if (scriptReferences.length === 0 || styleReferences.length === 0) {
    throw new Error('Offline web build is missing its local JavaScript or CSS entrypoint.');
  }

  for (const reference of references) {
    const assetPath = path.join(sourceDir, localAssetPath(reference));
    if (!(await stat(assetPath)).isFile()) {
      throw new Error(`Offline web build references a missing local asset: ${reference}`);
    }
  }

  const entryScripts = await Promise.all(
    scriptReferences.map((reference) =>
      readFile(path.join(sourceDir, localAssetPath(reference)), 'utf8')
    )
  );
  if (!entryScripts.some((script) => script.includes('DEVELOPMENT TEST'))) {
    throw new Error('Offline web build is missing its synthetic-test marker.');
  }
  const bundleText = entryScripts.join('\n');
  const firebaseConfig = JSON.parse(
    await readFile(path.join(repositoryRoot, 'firebase-applet-config.json'), 'utf8')
  );
  const leakedFirebaseFields = Object.entries(firebaseConfig)
    .filter(([, value]) => typeof value === 'string' && value.length > 0 && bundleText.includes(value))
    .map(([field]) => field);
  if (leakedFirebaseFields.length > 0) {
    throw new Error(`Live Firebase configuration appears in offline web assets: ${leakedFirebaseFields.join(', ')}.`);
  }
  const rootEnv = parse(await readFile(path.join(repositoryRoot, '.env'), 'utf8'));
  const configuredValues = [
    rootEnv.VITE_GOOGLE_MAPS_API_KEY,
    rootEnv.CAPACITOR_SERVER_URL,
    process.env.VITE_GOOGLE_MAPS_API_KEY,
    process.env.CAPACITOR_SERVER_URL,
  ].filter((value) => value);
  if (configuredValues.some((value) => bundleText.includes(value))) {
    throw new Error('Live Maps or Capacitor server configuration appears in offline web assets.');
  }

  const stagingDir = await mkdtemp(path.join(path.dirname(targetDir), '.offline-public-'));
  try {
    await cp(sourceDir, stagingDir, { recursive: true, force: true });
    await mkdir(path.dirname(capacitorConfigTarget), { recursive: true });
    await copyFile(capacitorConfigPath, capacitorConfigTarget);
    await rm(targetDir, { recursive: true, force: true });
    await rename(stagingDir, targetDir);
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true });
    throw error;
  }

  return {
    assetCount: await countFiles(targetDir),
    appId: config.appId,
    targetDir,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const result = await syncOfflineAndroidAssets();
  console.log(`Staged ${result.assetCount} offline web assets for ${result.appId} at ${result.targetDir}`);
}
