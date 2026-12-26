# Tarawa Ride Next-Phase Development Report

Date: 2026-12-26

## Executive Status

**Workstream A — Offline mobile development: CONDITIONAL GO**

- Android native shell and permission configuration are present.
- iOS native shell and permission keys are present.
- Android Gradle configuration now has a local SDK path.
- The Android debug build progressed through Java compilation and manifest/resource processing but did not return a verified final APK artifact.
- iOS internal testing remains blocked by Windows symlink limitations and macOS/Xcode requirements.

**Workstream B — Firebase preparation: NO-GO for live operations**

- The Firebase project remains pinned to `phat-gamma-bg33w` in `firebase-applet-config.json`.
- No live credential, browser authentication, database migration or payment operation was executed.
- `liveFirebaseAuthorization=false` remains the effective offline state.

## Cross-Session Synthetic Rehearsal

Verified run:

- Run ID: `37494459-94c8-4cca-bb1f-5e4021b9fd92`
- Owner: `SALUT\tebak`
- Restricted identity: `SALUT\TRRehearsal`
- Process ID: `9288`
- Exit code: `0`
- Payload state: `OFFLINE_SUPERVISOR_COMPLETE`
- Commit state: `COMMITTED`
- Evidence file SHA-256: `BB4D57BB4D341F81C591C3497648FE9873173F2F056B0CE950BD2B278BBEB986`
- Payload SHA-256: `91C1BAC462DEBE457C3B442A844411018F06DF97FF1D58E64616285363A9EBA6`
- Evidence length: 852 bytes
- Live Firebase authorization: `false`

This validates synthetic cross-session process, SID, PID, JSON, exit and evidence persistence. It does not verify Firebase credentials or live authentication.

## Verified Development Progress

### Mobile

- Added free Capacitor dependencies:
  - `@capacitor/core`
  - `@capacitor/cli`
  - `@capacitor/android`
  - `@capacitor/ios`
- Generated Android native project at `android/`.
- Generated iOS native shell at `ios/`.
- Android Manifest permissions were merged:
  - internet/network
  - coarse/fine location
  - camera
  - media/storage image access
  - optional GPS/camera features
- Android cleartext traffic is disabled.
- iOS privacy usage keys were merged:
  - location while in use
  - camera
  - photo library
  - non-exempt encryption declaration
- `android/local.properties` now points to the existing Android SDK.
- Android/Capacitor sync passed.
- Android Java compilation and manifest/resource phases progressed.
- Android final APK generation did not return a verified artifact.
- iOS project shell/XML parsed, but iOS sync failed on Windows due to symlink permissions.

### Passenger and Ride Workflow

- Passenger pickup/destination and payment selection are implemented.
- Ride booking validates:
  - phone number
  - destination confirmation
  - minor/accompanied policy
  - network availability
  - payment compliance
  - server-side fare distance/duration
  - operating country/city and Utah test area
- Server-side ride creation uses database-backed active operating areas.
- It rejects invalid pickup/destination coordinates and invalid service types.
- Utah pickup/destination validation is explicit.
- Development location simulation is restricted to server-approved development mode.
- Development test payment remains a simulated server-side ledger path and cannot create a real wallet settlement.

### Driver Workflow

- Driver availability is server-locked against verification, background check and compliance readiness.
- Going online requires a fresh GPS location inside the active assigned operating area.
- Location freshness expires after 90 seconds.
- Active rides block becoming available again.
- Availability updates are timestamp-ordered to prevent stale updates.
- Driver location updates and active rides use server-side city matching.

### Security

- Same-origin CSRF protection is present for mutating APIs.
- Cookie-authenticated sessions are enforced with origin checks.
- API rate limiting is present for authentication, lookup and payouts.
- WebSocket origin checks accept native Capacitor origins.
- Live Firebase is not enabled in the rehearsal launcher.
- The protected evidence directory remains separate from staging and OneDrive permissions.

## Outstanding Application Defects

### Android

- Android SDK is configured locally, but no verified APK currently exists.
- Signing configuration for Play Store internal testing is not established.
- Release package name and app label need Play Console verification.
- Emulator/device smoke testing is not completed.
- Deep-link and Google Sign-In Android package/hash configuration remain dependent on Firebase approval.

### iOS

- iOS project sync failed on Windows due to symlink permission.
- A macOS/Xcode host is required for native build and archive validation.
- Apple signing team, provisioning profile and bundle capabilities are not established.
- Privacy strings exist, but App Store privacy questionnaire answers remain unresolved.
- Firebase dynamic/browser OAuth behavior must be tested on Safari and standalone Web Clip contexts.

### Web/App Workflow

- Firebase public config still points to `phat-gamma-bg33w`.
- Password/email/phone login is implemented, but Google auth migration is incomplete.
- The app should continue to present explicit old/new project mismatch handling rather than silently switching projects.
- The selected payment method card UI can expose card/Stripe states, but real Stripe remains environment-controlled and should stay disabled for internal testing until separately approved.
- The development payment ledger is safe only while backend development flags and account allowlists remain strict.

### Dependency Security

`npm audit --omit=dev` reports 9 vulnerabilities:

- 5 high
- 4 moderate

Primary groups:

- `@grpc/grpc-js`
- Firebase/Firestore dependency chain
- `drizzle-kit`/esbuild chain
- `websocket-driver`

No forced audit fix was applied because the recommended fix for esbuild/drizzle may introduce breaking changes.

## Test Results

