# Stage A Final Offline Readiness Report

## Decision

- **Offline candidate:** focused safeguards are implemented and tested with mocks, but not every offline-remediable security blocker is resolved. Executable check-to-execution races, loaded-image attestation, evidence-directory ACL/provenance, and the real watchdog lifecycle still require independent review. This is not a production-ready attestation.
- **Actual Android compatibility:** **INCONCLUSIVE**. Existing sanitized reports do not contain complete target output needed to validate connectivity, tethering, process-list boundaries, or command variants. Synthetic fixtures do not establish device compatibility.
- **Authorization readiness for a compatibility probe:** **Conditional GO to request separate authorization**, only after the operator verifies the host executable and evidence-directory protections and accepts the narrow read-only scope below. No such authorization is granted here.
- **Full Stage A verification or recovery:** **NO-GO**. `LIVE_PARSER_PROFILE_VALIDATED` remains `false`; the live integration returns INCONCLUSIVE. No installation, launch, cleanup, or physical-device action is authorized by this report.

## Baseline And Backups

The preceding readiness report matched SHA-256 `0896C3188885177A34463EE48210D0D5FD558E18C00AB250C0184F2AC7E64237`. Before editing, Git was on `main` with the prior Stage A files untracked. The seven modified files were copied to `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\protected-backups\2026-12-26-stage-a-final-offline`, source/backup hashes were compared successfully, and backup files were marked read-only. The backup directory ACL lists `SALUT\tebak`, SYSTEM, and Administrators; read-only attributes and ACLs are safeguards against accidental or ordinary-user changes, not protection from the owner or administrators.

## Modified Files

| Absolute path | Final SHA-256 |
| --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_READ_ONLY_TRANSPORT.mjs` | `7C8A0B21AEEB7ED996888E44837610B647174EDBD4B5DD4D39A3685FC4868539` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_DEVICE_EVIDENCE.mjs` | `49C6AE7472A544BF51C9AC5DB32A5FD583B8B6BA3367B9F6100929D75B95012A` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_WINDOWS_WATCHDOG.mjs` | `445726E20C64098C03B9F5F731A9CC3B5298CF5D7112C1557187735E00AF6C5F` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_FIXTURE_INTEGRATION.mjs` | `9C28B8A379E29D481263C9C848E90AF49E25EF0E230A16CAD320FD07B32B0A10` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAReadOnlyTransport.test.mjs` | `AD69FAD2E753484F6AAA19BDDA1062CFF87996DA36FBCA7E547B81C57B25529E` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageADeviceEvidence.test.mjs` | `7739432AF913B86F7EF6B05807B8E0E3614E4FC6940BC3B75B4B0AEFE622928F` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAParsedIntegration.test.mjs` | `2CEED826B9D558048F5E91074CE88030F51687430CEA665C0A0F6532180EC030` |

This report's SHA-256 is recorded in the external `STAGE_A_FINAL_OFFLINE_READINESS_REPORT.sha256.txt` file after report creation.

## Blockers Addressed

- `STAGE_A_READ_ONLY_TRANSPORT.mjs`, `transportCore`: re-enumeration invalidates prior model, fingerprint, and API-level checks. Device selection still requires one authorized serial; identity properties require one complete line. API level must be the operator-approved candidate API `35` before other queries. Unsupported or malformed versions, command failures, explicit timeout/truncation flags, oversized output, unexpected diagnostics, and incomplete identity output fail closed.
- `STAGE_A_DEVICE_EVIDENCE.mjs`, `parseDeviceProperty`, `parseAndroidSdk`, `parseBootId`, `parseProcessInstance`, and `parseNetworkEvidence`: reject malformed control characters and incomplete property, process stat/status, radio, route, or mapping output. Existing bounded output and contradictory/missing evidence checks remain. Empty route or mapping output alone is not proof of isolation; the full live completeness gate is still closed.
- `STAGE_A_FIXTURE_INTEGRATION.mjs`, `evaluateParsedVerification`: the boot ID is checked before, during, and after collection; the device list, model, fingerprint, and API level are rechecked at the end. Original and synthetic package paths and UIDs must be distinct. Each selected process's package-owned UID, PID, boot ID, start ticks, listing name and command line must agree across observations. PID reuse, restarts, package ambiguity and identity changes cannot yield a fixture PASS.
- `STAGE_A_WINDOWS_WATCHDOG.mjs`, `nativeObserve`, and `STAGE_A_DEVICE_EVIDENCE.mjs`, `parseWatchdogEvidence`: both process observations now require the approved owner SID in addition to PID, creation time, executable hash, command-line hash, run ID and instance ID. Ready/heartbeat/state status, cleanup and completion fields must agree; stale, incomplete or contradictory records are rejected. Historical cleanup alone never proves current termination.
- The real adapter remains disabled by default, uses fixed read-only argument arrays and no shell interpolation by the host, requires the approved absolute executable path and SHA-256, bounds command output and remaining monotonic time, and has no mock-to-real fallback. Android shell still interprets remote arguments; the adapter restricts all dynamic fields. The live integration gate was not relaxed.

Identity checkpoints detect observed changes; they do not prove that an adversarial device could not temporarily impersonate the same serial/model/build/boot ID between checks. ADB serial selection is not cryptographic device authentication.

## Validation

- Focused Stage A mock, parser, transport and integration suite: **38 passed, 0 failed** per run, repeated **three times**.
- Final applicable regression suite, run serially: **219 reported, 214 passed, 5 skipped, 0 failed**; five additional safety exclusions were filtered out of the reported total. `RUN_ISOLATED_AUTH_TESTS` and `RUN_REHEARSAL_AUTH_TESTS` were set to `0`.
- An earlier concurrent full-suite run had **212 passed, 2 failed, 5 skipped**: the existing Windows observer wrong-owner and stale/missing-process cases failed. Failure detail was not retained by that run's filtered output, so its cause is unconfirmed. Both passed immediately in isolation, and the subsequent serial full suite passed. This transient remains a test reliability risk.
- `npm run lint` passed (`tsc --noEmit`); no separate lint implementation is configured. VS Code diagnostics showed no errors in the modified files.
- The five skipped cases require isolated PostgreSQL/authentication environments: one isolated authentication/migration case and four rehearsal authentication/identity cases. The five retained exclusions are the four legacy tests that may terminate mock watchdog children (`independent watchdog force-stops`, `supervisor finish persists`, `cleanup failure remains retry-only`, and `unauthorized package identifier`) and the synthetic pipe-job harness (`synthetic pipe delivers`). No unsafe test was run to increase the count.

## APK And Safety

Existing APK: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`; size `19,752,062` bytes; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. The package `com.tarawaride.app.offline` was established by the earlier local APK inspection; the unchanged hash binds that prior inspection to the current file. The APK was not rebuilt or deployed.

