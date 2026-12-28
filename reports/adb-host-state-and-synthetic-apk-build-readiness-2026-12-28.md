# ADB Host-State Investigation and Synthetic APK Build Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Scope:** Read-only Windows process, socket, report, project, asset, APK, and protected-resource inspection. No ADB executable or command was run. No source was changed, APK was built, process was stopped, database was modified, or device/emulator was accessed.

## 1. Executive conclusion

The one observed `adb.exe` is a valid Google-signed Android SDK Platform-Tools 37.0.3 server at the expected SDK path. Its command line is the standard `fork-server server` form, and its only listener is loopback TCP `127.0.0.1:5037`. Its parent process (PID 6108) no longer exists, so the exact launcher and launch purpose cannot be established. The evidence is **consistent with an ordinary background ADB server**, but does not establish whether a physical device is connected or whether a particular development tool started it.

No evidence of an unfinished host-side device command, active project runner, or conflicting runner lock was found. The ADB server does not block the offline Gradle `assembleDebug` task: the separate offline Android project has no custom ADB/install task in the reviewed build files, and `assembleDebug` is a host-side package build rather than a device-install task.

**Recommendations:**

- **ADB shutdown: NO-GO / unnecessary.** Do not terminate the server. It is not required for an offline APK build, and the current authorization does not permit process termination.
- **One offline synthetic APK build: NO-GO at this time.** The default Gradle output is the current approved APK itself, and no protected copy of its exact current hash was found. Obtain separate authorization to preserve and verify that APK before a build, or approve another explicitly non-overwriting output plan.
- **Physical-device testing: NO-GO.** No device-state query was authorized or performed; current physical-device connection state remains unknown. Obtain separate authorization for a device preflight and test.

## 2. Reference report verification

| Report | Supplied SHA-256 | Current local verification |
|---|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Original report and sidecar are not present in the current repository `reports` directory. The supplied digest is recorded in prior project reports, but could not be freshly checked here. |
| Physical Android UI and Cancellation Audit Root-Cause Investigation | `3FE3C55C0FC406478A6654ACADA6D88EFD07044D576EE7B4240FA602391FDCF9` | Report and sidecar both match. |
| Navigation Scroll and Cancellation Audit Remediation Readiness | `0D6DBAFCA2DC1B0EBE07CB4FC31E63EE1AA07E87FEE079557B7720B37D8D7497` | Report and sidecar both match. |
| Latest Controlled Physical Android Synthetic Retest | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` | Report and sidecar both match. |
| Synthetic Android Defect Remediation and Offline APK Readiness | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` | Report and sidecar both match. |
| Initial Controlled Physical Android Synthetic Testing and Readiness | `1388860BBCEE8115D4AEA3E0DD0BF2C69D88D95B4E9808564E02F7D5F3228813` | Original report and sidecar are not present in the current repository `reports` directory. The latest retest report records that it was verified before that test; no fresh local check was possible. |

PowerShell SHA-256 results and the first hash token in each available `.sha256` sidecar matched exactly for the root-cause, remediation, latest-retest, and synthetic APK readiness reports.

## 3. Workspace and host preflight

- Repository root is the expected workspace and the current branch is `main`.
- Before creating this report, Git status showed the previously authorized navigation/cancellation source and test changes: `src/App.tsx`, `src/components/ActivityView.tsx`, `src/components/PassengerView.tsx`, `src/lib/offlineSyntheticApi.ts`, `src/types/domain.ts`, `tests/androidSyntheticLayout.test.mjs`, `tests/offlineSyntheticWorkflow.test.mjs`, and new `src/lib/topLevelNavigation.ts`. The earlier remediation reports and sidecars were also untracked. These are pre-existing changes; this read-only investigation made no application-source changes.
- Windows service `postgresql-x64-19` is `Running`, `Automatic`, PID `3768`, matching the previously recorded service state. No service control or database operation occurred.
- Port `5433` has no listening socket.
- No active isolated/integrated runner process matched the project runner command checks. The project `.tarawa-independent-synthetic\runner.lock`, root `runner.lock`, temporary `TarawaRideRegression.lock`, and legacy temporary workspace `runner.lock` were absent.
- Existing historical temporary directories were left untouched. No new evidence directory, lock, or temporary artifact was created by this investigation.

## 4. ADB process inventory and identity

| Field | Observation |
|---|---|
| Process count | One `adb.exe` |
| PID / parent PID | `10448` / `6108` |
| Owner | `SALUT\tebak` |
| Process creation time | 2026-12-28 07:55:35 (local host time) |
| Executable | `C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe` |
| SHA-256 | `BAE5CE98846B19CAA74A34900850CAA8B21D01976932B2AD83BAEB5DE5651AEE` |
| Authenticode | Valid; signer is Google LLC |
| SDK package version | `Pkg.Revision=37.0.3` from the adjacent `source.properties` |
| Windows file-version field | Blank |
| Command line | `adb -L tcp:5037 fork-server server --reply-fd 620` |
| Parent process | PID `6108` is no longer present; parent name/path cannot be recovered from current process state. |

The executable resides in the expected user Android SDK `platform-tools` directory, has a valid Google signature, and the process arguments identify the normal ADB fork-server server. Those facts strongly establish the executable identity and server role. They do not establish which client originally started it.

## 5. TCP and process-state findings

- ADB owns a listening socket on `127.0.0.1:5037`; it is not listening on a non-loopback interface.
- No TCP connection with local or remote port `5037` was present during inspection.
- ADB also owned an established loopback socket pair on ports `54105` and `54106`, plus a bound socket. No non-loopback remote endpoint was observed.
- These host socket observations are not an ADB device query. They do not prove that no physical device is attached, and the physical-device connection state is **unknown**.
- The process command line is the ADB server itself, not an `adb install`, `shell`, or other foreground client operation. No project runner, watchdog, or supervised ADB command was found active.

