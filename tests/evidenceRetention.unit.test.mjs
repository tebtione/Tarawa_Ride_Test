import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createDurableTestOutput, inspectDurableTestOutput } from '../scripts/durable-test-output.mjs';
import { acquireRunnerLock, cleanupOwnedRun, resolveIndependentWorkspace, runCommand, verifyOwnershipRecord, verifyStructuredTestEvidence, writeOwnershipRecord } from '../scripts/run-isolated-regression.mjs';

const runId = '12345678-1234-4234-8234-123456789abc';

async function fixture(operation) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-evidence-retention-'));
  try { return await operation(root); }
  finally { await fs.rm(root, { recursive: true, force: false }); }
}

test('successful output survives owned workspace cleanup and remains verifiable', async () => fixture(async (root) => {
  const workspace = path.join(root, 'workspace');
  const evidence = path.join(root, 'evidence');
  await fs.mkdir(workspace);
  await fs.mkdir(evidence);
  const journal = path.join(evidence, 'output.jsonl');
  const result = await runCommand(process.execPath, ['-e', "console.log('synthetic progress')"], { cwd: workspace, runId, stage: 'success', timeoutMs: 5000, evidenceFile: journal });
  assert.equal(result.exitCode, 0);
  await fs.rm(workspace, { recursive: true, force: false });
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'success' });
  assert.equal(inspected.complete, true);
  assert.equal(inspected.processSucceeded, true);
  assert.ok(inspected.records.some((record) => record.text === 'synthetic progress'));
}));

test('failed child and independent parent retain sanitized assertion evidence', async () => fixture(async (root) => {
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const structured = path.join(root, 'tests.jsonl');
  const journal = path.join(root, 'output.jsonl');
  const environment = { ...process.env, TARAWA_DATABASE_RUN_ID: runId };
  delete environment.NODE_TEST_CONTEXT;
  const program = "const test=require('node:test');const assert=require('node:assert/strict');test('parent',async context=>{await context.test('child',()=>assert.equal('synthetic-actual','synthetic-expected'));await context.test('skip',{skip:'synthetic skip'},()=>{})});test('independent parent',()=>assert.equal(3,4));";
  let failure;
  try {
    await runCommand(process.execPath, ['--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${reporter}`, `--test-reporter-destination=${structured}`, '-e', program], { env: environment, runId, stage: 'failure', timeoutMs: 5000, evidenceFile: journal });
  } catch (error) { failure = error; }
  assert.equal(failure?.exitCode, 1);
  const records = (await fs.readFile(structured, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
  const child = records.find((record) => record.type === 'test:fail' && record.name === 'child');
  const parent = records.find((record) => record.type === 'test:fail' && record.name === 'parent');
  assert.equal(child.parentId, parent.testId);
  assert.equal(parent.error.failureType, 'subtestsFailed');
  assert.equal(child.error.expected, 'synthetic-expected');
  assert.equal(child.error.actual, 'synthetic-actual');
  assert.ok(child.error.stack);
  assert.equal(records.find((record) => record.name === 'skip' && record.type === 'test:pass').skip, 'synthetic skip');
  assert.equal(records.find((record) => record.name === 'independent parent' && record.type === 'test:fail').error.failureType, 'testCodeFailure');
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'failure' });
  assert.equal(inspected.complete, true);
  assert.equal(inspected.processSucceeded, false);
  assert.equal(inspected.records.at(-1).exitCode, 1);
}));

test('timeout preserves sanitized partial progress and cannot become success', async () => fixture(async (root) => {
  const journal = path.join(root, 'output.jsonl');
  const program = "console.log('password=synthetic-secret');console.log('synthetic progress');setInterval(()=>{},1000)";
  await assert.rejects(runCommand(process.execPath, ['-e', program], { runId, stage: 'timeout', timeoutMs: 1000, evidenceFile: journal }), /timed out/);
  const text = await fs.readFile(journal, 'utf8');
  assert.doesNotMatch(text, /synthetic-secret/);
  assert.match(text, /<redacted>/);
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'timeout' });
  assert.equal(inspected.complete, false);
  assert.equal(inspected.processSucceeded, false);
  assert.ok(inspected.records.some((record) => record.text === 'synthetic progress'));
  assert.equal(inspected.records.at(-1).timedOut, true);
}));

test('late output is retained only after the output streams close', async () => fixture(async (root) => {
  const journal = path.join(root, 'output.jsonl');
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => true;
  const result = runCommand(process.execPath, [], { runId, stage: 'drain', timeoutMs: 5000, evidenceFile: journal, spawnImpl: () => child });
  child.emit('exit', 0, null);
  child.stdout.write('late synthetic output\n');
  child.stdout.end();
  child.stderr.end();
  child.emit('close', 0, null);
  assert.equal((await result).exitCode, 0);
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'drain' });
  assert.equal(inspected.processSucceeded, true);
  assert.ok(inspected.records.some((record) => record.text === 'late synthetic output'));
}));

