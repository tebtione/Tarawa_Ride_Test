import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { remainingMilliseconds } from './STAGE_A_RECONSTRUCTED_VERIFIER.mjs';
import { isLiveReadOnlyTransport, validateApprovedFile } from './STAGE_A_READ_ONLY_TRANSPORT.mjs';

const liveInspectors = new WeakSet();

async function readEvidenceFile(directory, name) {
  const file = join(directory, name);
  const canonical = await realpath(file);
  if (canonical.toLowerCase() !== resolve(file).toLowerCase()) throw new Error('Evidence file is not canonical.');
  const stat = await lstat(canonical);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 1 || stat.size > 64 * 1024) throw new Error('Invalid evidence file.');
  const bytes = await readFile(canonical);
  if (bytes.length > 64 * 1024) throw new Error('Oversized evidence file.');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function nativeObserve(executable, pid, timeoutMs) {
  const script = `$ErrorActionPreference='Stop'; $p=@(Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId=${pid}'); if($p.Count -ne 1 -or !$p[0].ExecutablePath -or !$p[0].CommandLine){exit 7}; $owner=Invoke-CimMethod -InputObject $p[0] -MethodName GetOwnerSid; if($owner.ReturnValue -ne 0 -or !$owner.Sid){exit 8}; [ordered]@{pid=[int]$p[0].ProcessId;creationUtc=$p[0].CreationDate.ToUniversalTime().ToString('o');executablePath=[string]$p[0].ExecutablePath;commandLine=[string]$p[0].CommandLine;ownerSid=[string]$owner.Sid}|ConvertTo-Json -Compress`;
  return new Promise((resolvePromise, reject) => {
    execFile(executable, ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: timeoutMs, maxBuffer: 64 * 1024, encoding: 'buffer', shell: false, windowsHide: true },
      (error, stdout, stderr) => {
        if (error || stderr.length || stdout.length > 64 * 1024) return reject(new Error('Local process observation failed.'));
        resolvePromise(stdout);
      });
  });
}

async function observe(session, powershell, powershellHash, expected) {
  let remaining = remainingMilliseconds(session);
  if (remaining < 1) throw new Error('Verification deadline expired.');
  await validateApprovedFile(powershell, powershellHash, 'powershell.exe');
  remaining = remainingMilliseconds(session);
  if (remaining < 1) throw new Error('Verification deadline expired.');
  const output = await nativeObserve(powershell, expected.pid, Math.min(remaining, 5000));
  if (remainingMilliseconds(session) < 1) throw new Error('Verification deadline expired.');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(output));
    if (!data || Object.keys(data).sort().join(',') !== 'commandLine,creationUtc,executablePath,ownerSid,pid' ||
      data.pid !== expected.pid || typeof data.creationUtc !== 'string' || typeof data.commandLine !== 'string' ||
      data.ownerSid !== expected.ownerSid || typeof data.executablePath !== 'string' || !isAbsolute(data.executablePath) || data.commandLine.length > 32768) throw new Error('Malformed local process observation.');
  const executable = await validateApprovedFile(data.executablePath, expected.executableSha256, basename(data.executablePath).toLowerCase());
  if (remainingMilliseconds(session) < 1) throw new Error('Verification deadline expired.');
  return { pid: data.pid, creationUtc: data.creationUtc, executableSha256: expected.executableSha256.toUpperCase(),
    commandLineSha256: createHash('sha256').update(data.commandLine).digest('hex').toUpperCase(), ownerSid: data.ownerSid, alive: Boolean(executable) };
}

export async function createLiveWindowsWatchdogInspector({ enabled = false, transport, powershellPath, powershellSha256 } = {}) {
  if (!enabled || !isLiveReadOnlyTransport(transport) || process.platform !== 'win32') throw new Error('Live local inspection is disabled.');
  const session = transport.session;
  const approval = session.approval;
  const expected = structuredClone(approval.watchdog);
  if (approval.liveTransport !== true || approval.localWatchdog !== true || !approval.authorizedQueries?.includes('localWatchdog') ||
      !Number.isSafeInteger(expected?.pid) || expected.pid < 1 || !/^[a-f0-9]{32}$/.test(expected.runId || '') ||
      !/^S-1-(?:\d+-){1,14}\d+$/.test(expected.ownerSid || '') ||
      !isAbsolute(expected.evidenceDirectory || '') || !/^[A-Fa-f0-9]{64}$/.test(powershellSha256 || '') ||
      approval.powershellSha256?.toUpperCase() !== powershellSha256.toUpperCase()) throw new Error('Explicit watchdog inspection approval is required.');
  const systemPowerShell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (resolve(powershellPath || '').toLowerCase() !== resolve(systemPowerShell).toLowerCase()) throw new Error('PowerShell path is not the approved system executable.');
  await validateApprovedFile(powershellPath, powershellSha256, 'powershell.exe');
  const directory = await realpath(expected.evidenceDirectory);
  if (directory.toLowerCase() !== resolve(expected.evidenceDirectory).toLowerCase()) throw new Error('Evidence directory is not canonical.');
  const inspector = Object.freeze({
    transport,
    async capture() {
      const observedBefore = await observe(session, powershellPath, powershellSha256, expected);
      const readyText = await readEvidenceFile(directory, `watchdog-ready-${expected.runId}.json`);
      const heartbeatText = await readEvidenceFile(directory, `watchdog-heartbeat-${expected.runId}.json`);
      const stateText = await readEvidenceFile(directory, `watchdog-state-${expected.runId}.json`);
      if (remainingMilliseconds(session) < 1) throw new Error('Verification deadline expired.');
      const observedAfter = await observe(session, powershellPath, powershellSha256, expected);
      return { readyText, heartbeatText, stateText, observedBefore, observedAfter, expected: structuredClone(expected) };
    },
    async observe() { return observe(session, powershellPath, powershellSha256, expected); },
  });
  liveInspectors.add(inspector);
  return inspector;
}

export function isLiveWindowsWatchdogInspector(inspector, transport) {
  return liveInspectors.has(inspector) && inspector.transport === transport;
}