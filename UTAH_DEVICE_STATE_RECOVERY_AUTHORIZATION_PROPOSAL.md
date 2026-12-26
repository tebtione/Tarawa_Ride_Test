# Utah Device-State Recovery Authorization Proposal

**Status: proposal only. No authorization is granted by this document. No device interaction was performed while preparing it.**

## Objective

Resolve the unknown post-session state of the previously used Android device with the smallest possible, evidence-recorded action. This is a state-recovery task only; it is not a ride test and does not reuse the expired 30-minute authorization.

## Proposed Scope

- Device allowlist: serial `ZD222N3P6S`, expected model Moto G Power 5G 2024. A fresh read-only serial/model/build fingerprint check must match before any action.
- Package allowlist: `com.tarawaride.app.offline` only.
- Historical PID values `9208`, `25310`, and `13096` are reference-only. Do not signal, inspect, or terminate a process by historical PID. Resolve package/process identity afresh during the approved recovery window.
- Preserve app data. No uninstall, clear-data, reinstall, launch, source/build change, or modification to `com.tarawaride.app`.
- Keep the current network/radio state unchanged. Do not restore connectivity, create ADB forwards/reverses, access Firebase/databases, or use real payment services.
- Maximum authorization window: 5 minutes from the recorded start, with a monotonic watchdog and a hard stop. The watchdog may issue one package-scoped force-stop of `com.tarawaride.app.offline` only if this exact action is explicitly approved below and fresh process/package identity has been verified.
- If serial/model identity, package ownership, network isolation, watchdog health, or evidence persistence cannot be verified, stop without a device-changing action and classify the result INCONCLUSIVE or FAIL.

## Proposed Procedure

1. Create a unique run ID; persist approval reference, UTC/monotonic start, 5-minute deadline, device identity, package ID, process identity, and artifact paths before acting.
2. Perform read-only device identity, package-path, exact-package process, and isolation checks. Do not infer identity from a PID alone.
3. If, and only if, the process is freshly verified as belonging to `com.tarawaride.app.offline`, issue the explicitly approved package-scoped force-stop. Do not target `com.tarawaride.app` or any raw historical PID.
4. Verify the synthetic package process is absent; preserve command result, package identity, start/completion UTC and monotonic timestamps, and a final state record. Missing proof is INCONCLUSIVE, never PASS.
5. Recheck that the original package remains present without modifying it, and record that check. Do not launch either application.
6. Stop within the 5-minute hard limit and write a final outcome. If cleanup cannot be verified, report FAIL/INCONCLUSIVE and stop.

## Requested Owner/Operator Authorization

Approval must be provided separately and identify the authorizing person, date/time, exact serial, exact package, and a unique approval reference. Select the action explicitly:

- [ ] Approve read-only state inspection only.
- [ ] Approve read-only inspection plus a package-scoped force-stop of `com.tarawaride.app.offline` if and only if fresh process identity is verified.
- [ ] Do not approve any device action.

Authorizer: ____________________

Approval reference: ____________________

Approved serial: ____________________

Approved package/action: ____________________

Approval timestamp and expiry (maximum 5 minutes): ____________________

## Separate Future Physical Retest Plan

A later ride retest requires a different, fresh authorization after recovery is complete. It must not be inferred from approval for this proposal.

- Create a new run ID and verify the approved serial/model/build; do not reuse historic PIDs or watchdog artifacts.
- Approve one exact synthetic APK SHA-256, size, package, signer, launcher, 25-minute action deadline, and five-minute cleanup reserve before install.
- Verify isolation and begin PID-aware sanitized log capture before launch. All artifacts must be per-run and contain verified device/package/process identities and monotonic deadlines.
- Install/launch only `com.tarawaride.app.offline`, only through the watchdog-gated supervisor, and never clear app data or touch the original package.
- Verify banner/status-bar/safe-area behavior, scroll and keyboard visibility, Utah County, synthetic GPS, catalogued destination, fare, booking confirmation, driver online/acceptance/arrival, PIN-gated start, completion, simulated zero-payment outcome, and passenger/driver history.
- Use no live Firebase, live database, real geolocation fix, or real payment. Any native permission prompt is a separate explicit test decision; do not grant real location access as a side effect of synthetic GPS testing.
- Before the hard deadline, force-stop only the synthetic package, verify its process is absent, verify the original package remains installed and untouched, capture final isolation/log/watchdog state, and write a signed or hashed final evidence manifest.
- If the watchdog, isolation, evidence writer, process identity, or cleanup fails, stop the ride workflow and preserve the failure evidence. Do not extend the action window.