test('evidence creation failure prevents subprocess startup', async () => fixture(async (root) => {
  let starts = 0;
  await assert.rejects(runCommand(process.execPath, ['-e', ''], { runId, stage: 'write-failure', evidenceFile: path.join(root, 'missing', 'output.jsonl'), spawnImpl: () => { starts += 1; } }));
  assert.equal(starts, 0);
}));

test('an unfinished journal remains partial after its owner exits', async () => fixture(async (root) => {
  const journal = path.join(root, 'partial.jsonl');
  const writer = createDurableTestOutput(journal, { runId, stage: 'interrupted' });
  writer.write('stdout', Buffer.from('synthetic progress\n'));
  writer.close();
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'interrupted' });
  assert.equal(inspected.complete, false);
  assert.equal(inspected.processSucceeded, false);
  assert.ok(inspected.records.some((record) => record.text === 'synthetic progress'));
}));

test('unexpected nonzero exit is retained without becoming success', async () => fixture(async (root) => {
  const journal = path.join(root, 'nonzero.jsonl');
  await assert.rejects(runCommand(process.execPath, ['-e', 'process.exitCode = 7'], { runId, stage: 'nonzero', timeoutMs: 5000, evidenceFile: journal }), (error) => error.exitCode === 7);
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'nonzero' });
  assert.equal(inspected.complete, true);
  assert.equal(inspected.processSucceeded, false);
  assert.equal(inspected.records.at(-1).exitCode, 7);
}));

test('journal write failure cannot produce a successful result', async () => fixture(async (root) => {
  const journal = path.join(root, 'bounded.jsonl');
  await assert.rejects(runCommand(process.execPath, ['-e', "console.log('x'.repeat(200))"], { runId, stage: 'bounded', timeoutMs: 5000, evidenceFile: journal, evidenceMaxLineLength: 16 }), /evidence/i);
  const inspected = inspectDurableTestOutput(journal, { runId, stage: 'bounded' });
  assert.equal(inspected.processSucceeded, false);
}));

test('structured inventory rejects missing, mismatched, or corrupted summaries', async () => fixture(async (root) => {
  const file = path.join(root, 'tests.jsonl');
  const pass = { runId, type: 'test:pass', name: 'synthetic' };
  const summary = { runId, type: 'test:summary', success: true, counts: { tests: 1, passed: 1, failed: 0, cancelled: 0, skipped: 0, todo: 0 } };
  await fs.writeFile(file, `${JSON.stringify(pass)}\n${JSON.stringify(summary)}\n`);
  assert.equal((await verifyStructuredTestEvidence(file, runId)).passed, 1);
  await assert.rejects(verifyStructuredTestEvidence(file, 'different-run'), /mismatched/);
  await fs.writeFile(file, `${JSON.stringify(pass)}\n`);
  await assert.rejects(verifyStructuredTestEvidence(file, runId), /does not establish/);
  await fs.writeFile(file, `${JSON.stringify(pass)}\n{`);
  await assert.rejects(verifyStructuredTestEvidence(file, runId), /incomplete/);
}));