- Full suite: 159 tests, 154 passed, 5 skipped, 0 failed.
- Relevant supervisor/rehearsal suite: 33 passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Android Capacitor sync: passed.
- Android manifest XML: parsed successfully.
- iOS Info.plist XML: parsed successfully.
- Android Gradle debug build: no verified APK; final build stage blocked by prior SDK/path and not yet rerun to confirmed success.
- iOS native sync: blocked by Windows symlink permission under OneDrive.

## Five Skipped Tests

1. Isolated Firebase/PostgreSQL migration suite: requires `RUN_ISOLATED_AUTH_TESTS=1` and a separately authorized test database.
2. Rehearsal database port 5433 test: requires `RUN_REHEARSAL_AUTH_TESTS=1` and restricted database credential access.
3. Rehearsal passenger provisioning test: separate database and credential authorization.
4. Rehearsal existing-account test: separate database and credential authorization.
5. Rehearsal identity-approval test: separate database and credential authorization.

These do not block offline mobile development, but they block rehearsal database and Firebase identity verification.

## Firebase Authentication Blockers

### Keyless Credential Isolation

- Owner ADC is an `authorized_user`, not a dedicated rehearsal service account.
- Effective service-account impersonation remains unverified in the restricted process.
- Dedicated service-account impersonation must remain keyless and short-lived.
- Restricted account access to owner ADC/private keys/database credentials remains to be proven in the live boundary.

### Revocation Verification

- Prior password-sign-in revocation polling was inconclusive.
- Use a fresh disposable user and wait at least 60 seconds after issuance.
- Poll for 60-120 seconds after revocation.
- Separate disable and deletion tests.
- Verify refresh-token exchange rejection and ID-token revocation behavior.

### Migration

- Active public config remains `phat-gamma-bg33w`.
- Target project is `tarawa-ride-web-test`.
- No OAuth authorized-origin change or project cutover occurred.
- Active workspace `.env`, database and owner mapping remain unchanged.

### Minimum Planned IAM

For ordinary rehearsal verification:

- narrow Firebase Auth user lookup/update permissions;
- no project owner role;
- no key creation permission;
- no deletion permission unless separately approved;
- no custom-token signing permission unless custom-token flows are separately approved;
- no broad service-account impersonation grant beyond the exact rehearsal account.

## Android Internal Testing Readiness

**Status: PARTIAL GO**

Ready:

- native shell;
- Capacitor web sync;
- manifest/privacy declarations;
- JBR discovery;
- Android SDK discovery;
- local SDK properties;
- existing free build tools.

Blocked:

- verified final APK;
- signing configuration;
- Google Play app registration;
- internal testing track;
- Play Store device and Firebase package authorization.

## iOS Testing Readiness

**Status: NO-GO**

Blocked:

- macOS/Xcode build host;
- OneDrive Windows symlink resolution;
- Apple developer/team and signing;
- provisioning profile;
- App Store Connect record;
- TestFlight build/upload;
- iOS Google OAuth URL schemes and Safari behavior.

## Firebase Controlled Verification Plan

### Phase 1 — Credential isolation

- Approve a dedicated rehearsal service account.
- Verify owner-to-service-account impersonation.
- Confirm short-lived tokens expire and cannot be reused after cleanup.
- Confirm TRRehearsal cannot access owner ADC/private-key/DB credentials.

### Phase 2 — Public Google sign-in

- Add approved localhost/127.0.0.1 origins.
- Switch the browser app to the target public Firebase config only after explicit approval.
- Test Google sign-in in Chrome/Safari and restricted mobile WebView contexts.
- Verify project audience and issuer.

### Phase 3 — Revocation

- Create a fresh disposable identity.
- Issue a token, wait 60 seconds, revoke refresh tokens and poll.
- Separately test disable and delete operations.
- Preserve only sanitized UID/hash/timestamp evidence.

### Phase 4 — Cutover rollback

- Snapshot active config and database values.
- Preserve a reversible config switch.
- No owner mapping or production identity migration until separate approval.

## Prioritized Next Actions

1. Complete Android SDK/build verification and obtain a signed debug or release candidate.
2. Resolve iOS symlink path and obtain a macOS build host.
3. Run Android emulator smoke tests for GPS, booking, availability and payment ledger.
4. Run Android internal-app distribution only after Play Console setup and signing approval.
5. Resolve dependency vulnerabilities individually, starting with high-severity Firebase/WebSocket dependencies and avoiding breaking major upgrades.
6. Approve dedicated Firebase rehearsal credentials and origins.
7. Execute the conclusive revocation test under live authorization.
8. Perform genuine Google-browser login and account-mapping tests.
9. Then start isolated app startup and database rehearsal only with separate approvals.

## Exact Owner Approval Requirements

Required for Android:

- approval to use an existing signing key or create a test key;
- approval to register the app and create an internal testing track;
- approval to test device permissions and location.

Required for iOS:

- Apple Developer team/role approval;
- bundle identifier and signing approval;
- macOS build host and TestFlight record approval.

Required for Firebase:

- dedicated rehearsal service account;
- exact lookup/update IAM scope;
- explicit impersonation grant;
- OAuth authorized-origin approval;
- disposable test identity;
- explicit live revocation/disable/delete scope;
- owner confirmation for target-project browser configuration.

No database migration or live payment authorization is included.

## GO/NO-GO

**Android:** CONDITIONAL GO for emulator/internal preparation. NO-GO for signed internal distribution until final APK/build and signing are completed.

**iOS:** NO-GO until macOS/Xcode, signing and symlink resolution are available.

**Firebase authentication:** NO-GO for live operations.

**Application development:** GO for offline coding, native shell work, simulator/emulator testing and synthetic rehearsal.