No actual ADB command, device interaction, application action, connectivity/permission change, termination of an existing process, live Firebase/PostgreSQL/payment access, or destructive Git action was performed. The phone's current state is unknown.

## Proposed Compatibility Probe: Not Authorized Or Executed

This proposal is a **read-only format/compatibility capture**, not full Stage A verification. Do not execute it under the present authorization. First obtain a separate, explicit, time-bounded approval naming the authorizer, unique reference, exact serial/model/fingerprint, expected SDK `35`, approved ADB absolute path and SHA-256, and the exact query set below. The operator must independently verify a private evidence root whose ACL prevents access by ordinary unrelated users, verify the approved executable and its parent directories are not writable by untrusted users, and review the local ADB-server behavior. ADB clients may start a local server if none is running; server startup is not implicitly authorized. Do not start, restart, or kill a server or change device connectivity under this proposal.

The exact underlying argument arrays, in order, are below. `<serial>` and `<approved-adb>` are operator-approved values. The `devices` check is repeated at the end; all other device queries use `-s <serial>`. The wrapper below enforces at most five minutes and at most five seconds per query, subject to the known executable check-to-execution race.

| Query name | Exact arguments after `<approved-adb>` | Expected evidence or stop condition |
| --- | --- | --- |
| `devices` | `devices -l` | Exactly one connected `device`, exact approved serial; no other/offline/unauthorized device. |
| `model` | `-s <serial> shell getprop ro.product.model` | One complete line, exact approved model. |
| `fingerprint` | `-s <serial> shell getprop ro.build.fingerprint` | One complete line, exact approved fingerprint. |
| `sdkVersion` | `-s <serial> shell getprop ro.build.version.sdk` | One complete line `35`; any other value stops. |
| `bootId` | `-s <serial> shell cat /proc/sys/kernel/random/boot_id` | One UUID line; final value must match the initial value. |
| `airplane`, `wifi`, `mobile`, `bluetooth` | `-s <serial> shell settings get global airplane_mode_on`; `-s <serial> shell settings get global wifi_on`; `-s <serial> shell settings get global mobile_data`; `-s <serial> shell settings get global bluetooth_on` | One complete line each, expected `1`, `0`, `0`, `0` respectively. These are reads only; any other value stops. |
| `network` | `-s <serial> shell dumpsys connectivity` | Complete bounded output with device-version-specific section boundaries; an unknown format is INCONCLUSIVE. |
| `tethering` | `-s <serial> shell dumpsys tethering` | Complete bounded tethering output; unknown or incomplete format is INCONCLUSIVE. |
| `ipv4Routes`, `ipv6Routes` | `-s <serial> shell ip -4 route show`; `-s <serial> shell ip -6 route show` | Complete route snapshots; absence alone is not proof of isolation. |
| `forwards`, `reverses` | `-s <serial> forward --list`; `-s <serial> reverse --list` | Complete mapping snapshots; absence alone is not proof of isolation. |
| `processList` | `-s <serial> shell ps -A -o PID,UID,NAME` | Complete listing with an interpretable header; unsupported or truncated output is INCONCLUSIVE. |
| Final checks | Repeat `devices`, `model`, `fingerprint`, `sdkVersion`, `bootId` exactly as above | Same single approved device and boot identity. Any mismatch or disappearance stops. |