test('canceled child result remains a failure in retained structured evidence', async () => fixture(async (root) => {
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const structured = path.join(root, 'tests.jsonl');
  const journal = path.join(root, 'output.jsonl');
  const environment = { ...process.env, TARAWA_DATABASE_RUN_ID: runId };
  delete environment.NODE_TEST_CONTEXT;
  const program = "const test=require('node:test');test('cancellation parent',async context=>{const controller=new AbortController();let notifyReady;const ready=new Promise(resolve=>{notifyReady=resolve});const child=context.test('canceled child',{signal:controller.signal},async childContext=>{notifyReady();await new Promise(resolve=>{childContext.signal.addEventListener('abort',()=>{console.log('MARK:cancellation-acknowledged');resolve()}, {once:true})})});await ready;console.log('MARK:cancellation-requested');controller.abort(new DOMException('synthetic cancellation','AbortError'));await child})";
  const started = process.hrtime.bigint();
  const events = [];
  const cancellationMarkers = [];
  let childPid;
  let childOutput = '';
  let failure;
  try {
    await runCommand(process.execPath, [`--test-reporter=${reporter}`, `--test-reporter-destination=${structured}`, '-e', program], {
      env: environment, runId, stage: 'cancelled', timeoutMs: 5000, evidenceFile: journal,
      spawnImpl(command, args, options) {
        const child = spawn(command, args, options);
        childPid = child.pid;
        child.stdout.on('data', (chunk) => {
          childOutput += chunk.toString('utf8');
          if (childOutput.includes('MARK:cancellation-requested') && !cancellationMarkers.includes('MARK:cancellation-requested')) cancellationMarkers.push('MARK:cancellation-requested');
          if (childOutput.includes('MARK:cancellation-acknowledged') && !cancellationMarkers.includes('MARK:cancellation-acknowledged')) cancellationMarkers.push('MARK:cancellation-acknowledged');
        });
        for (const name of ['spawn', 'exit', 'close']) child.once(name, (code, signal) => events.push({ name, elapsedMs: Number((process.hrtime.bigint() - started) / 1000000n), code: typeof code === 'number' ? code : null, signal: signal || null }));
        return child;
      },
    });
  } catch (error) { failure = error; }
  const captured = await fs.readFile(structured, 'utf8').then((text) => text.trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)), () => []);
  const output = await fs.readFile(journal, 'utf8').then(() => inspectDurableTestOutput(journal, { runId, stage: 'cancelled' }), () => null);
  process.stdout.write(`[cancellation-probe ${JSON.stringify({ parentPid: process.pid, childPid, elapsedMs: Number((process.hrtime.bigint() - started) / 1000000n), timedOut: Boolean(failure?.timedOut), exitCode: failure?.exitCode ?? null, cancellationMarkers, events, structuredTypes: captured.map((record) => ({ type: record.type, name: record.name, failureType: record.error?.failureType || null })), journalComplete: output?.complete ?? false, journalSucceeded: output?.processSucceeded ?? false })}]\n`);
  assert.equal(failure?.exitCode, 1);
  assert.equal(Boolean(failure?.timedOut), false, 'cancellation must terminate before the subprocess deadline');
  assert.deepEqual(cancellationMarkers, ['MARK:cancellation-requested', 'MARK:cancellation-acknowledged']);
  const records = (await fs.readFile(structured, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
  assert.ok(records.some((record) => record.type === 'test:fail' && record.name === 'canceled child' && record.error?.failureType === 'testAborted'));
  assert.ok(records.some((record) => record.type === 'test:fail' && record.name === 'cancellation parent' && record.error?.failureType === 'subtestsFailed'));
  await assert.rejects(verifyStructuredTestEvidence(structured, runId), /does not establish/);
}));

test('owned cleanup failure preserves evidence and permits only verified workspace removal', async () => fixture(async (evidenceRoot) => {
  const ownedRun = randomUUID();
  const workspace = resolveIndependentWorkspace(ownedRun);
  const workspaceParent = path.dirname(workspace);
  const parentExisted = await fs.stat(workspaceParent).then(() => true, () => false);
  if (!parentExisted) await fs.mkdir(workspaceParent, { recursive: true });
  const lock = await acquireRunnerLock(ownedRun, path.join(evidenceRoot, 'runner.lock'));
  let created = false;
  try {
    await fs.mkdir(workspace, { recursive: false });
    created = true;
    await writeOwnershipRecord(workspace, ownedRun);
    const journal = path.join(evidenceRoot, 'cleanup.jsonl');
    const writer = createDurableTestOutput(journal, { runId: ownedRun, stage: 'cleanup' });
    writer.write('stderr', Buffer.from('synthetic cleanup failure\n'));
    writer.finish({ exitCode: 1, signal: null, timedOut: false, outputIncomplete: false });
    await assert.rejects(cleanupOwnedRun({ root: workspace, runId: ownedRun, dataDirectory: path.join(workspace, 'data'), clusterStarted: true, stopCluster: async () => { throw new Error('synthetic cleanup failure'); } }), /synthetic cleanup failure/);
    assert.equal(await verifyOwnershipRecord(workspace, ownedRun), true);
    await cleanupOwnedRun({ root: workspace, runId: ownedRun, dataDirectory: path.join(workspace, 'data'), clusterStarted: false });
    created = false;
    assert.equal(inspectDurableTestOutput(journal, { runId: ownedRun, stage: 'cleanup' }).processSucceeded, false);
  } finally {
    if (created) {
      await verifyOwnershipRecord(workspace, ownedRun);
      await cleanupOwnedRun({ root: workspace, runId: ownedRun, dataDirectory: path.join(workspace, 'data'), clusterStarted: false });
    }
    const owner = JSON.parse(await fs.readFile(path.join(lock, 'owner.json'), 'utf8'));
    assert.equal(owner.runId, ownedRun);
    await fs.rm(lock, { recursive: true, force: false });
    if (!parentExisted) {
      const remaining = await fs.readdir(workspaceParent).catch(() => []);
      if (remaining.length === 0) await fs.rmdir(workspaceParent);
    }
  }
}));