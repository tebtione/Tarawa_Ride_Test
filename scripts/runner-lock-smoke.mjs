import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { resolveIndependentWorkspace, acquireRunnerLock } from './run-isolated-regression.mjs';

async function main() {
  if (process.platform !== 'win32') throw new Error('Runner lock smoke is Windows-only.');
  const runId = randomUUID();
  const workspaceRoot = path.resolve(process.cwd(), '.tarawa-independent-synthetic');
  await fs.mkdir(workspaceRoot, { recursive: true });
  const runRoot = resolveIndependentWorkspace(runId);
  await fs.mkdir(runRoot, { recursive: true });
  const lockDirectory = path.join(workspaceRoot, 'runner.lock');
  const lock = await acquireRunnerLock(runId, lockDirectory);
  try {
    await assert.rejects(acquireRunnerLock(randomUUID(), lockDirectory), /EEXIST|duplicate|lock/i);
  } finally {
    await fs.rm(lock, { recursive: true, force: false });
  }
  const reacquired = await acquireRunnerLock(randomUUID(), lockDirectory);
  await fs.rm(reacquired, { recursive: true, force: false });
  await fs.rm(runRoot, { recursive: true, force: false });
  const entries = await fs.readdir(workspaceRoot).catch(() => []);
  if (entries.length !== 0) throw new Error('Independent workspace was not empty after lock smoke cleanup.');
  await fs.rm(workspaceRoot, { recursive: true, force: false });
  process.stdout.write(`[runner-lock-smoke run=${runId} status=PASS exclusive=true release=true reacquire=true]\n`);
}

main().catch((error) => {
  process.stderr.write(`[runner-lock-smoke status=FAIL error=${String(error instanceof Error ? error.message : 'unknown')}]\n`);
  process.exitCode = 1;
});