After a separate approval, a reviewed operator may use the following proposed PowerShell wrapper from the workspace. It uses the existing disabled-by-default transport; it deliberately does not invoke the full Stage A runner or turn off its live gate. The wrapper has **not** been exercised against a device. Replace the two paths only after approval. The approval JSON must contain `readOnly: true`, `liveTransport: true`, `authorizer`, `reference`, `serial`, `model`, `buildFingerprint`, `expectedAndroidSdk: 35`, UTC `startsAt` and `expiresAt` no more than five minutes apart, absolute `executablePath`, `executableSha256`, and `authorizedQueries` containing exactly the distinct query names in the table. The private root must already exist and have an operator-verified restrictive ACL.

```powershell
Set-Location -LiteralPath 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
$env:STAGE_A_APPROVAL_PATH = '<absolute path to fresh approved JSON>'
$env:STAGE_A_PRIVATE_ROOT = '<absolute path to ACL-protected existing directory>'
$probe = @'
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { createLiveReadOnlyTransport } from './STAGE_A_READ_ONLY_TRANSPORT.mjs';
import { parseBootId, parseDeviceProperty, parseProcessList } from './STAGE_A_DEVICE_EVIDENCE.mjs';
import { remainingMilliseconds } from './STAGE_A_RECONSTRUCTED_VERIFIER.mjs';

const approval = JSON.parse(await readFile(process.env.STAGE_A_APPROVAL_PATH, 'utf8'));
const requested = ['devices','model','fingerprint','sdkVersion','bootId','airplane','wifi','mobile',
  'bluetooth','network','tethering','ipv4Routes','ipv6Routes','forwards','reverses','processList',
  'devices','model','fingerprint','sdkVersion','bootId'];
const scope = [...new Set(requested)].sort();
if (!Array.isArray(approval.authorizedQueries) ||
    JSON.stringify([...approval.authorizedQueries].sort()) !== JSON.stringify(scope)) throw Error('Scope mismatch');
const inputRoot = process.env.STAGE_A_PRIVATE_ROOT;
if (!inputRoot || !isAbsolute(inputRoot)) throw Error('Absolute private root required');
const root = await realpath(inputRoot);
if (resolve(inputRoot).toLowerCase() !== root.toLowerCase()) throw Error('Noncanonical private root');
const transport = await createLiveReadOnlyTransport({ enabled: true, approval, durationSeconds: 300,
  executable: approval.executablePath, executableSha256: approval.executableSha256 });
const directory = join(root, `stage-a-compat-${transport.session.runId}`);
await mkdir(directory);
const manifest = { runId: transport.session.runId, startedUtc: transport.session.startedUtc,
  startedMonotonicNs: transport.session.startedMonotonicNs.toString(), status: 'INCONCLUSIVE', records: [] };
let firstBoot;
try {
  for (const [index, query] of requested.entries()) {
    const output = await transport.query(query, undefined, 5000);
    if (query === 'bootId') {
      const current = parseBootId(output);
      if (firstBoot && firstBoot !== current) throw Error('Boot identity changed');
      firstBoot = current;
    }
    const filename = `${String(index + 1).padStart(2, '0')}-${query}.txt`;
    await writeFile(join(directory, filename), output, { flag: 'wx', mode: 0o600 });
    manifest.records.push({ query, filename, sha256: createHash('sha256').update(output).digest('hex').toUpperCase(),
      completedUtc: new Date().toISOString(), completedMonotonicNs: transport.session.monotonicNow().toString() });
    const radioValues = { airplane: '1', wifi: '0', mobile: '0', bluetooth: '0' };
    if (Object.hasOwn(radioValues, query) && parseDeviceProperty(output) !== radioValues[query]) throw Error('Isolation not confirmed');
    if (query === 'network') {
      const defaults = [...output.matchAll(/^Active default network:\s*(\S+)\s*$/gmi)];
      const requestHeaders = [...output.matchAll(/^\s*Network Requests:\s*$/gmi)];
      if (!output.endsWith('\n') || defaults.length !== 1 || requestHeaders.length !== 1 || !/^(?:none|null)$/i.test(defaults[0][1]) ||
          /^\s*NetworkAgentInfo\b/mi.test(output) || /\b(?:VPN|TRANSPORT_VPN)\b/i.test(output)) throw Error('Isolation not confirmed');
    }
    if (query === 'tethering' && (!output.endsWith('\n') || [...output.matchAll(/^\s*(?:Tethered interfaces|Tethered):\s*\[\]\s*$/gmi)].length !== 1)) throw Error('Tethering not confirmed');
    if (['ipv4Routes','ipv6Routes','forwards','reverses'].includes(query) && output && !output.endsWith('\n')) throw Error('Truncated network evidence');
    if (['ipv4Routes','ipv6Routes'].includes(query) && /^\s*default(?:\s|$)/mi.test(output)) throw Error('Default route present');
    if (['forwards','reverses'].includes(query) && output.trim()) throw Error('Mapping present');
    if (query === 'processList') parseProcessList(output);
  }
  if (remainingMilliseconds(transport.session) < 1) throw Error('Deadline expired');
  manifest.status = 'CAPTURED_NOT_VALIDATED';
} catch {
  process.exitCode = 1;
}
const data = `${JSON.stringify(manifest, null, 2)}\n`;
await writeFile(join(directory, 'manifest.json'), data, { flag: 'wx', mode: 0o600 });
const digest = createHash('sha256').update(data).digest('hex').toUpperCase();
await writeFile(join(directory, 'manifest.sha256.txt'), `${digest}  manifest.json\n`, { flag: 'wx', mode: 0o600 });
console.log(`Probe status: ${manifest.status}; private evidence directory: ${directory}`);
'@
node --input-type=module -e $probe
```

Stop on expiry, timeout, nonzero exit, unexpected stderr, output over 64 KiB, permission error, multiple/unauthorized devices, identity mismatch, failed or unclear isolation checks, missing evidence, unsupported command or version, or a changed boot ID. No retry or extension is authorized. A `CAPTURED_NOT_VALIDATED` manifest means only that bounded read-only outputs were captured; it is not an isolation, cleanup, device-compatibility, or Stage A PASS. If the manifest or its checksum is missing or any digest mismatches, the capture is incomplete.

Raw dumps and process lists can contain serials, network identifiers, app names, IP addresses, or other sensitive data. Keep them only in the ACL-protected local directory. Before sharing anything, an authorized person must review and sanitize copies locally, document each redaction and its effect on parser completeness, and preserve the original manifest and hashes privately. Never upload raw dumps or credentials by default.

## Exact Next Operator Action

Review the proposed query list, executable trust and ACL requirements, local ADB-server behavior, and remaining identity limitations. If acceptable, issue a **new, separate, explicitly scoped read-only compatibility-probe authorization** with the fields above. Do not run full Stage A, do not remove the live gate, and do not infer authorization from a connected phone. If the server or evidence protections cannot be assured, keep the probe NO-GO and supply already-captured sanitized evidence instead.