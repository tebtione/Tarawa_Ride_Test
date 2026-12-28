# Runner Lock Collision Remediation and Readiness Report

## Status

**Remediation complete. GO to request authorization for one full integrated rehearsal.** This is not authorization to run it; no full integrated rehearsal was performed.

## Verified Preflight

- Workspace: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`
- Git branch/status: `main`, clean at the start of this work.
- Initdb readiness report SHA-256: `905A98BEBE8978B5531D3306A662317E82F544CE4A599A831F21AE9A08E1D930` (verified).
- Final integrated report SHA-256: `C2F66AADE4D824A0F0FB72C3A05368D90627333DDD9348FA0CD02F1197628D6F` (verified against its checksum file).
- Previous integrated run ID: `fbc94cec-45df-4c2d-94e5-7d3bfabb406c`; its retained evidence files were present.
- Port 5433: no listening socket.
- PostgreSQL service `postgresql-x64-19`: running, PID 3768, original data directory `C:\Program Files\PostgreSQL\19\data`; its PostgreSQL listener is on 5432 (PID 4668). No PostgreSQL service or process was modified.
- No integrated runner/rehearsal process was detected. The integrated runner lock `.tarawa-independent-synthetic\runner.lock` and default OS-temp runner lock were absent.
- Referenced existing APK `android-offline\app\build\outputs\apk\debug\app-debug.apk`: SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- All 16 APKs in the workspace were hashed before and after; their hashes were unchanged. No APK was rebuilt, installed, or deployed.
- SHA-256 checks of `.env`, `.env.example`, `.env.offline-synthetic`, and `firebase-applet-config.json` matched before and after. No environment variable or credential was read or modified.

## Confirmed Root Cause

The sole failed test was `owned cleanup failure preserves evidence and permits only verified workspace removal` in `tests/evidenceRetention.unit.test.mjs`. Retained structured evidence records an `EEXIST` at the test's `acquireRunnerLock` call: `mkdir` targeted `.tarawa-independent-synthetic\runner.lock`, already held by the integrated runner. The stack identifies `tests/evidenceRetention.unit.test.mjs:187` and `scripts/run-isolated-regression.mjs:694`.

The runner resolves its run workspace under the repository's `.tarawa-independent-synthetic\<runId>` directory, acquires the shared parent lock `.tarawa-independent-synthetic\runner.lock` before launching the tests, and holds it through owned-resource cleanup. The failed test independently resolved a per-run workspace but then chose its lock with `path.join(path.dirname(workspace), 'runner.lock')`, which collapses back to that same shared parent lock. Its evidence journal already used the unique temporary fixture root; the lock did not.

This is a test-isolation defect, not a defect in the production runner lock's exclusive acquisition or concurrency protection. The integrated test command is serial, so the collision occurs even without parallel test execution or environment-variable inheritance. Related runner-safety tests use a separate OS-temp default lock path and did not cause this failure.

## Remediation

Changed only the evidence-cleanup test's lock path from the parent of the project-scoped workspace to `path.join(evidenceRoot, 'runner.lock')`. `evidenceRoot` is created uniquely with `fs.mkdtemp` for each test fixture and is removed by that fixture after cleanup. The test-owned lock and journal now live under the fixture; the integrated runner's repository-scoped lock is neither opened nor modified by the test.

The production runner and its exclusive lock acquisition, owner record, concurrency rejection, lock lifetime, and cleanup logic were not changed.

## Source Changes and Protected Backup

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `tests/evidenceRetention.unit.test.mjs` | `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753` | `35811E26B4739CAC8368971F8689F8D5CD2838112BEC9672735E7A1594FD5CAB` |

Protected pre-edit backup:

- `protected-backups/2026-12-28-runner-lock-collision/tests_evidenceRetention.unit.test.mjs.before-remediation.bak`
- Backup SHA-256: `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753` (matches original source hash).

No runner implementation, application source, database, Firebase setting, credential, Android device, or APK file was changed.

## Focused Offline Validation

| Validation | Result |
| --- | --- |
| `node --check tests/evidenceRetention.unit.test.mjs` and `node --check scripts/run-isolated-regression.mjs` | Passed; exit 0 |
| `npm run lint` (`tsc --noEmit`) | Passed; exit 0 |
| `node --import tsx --test --test-concurrency=1 tests/evidenceRetention.unit.test.mjs tests/isolatedRunnerSafety.test.mjs` | 51 passed, 0 failed, 0 skipped; exit 0 |
| Full `tests/evidenceRetention.unit.test.mjs` with a synthetic main-runner lock held at `.tarawa-independent-synthetic/runner.lock` | 11 passed, 0 failed, 0 skipped; exit 0 |
| `git diff --check` | Passed; exit 0 |

The parent-lock validation captured the synthetic lock's `owner.json` bytes before running the evidence suite and verified they were byte-identical afterward, with the lock directory still present. The validation process removed that lock only after confirming its own run ID, PID, and executable in the owner record. The test suite's temporary fixture and lock were cleaned by the existing fixture cleanup. No parent lock was removed by the test.

The runner-safety suite includes stale/reused lock rejection, duplicate/concurrent lock rejection, bounded lock cleanup, interrupted execution, owned shutdown, and independent temporary workspace checks. All passed. No test was skipped, deleted, or weakened.

One initial evidence-suite attempt ran concurrently with TypeScript validation and reported 10 passed/1 failed: the existing sanitized-child-evidence test hit its 5-second subprocess timeout under that contention. It did not fail on lock access. The evidence suite then passed 11/11 both in the serial focused run and while the synthetic parent lock was held. The combined serial runner/evidence suite passed 51/51.

No PowerShell source file was changed; PowerShell syntax validation was not applicable.

## Post-Validation Safety Checks

- Port 5433 remained closed; no rehearsal PostgreSQL process or integrated runner remained.
- `.tarawa-independent-synthetic/runner.lock` and the default OS-temp runner lock were absent after validation. The pre-existing `.tarawa-independent-synthetic` parent directory remained empty.
- No test-owned evidence/temp directories from these focused runs remained.
- The original service `postgresql-x64-19` remained `Running` throughout this task with PID 3768 and its original data directory. Its 5432 listener was PID 4668. A prior milestone report records service PID 3924; continuity across that earlier interval is not asserted. This task did not connect to, stop, or modify the service or its databases.
- The referenced APK hash remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`; the full 16-file APK hash inventory also matched its preflight values.
- Hashes of the four environment/Firebase configuration files listed above were unchanged. No Firebase operation, credential access, device operation, build, install, deployment, or publication occurred.
- Git whitespace validation passed. The worktree contains the single test-file modification, this report, and the protected backup.

## Remaining Limitations and Readiness

- A full integrated rehearsal has not been run after the fix. Database startup/shutdown and full-suite readiness therefore remain unverified post-remediation and require the separate authorization specified by the user.
- Related runner-safety tests use the separate default OS-temp lock path `TarawaRideRegression.lock`; it did not overlap the integrated runner lock in this failure. Concurrent independent invocations of those safety tests could still contend on that shared test path; this separate risk was not changed as part of the one-failure remediation.
- The existing 5-second child timeout can be sensitive to heavy concurrent host load, as shown by the one initial transient timeout. The serial reruns passed without changing that timeout.

**Recommendation: GO to request separate authorization for exactly one full integrated rehearsal. Do not execute it until that authorization is granted.** No second or full integrated run was performed under this remediation authorization.
