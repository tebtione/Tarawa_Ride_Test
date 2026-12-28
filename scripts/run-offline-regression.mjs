import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectSourceBaseline, createRunEvidence, recordRunEvidence, runCommand, sanitizeOutput, verifyStructuredTestEvidence } from './run-isolated-regression.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const safeKeys = [
  'PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'USERDOMAIN',
  'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ComSpec', 'PATHEXT',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'HOMEDRIVE', 'HOMEPATH', 'CI', 'TERM', 'NO_COLOR',
];
const focusedFiles = [
  'tests/androidSyntheticTestSafety.test.mjs',
  'tests/isolatedRunnerSafety.test.mjs',
  'tests/postgresStartupMock.test.mjs',
  'tests/databaseIsolationNegative.test.mjs',
  'tests/accountDeletionAccess.unit.test.mjs',
  'tests/accountDeletionRecoveryUnit.test.mjs',
  'tests/offlineExecutionProfile.test.mjs',
];

export function buildOfflineProfile(parent, runId, evidenceDirectory, focused = false) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(runId)) throw new Error('Offline profile requires a UUID v4 run identifier.');
  const env = {};
  for (const key of safeKeys) if (parent[key] !== undefined) env[key] = parent[key];
  Object.assign(env, {
    RUN_ACCOUNT_DELETION_DB_TESTS: '0', RUN_ISOLATED_AUTH_TESTS: '0', RUN_REHEARSAL_AUTH_TESTS: '0',
    DATABASE_URL: '', DEVELOPMENT_TEST_DATABASE_URL: '', SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
    GOOGLE_APPLICATION_CREDENTIALS: '', FIREBASE_CONFIG: '', FIREBASE_AUTH_EMULATOR_HOST: '', STRIPE_SECRET_KEY: '',
    TARAWA_DATABASE_RUN_ID: runId, TARAWA_OFFLINE_TEST_MODE: '1', TARAWA_TEST_USE_MOCK_FIREBASE: '1',
    FIREBASE_PROJECT_ID: 'tarawa-ride-web-test',
  });
  const args = [
    '--import', 'tsx', '--test', '--test-concurrency=1',
    '--test-reporter=spec', '--test-reporter-destination=stdout',
    `--test-reporter=${pathToFileURL(path.join(root, 'scripts', 'synthetic-test-reporter.mjs')).href}`,
    `--test-reporter-destination=${path.join(evidenceDirectory, 'tests.jsonl')}`,
    ...(focused ? focusedFiles : ['tests/*.test.mjs']),
  ];
  return { command: process.execPath, args, env };
}

async function main() {
  const requested = process.argv.slice(2);
  if (requested.length > 1 || (requested.length === 1 && requested[0] !== '--focused')) throw new Error('Offline profile accepts only --focused.');
  const focused = requested[0] === '--focused';
  const runId = randomUUID();
  const evidenceDirectory = await createRunEvidence(path.join(root, '.tarawa-run-evidence'), runId);
  const profile = buildOfflineProfile(process.env, runId, evidenceDirectory, focused);
  await recordRunEvidence(evidenceDirectory, runId, 'source-baseline', 'captured', { files: await collectSourceBaseline() });
  await recordRunEvidence(evidenceDirectory, runId, 'offline-test-process', 'started', { profile: 'serial', focused });
  try {
    const result = await runCommand(profile.command, profile.args, {
      cwd: root, env: profile.env, timeoutMs: 720000, stage: 'offline-serial-tests', runId,
      outputFile: path.join(evidenceDirectory, 'console.log'),
      evidenceFile: path.join(evidenceDirectory, 'process-output.jsonl'),
    });
    await verifyStructuredTestEvidence(path.join(evidenceDirectory, 'tests.jsonl'), runId, { allowSkipped: true });
    await recordRunEvidence(evidenceDirectory, runId, 'offline-test-process', 'completed', { exitCode: result.exitCode });
    await recordRunEvidence(evidenceDirectory, runId, 'offline-runner', 'completed', { exitCode: 0 });
    process.stdout.write(sanitizeOutput(result.stdout + result.stderr));
    process.stdout.write(`\n[offline-serial run=${runId} status=completed exit_code=0]\n`);
  } catch (error) {
    await recordRunEvidence(evidenceDirectory, runId, 'offline-test-process', 'failed', { exitCode: error.exitCode ?? null, timedOut: Boolean(error.timedOut) });
    await recordRunEvidence(evidenceDirectory, runId, 'offline-runner', 'failed', { exitCode: 1 });
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${sanitizeOutput(error instanceof Error ? error.message : 'Offline regression failed.')}\n`);
    process.exitCode = 1;
  });
}