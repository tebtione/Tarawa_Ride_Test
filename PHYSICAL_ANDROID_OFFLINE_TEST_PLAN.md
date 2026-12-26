# Physical Android Offline Test Plan

Date: 2026-12-26

## Status

**Preparation GO. Installation or launch is NO-GO until separate owner approval.**

The installed package has already been compared with the local verified APK. It matches exactly. No application data was cleared, no package was changed and no app launch occurred during preparation.

## Phase A: Installed Package Verification

### Device

- ADB serial: `ZD222N3P6S`
- Model: `moto g power 5G - 2024`
- Android release: `15`
- API level: `35`
- ADB state: `device`

### Installed Package

- package: `com.tarawaride.app`
- versionName: `1.0`
- versionCode: `1`
- minSdk: `26`
- targetSdk: `37`
- apkSigningVersion: `2`
- first/last update: `2026-12-25 20:28:07`
- package path: `/data/app/.../com.tarawaride.app.../base.apk`
- flags: debuggable, has code, clear-user-data allowed, backup allowed

### Local and Installed APK Comparison

- local size: `17,652,592` bytes
- installed size: `17,652,592` bytes
- local SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- installed SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- result: exact byte match
- installed signer: Android Debug
- signer SHA-256: `B45B835277FDECD1889065F6AFC6F9CA4354110BB1BB01D25362B5586E17D68`
- result: package identity and signing match the latest verified build

The temporary pulled installed APK was removed after comparison.

## Phase B: Startup Safety

### Automatic Startup Behavior

The app initializes Firebase Auth at startup and performs:

- `getRedirectResult(auth)` for pending browser OAuth redirect;
- `onAuthStateChanged(auth, ...)` session restoration;
- `getIdToken()` if a Firebase user is restored;
- `/api/me` and related `/api/...` refresh calls through the auth wrapper;
- service-worker registration when the webview loads and service-worker support exists;
- public catalog or available-driver requests after app state loads.

The APK is local-bundle only. The packaged Capacitor configuration has no remote `server.url`; native Android uses HTTPS scheme and cleartext is false.

The embedded public Firebase project is `phat-gamma-bg33w`. This is old-project configuration and must not be treated as migration approval.

No live sign-in popup or redirect is initiated by the APK installer. However, startup may contact Firebase/Auth or relative backend endpoints. For that reason, no launch is approved until the owner separately approves offline-only startup.

### Fail-Closed Offline Configuration

No new APK is required for UI-only testing if the backend is unavailable and development/simulation flags remain off. A future offline APK should:

- preserve the same package and version;
- preserve old Firebase public config but disable Google sign-in UI or sign-in handlers for offline test mode;
- disable `/api/rides` live dispatch;
- enable only development GPS simulation and test-ledger flags in an isolated environment;
- never contain live Stripe keys or live Firebase credentials;
- record a new SHA-256 and renewed approval.

## Phase C: Physical Testing

### Pre-Launch Commands

Run in a normal owner PowerShell 7 terminal:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'

& $adb devices -l
& $adb -s $serial get-state
& $adb -s $serial shell dumpsys package com.tarawaride.app |
    Select-String 'versionName|versionCode|targetSdk|firstInstallTime|lastUpdateTime|apkSigningVersion'

& $adb -s $serial shell pm path com.tarawaride.app
```

Stop if the state is not `device`, the package is absent or the APK identity is not confirmed.

### Approved Install/Launch Sequence

Installation and launch require separate owner approval.

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'
$apk = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk'

& $adb -s $serial install -r $apk
& $adb -s $serial shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1
```

Do not run this until an isolated backend/simulation mode is approved.

### Startup and Crash Detection

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'

& $adb -s $serial logcat -c
& $adb -s $serial shell am force-stop com.tarawaride.app
& $adb -s $serial logcat -d -v threadtime AndroidRuntime:E *:S |
    ForEach-Object {
        $_ -replace '(?i)(idToken|accessToken|refreshToken|cookie|password|email|phone|cardNumber|payment)[^\s]*', '<REDACTED>'
    }
```

For live capture:

```powershell
$log = 'C:\Users\tebak\OneDrive\Desktop\tarawa-device-logcat.txt'
& $adb -s $serial logcat -c
& $adb -s $serial shell am force-stop com.tarawaride.app
& $adb -s $serial shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1
& $adb -s $serial logcat -v threadtime com.tarawaride.app:D AndroidRuntime:E *:S |
    ForEach-Object {
        $_ -replace '(?i)(idToken|accessToken|refreshToken|cookie|password|email|phone|cardNumber|payment)[^\s]*', '<REDACTED>'
    } | Tee-Object -FilePath $log
```

Stop redacted log capture if live Firebase, credential or payment traffic appears.

### UI Smoke Checklist

- splash and first-run layout
- portrait and landscape layout
- Android back-button behavior
- app pause/resume and foreground/background behavior
- login screen layout only
- no Google sign-in activation
- passenger city selection: South Tarawa, Betio, Bikenibeu/Bonriki
- Utah County synthetic UI only if explicitly enabled
- pickup/destination pin selection
- development GPS simulation
- location permission allow/deny
- camera permission allow/deny
- offline ride workflow with no network dispatch
- minor/accompanied policy UI
- development test-ledger UI only
- no real card entry or Stripe confirmation
- driver register/profile UI
- synthetic approved/rejected/online/offline states
- chat/rate/cancel UI using synthetic ride records
- app restart after process death
- permission denial recovery

Features requiring an authorized backend:

- real ride dispatch
- live driver matching
- database-backed city/profile state
- live WebSocket updates
- real payment and refund operations
- live Firebase session provisioning
- account deletion/migration

## Isolated Backend Plan

For future device functional testing:

- use a separate local or isolated rehearsal backend;
- expose it over explicitly approved HTTPS;
- use port 3001 only if intentionally approved and isolated;
- use port 5433 and `tarawa_ride_rehearsal_test` only;
- use test-suffixed database and synthetic accounts;
- keep Stripe live keys absent;
- keep development test ledger enabled only for allowlisted test accounts;
- keep Firebase public config on the old project until migration approval;
- keep liveFirebaseAuthorization=false.

Do not connect the APK to the production database or old Firebase project for live mutation testing.

## Remaining Release Blockers

### Dependencies

- remaining four moderate esbuild/Drizzle legacy-chain findings;
- `npm audit fix --force` would install a breaking Drizzle downgrade;
- no forced fix is recommended.

### Android

- signed release keystore and upload key not created;
- Play Console app record absent;
- Google Play Data Safety incomplete;
- privacy policy and account-deletion support unresolved;
- Play target SDK policy requires final store verification;
- Android production signing differs from the current debug certificate.

### iOS

- macOS/Xcode not available in the current Windows environment;
- iOS symlink sync remains blocked without weakening Windows filesystem security;
- Apple signing and TestFlight are unresolved.

### Firebase

- target project is `tarawa-ride-web-test`;
- active public config remains `phat-gamma-bg33w`;
- keyless credential isolation and token delivery remain unverified;
- OAuth origins remain unchanged;
- live revocation propagation remains unresolved;
- Google browser sign-in and owner mapping remain unperformed.

## GO/NO-GO

**GO:** read-only package inspection, signature comparison, offline UI smoke preparation and synthetic local test planning.

**NO-GO:** APK installation or launch until the user separately approves the physical test session.

**NO-GO:** live Firebase, live credential, browser authentication, database mutation, identity migration or real payment operations.