## 6. Existing retest evidence reconciliation

The latest physical retest report states that the synthetic app was force-stopped once at cleanup, left installed, and that ADB 37.0.3 was available. Its retained evidence includes `launch-output.txt`, created at 09:12:02, sanitized screenshots from 09:12:08 through 09:35:02, and sanitized diagnostic logs at 09:37:06 on 2026-12-28. The observed ADB server was created earlier that morning at 07:55:35, so its existence is temporally consistent with a pre-existing, long-lived server that could have supported the reported test.

The report and retained sanitized logs contain no `adb kill-server` or ADB-server shutdown record. They document force-stopping the synthetic app, not stopping the host ADB server, and do not state that server shutdown was required. The server's creation time and standard command line are consistent with an ordinary background server; its exact origin remains inconclusive because its parent process exited. Nothing in the available evidence establishes a still-running device operation.

## 7. Offline APK build safety review

### Workflow and ADB independence

- `android-offline` is a separate Gradle project, with `:app` included by `settings.gradle` and the Capacitor Android module included by `capacitor.settings.gradle`.
- `android-offline\app\build.gradle` applies the Android application plugin and has no custom ADB or install invocation. The reviewed offline Gradle files contain no custom `adb` execution.
- The host-side packaging target is `:app:assembleDebug` using the existing `android-offline\gradlew.bat` wrapper. `assembleDebug` does not install or launch the application; device installation and connected-device test targets are distinct tasks and are not part of this target.
- The npm script `build:android-offline` performs the offline Vite build and stages web assets; it does not package an APK. The Gradle assemble target is the packaging step.
- Therefore, an idle ADB server is **not a prerequisite or blocker** for a host-only offline APK build. No reason to stop ADB was identified.

### Inputs and offline isolation

- The existing `dist` tree and `android-offline\app\src\main\assets\public` each contain 30 files, and their relative paths and SHA-256 hashes match exactly. This verifies that the staged public assets match the current generated web assets without rebuilding them.
- No `fonts.googleapis.com` or `fonts.gstatic.com` reference was found in the staged assets.
- The staging script rejects remote asset references, requires the offline synthetic package identity and local entrypoints, checks Firebase config values against the emitted bundle, and rejects live Maps or Capacitor server configuration in offline web assets.
- `android-offline\app\google-services.json` is absent. The app Gradle file only conditionally applies the Google Services plugin when that file is present and nonempty.
- The existing merged debug manifest has no `INTERNET`, `ACCESS_NETWORK_STATE`, coarse-location, or fine-location permission. The offline source manifest declares camera/media permissions only. No manifest or permission change was made.
- The Firebase applet config fingerprint remains `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`. It was fingerprinted only; its contents were not included in this report.

### Artifact overwrite and preservation blocker

The default debug output is `android-offline\app\build\outputs\apk\debug\app-debug.apk`, which is the currently approved synthetic APK. Its current size is `18,055,765` bytes and SHA-256 is `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`.

No protected backup of that exact APK hash was found. The existing project backup `protected-backups\2026-12-28-synthetic-android-remediation\previous-app-debug.apk` is hash `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`; the session backup APK is hash `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD`. Neither is a copy of the current `E857...` artifact. A normal assemble would replace the current output, so the build must wait until a separately authorized preservation or non-overwrite plan is in place.

## 8. Protected-resource integrity

| Resource | Current read-only result |
|---|---|
| Offline synthetic APK | `18,055,765` bytes; SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4` (unchanged; no build run) |
| Production/reference APK | `android\app\build\outputs\apk\debug\app-debug.apk`, `17,652,592` bytes; SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` |
| Offline `MainActivity.java` | SHA-256 `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE` |
| Offline Capacitor config | SHA-256 `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7` |
| Production Capacitor config | SHA-256 `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C` |
| `.env` / `.env.example` | SHA-256 `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` / `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` |
| Firebase applet configuration | SHA-256 `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` |
| PostgreSQL / port | Service remains `Running`, `Automatic`, PID `3768`; port `5433` has no listener. |

No source was modified during this investigation. No APK was rebuilt, no ADB command was executed, no process was terminated, no physical device or emulator was accessed, no integrated rehearsal or database operation occurred, and no Firebase/live-service, payment, deployment, or financial operation was performed.

## 9. Recommendations, operator actions, and limitations

| Action | Recommendation | Reason / prerequisite |
|---|---|---|
| Controlled ADB shutdown | **NO-GO; not needed** | Offline `assembleDebug` does not use ADB. Current authorization prohibits termination; leave the server untouched. |
| One corrected offline synthetic APK build | **NO-GO now; request separate authorization** | Preserve the exact current `E857...` APK in a protected copy and verify that copy before invoking Gradle, or approve a non-overwriting output plan. Then run only the offline host-side assemble task. |
| Further physical-device testing | **NO-GO** | Current device connection state is unknown and no ADB/device query was authorized. Obtain separate device-preflight and test authorization. |

Remaining uncertainties are the identity/purpose of the exited parent process, the original client that started the ADB server, and whether a physical device is presently connected. None can be resolved without additional authorized host or device evidence. The report hashes for the integrated rehearsal and initial controlled physical-testing reports could not be freshly checked because their original files and sidecars are absent from the current `reports` directory.

**Final readiness decision:** the ADB process is consistent with a legitimate SDK background server and does not block a host-only offline build. The build remains **NO-GO under the current authorization** because the normal output would overwrite the only current approved APK, which has no exact protected backup. Physical-device testing also remains **NO-GO**.
