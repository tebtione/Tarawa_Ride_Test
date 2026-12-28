import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveWindowsNpmInvocation, runCommand } from './run-isolated-regression.mjs';

async function main() {
  if (process.platform !== 'win32') throw new Error('Windows subprocess smoke is supported only on Windows.');

  const runId = randomUUID();
  const workspace = path.join(os.tmpdir(), `Tarawa Windows Synthetic ${runId}`);
  await fs.mkdir(workspace, { recursive: false });
  const marker = path.join(workspace, 'argument with spaces.txt');
  await fs.writeFile(marker, 'synthetic-only\n', 'utf8');

  try {
    const nodeProbe = await runCommand(process.execPath, [
      '-e',
      `process.stdout.write(JSON.stringify({argv:process.argv.slice(1),synthetic:process.env.TARAWA_SUBPROCESS_SMOKE,valueWithSpaces:process.argv[1]}))`,
      'argument with spaces',
    ], {
      cwd: workspace,
      env: { ...process.env, TARAWA_SUBPROCESS_SMOKE: 'verified-synthetic-only' },
      timeoutMs: 30000,
      stage: 'node-executable-smoke',
      runId,
    });
    const nodeResult = JSON.parse(nodeProbe.stdout);
    assert.deepEqual(nodeResult.argv, ['argument with spaces']);
    assert.equal(nodeResult.synthetic, 'verified-synthetic-only');

    const npmInvocation = resolveWindowsNpmInvocation();
    assert.equal(path.basename(npmInvocation.command).toLowerCase(), 'node.exe');
    const npmVersion = await runCommand(npmInvocation.command, [...npmInvocation.argsPrefix, '--version'], {
      cwd: workspace,
      env: { ...process.env, TARAWA_SUBPROCESS_SMOKE: 'npm-version-only' },
      timeoutMs: 30000,
      stage: 'npm-cli-version-smoke',
      runId,
    });
    assert.match(npmVersion.stdout.trim(), /^\d+\.\d+\.\d+/);

    const scriptPath = path.join(workspace, 'synthetic-subprocess-script.js');
    await fs.writeFile(scriptPath,
      `process.stdout.write('synthetic-script=' + process.env.TARAWA_SUBPROCESS_SMOKE + ' cwd=' + process.cwd() + ' arg=' + (process.argv[2] || '') + '\\n');`,
      'utf8');
    const localScript = await runCommand(process.execPath, [scriptPath, 'argument with spaces'], {
      cwd: workspace,
      env: { ...process.env, TARAWA_SUBPROCESS_SMOKE: 'verified-synthetic-script' },
      timeoutMs: 30000,
      stage: 'local-synthetic-script-smoke',
      runId,
    });
    assert.match(localScript.stdout, /synthetic-script=verified-synthetic-script/);
    assert.match(localScript.stdout, /argument with spaces/);

    await assert.rejects(runCommand(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], {
      cwd: workspace,
      env: { ...process.env, TARAWA_SUBPROCESS_SMOKE: 'timeout-synthetic-only' },
      timeoutMs: 100,
      stage: 'subprocess-timeout-smoke',
      runId,
    }), /timed out|exited|SIGTERM/i);

    process.stdout.write(`[windows-subprocess-smoke run=${runId} utc=${new Date().toISOString()} status=PASS node=true npm_cli=true local_script=true spaces=true env=true timeout=true]\n`);
  } finally {
    await fs.rm(workspace, { recursive: true, force: false });
  }
}

main().catch((error) => {
  process.stderr.write(`[windows-subprocess-smoke status=FAIL error=${String(error instanceof Error ? error.message : 'unknown').replace(/TOKEN|SECRET|PASSWORD|CONNECTION_STRING/gi, '<redacted>')}]\n`);
  process.exitCode = 1;
});
