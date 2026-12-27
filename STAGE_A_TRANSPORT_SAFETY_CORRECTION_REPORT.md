# Stage A Transport Safety Correction Report

## Decision

**NO-GO for requesting or running the compatibility probe.** No transport correction was implemented. The existing transport can still terminate a spawned ADB client on timeout and can cause the ADB client to start or replace a local server. A direct socket avoids those client behaviors in principle, but this workspace has no independently verified mechanism to bind an established Windows socket to the specifically authorized, already-running server process. A port check or caller-provided PID would not satisfy that requirement.

This is a current implementation and assurance blocker, not a claim that a compliant Windows implementation is impossible. The existing live adapter and previously proposed compatibility wrapper must not be used under the present restrictions. The full Stage A live parser gate remains closed.

## Baseline And Modified Files

- The final offline readiness report matched SHA-256 `B9C19D5FCFB56AF326B31C7B56703EA3F06C6C3E5657B63AC57D6CEE1243E3CE`.
- `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\STAGE_A_READ_ONLY_TRANSPORT.mjs` remained unchanged at SHA-256 `7C8A0B21AEEB7ED996888E44837610B647174EDBD4B5DD4D39A3685FC4868539`.
- `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\stageAReadOnlyTransport.test.mjs` remained unchanged at SHA-256 `AD69FAD2E753484F6AAA19BDDA1062CFF87996DA36FBCA7E547B81C57B25529E`.
- No existing file was modified, so no pre-modification backup was required. This report and its external checksum are the only new task artifacts. The checksum is written separately after report creation.

## Targeted Technical Review

- Installed Platform Tools metadata reports version `37.0.3`. Local binary-string inspection found server-autostart, server-version-mismatch/killing, and `host:kill` strings, but found no obvious `ADB_NO_AUTO_START` or `--no-auto-start` string. String absence does not prove that no option exists.
- The inspected [Android ADB client source](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/client/adb_client.cpp) shows that a missing local server can trigger `launch_server` and a version mismatch can trigger server termination followed by restart. The inspected source is the current upstream branch, not verified as the exact source revision of the installed binary; the binary strings corroborate the concern without establishing runtime behavior for every configuration.
- The existing `nativeExecutor` uses `execFile` with `timeout`; Node may terminate the child command on timeout. A server-existence check before invoking that client cannot prevent the server from disappearing or being replaced before the client acts.
- Android's [documented smart-socket protocol](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/dev/protocol.md) supports direct connections to a running server without invoking an ADB client or starting a server. Closing only the caller's socket on timeout would not prove that a remote read stopped. The documented host smart-socket request/status exchange does not itself authenticate which local process owns the peer endpoint.
- Windows exposes TCP endpoint ownership through [GetExtendedTcpTable](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable); the documented `dwOwningPid` is the PID that issued the context bind. It is not, by itself, an authenticated loaded-image identity or an atomic guarantee against all replacement/handle-sharing scenarios. The repository has no reviewed in-process Windows peer-identity binding for the connected socket. The existing watchdog observer checks a supplied process identity but does not bind it to an ADB server socket and itself uses a timeout-enabled child process.
- A reliable candidate would need an explicitly defined trusted-host threat model, a reviewed Windows-native connection-to-process binding, verified owner and process generation, trustworthy loaded-image or equivalent deployment assurance, repeated checks tied to the same established connection, and tests for disconnect/replacement and late replies. Such a design has not been implemented or validated here. Hashing a path alone is insufficient to attest the already-running image.

## Safety Evidence And Limitations

The requested evidence that the corrected transport prevents automatic server startup and process termination is **not available**, because no corrected transport was created. No process was intentionally terminated, no ADB command was executed, no ADB server was contacted, and no device interaction occurred during this task. No live Firebase, PostgreSQL, or payment endpoint was contacted. Existing restrictions were not weakened.

The prior five-minute monotonic session and per-query five-second limits remain in the existing code, but they do not cure the client termination or server-autostart/restart risks. The full live parser gate remains disabled. No compliant runnable compatibility-probe wrapper is available.

## Offline Validation

- Existing mock-only transport suite: **11 passed, 0 failed**, repeated **three times**. These are baseline tests; they do not test a newly corrected direct-server transport and are not evidence of server identity binding or autostart prevention.
- Safe offline regression subset: **196 reported, 191 passed, 5 skipped, 0 failed**. The five skips are the isolated authentication/migration case and four rehearsal PostgreSQL authentication/identity cases. Both enabling environment flags were set to `0`.
- **28 cases were conservatively excluded**, including the previous five safety exclusions. The additional exclusions cover legacy Windows/process-control or credential-launcher harnesses and tests that explicitly exit child processes; they were not represented as passes. This more conservative scope reflects the current prohibition on process termination.
- `npm run lint` passed (`tsc --noEmit`). No separate lint implementation is configured.
- Requested tests for server absence, server replacement, socket disconnect, late protocol responses, and prevention of startup/termination in a corrected transport are **not run**, because such a transport was not implemented. Existing mock tests do cover basic argument allowlisting and timeout decisions but do not establish the missing guarantee.

## Observer Instability

The affected tests are `observer independently rejects a process owned by the wrong account` and `observer rejects an old start boundary, a stale PID and a missing process`. Their original failure messages were not retained. The test helper launches PowerShell with a 20-second timeout, uses the current test process, and the second test computes a 100-millisecond old-process boundary. Concurrent system or CIM resource contention and timing are plausible explanations, but neither is confirmed. The shared run ID is constant, but no shared mutable fixture collision was established.

Both cases previously passed in isolation and in the serial suite, which does not establish a root cause or resolve the instability. No test correction was made without evidence. The legacy observer tests are not on the proposed minimal compatibility-probe path; the instability does not prove an unsafe acceptance, but it does leave process-identity test reliability unresolved and remains relevant to full watchdog verification.

## APK Preservation

Existing APK: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`; size `19,752,062` bytes; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. The package `com.tarawaride.app.offline` was established by the earlier local APK inspection and is bound to this unchanged hash. The APK was not rebuilt or deployed.

## Next Operator Action

Do not run the existing transport or proposed ADB-client wrapper. Provide an independently reviewed Windows socket-to-server identity mechanism or approve further offline design and validation under an explicit trusted-host threat model. A separate operating-procedure authorization would be necessary only if choosing to permit server startup/restart or process termination instead of satisfying the current restrictions; this report does not recommend or grant that change. Any later physical-device probe still requires its own separate, fresh, time-bounded read-only authorization.