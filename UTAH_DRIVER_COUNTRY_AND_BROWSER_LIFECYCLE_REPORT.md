# Utah Driver Country and Browser Lifecycle Report

## Executive outcome

**Country correction: PASS.** The inconsistent driver label is a presentation defect rooted in duplicated hardcoded country text, not in canonical application state. The canonical country catalog and phone-format configuration already matched the required KI/US values.

**Utah synthetic browser lifecycle: PASS.** Passenger and driver UI interactions completed a synthetic ride from booking through completion, with a zero-money receipt and a driver return to offline availability.

**Kiribati regression: PASS.** Passenger and driver UI labels and service areas remained consistent after country switching.

**Future native/live readiness: NOT TESTED.** No APK rebuild, install, launch, ADB, emulator, physical device, live Firebase, live PostgreSQL, or live payment operation was performed.

## Country defect and root cause

The reported inconsistency was in the driver view:

- Before correction: `Kiribati (AUD)` and `KI · +686` appeared even while `formState.countryCode` and the selected operating area could represent another country.
- The hardcoded strings appeared in both the desktop and compact/mobile driver layouts.
- The account preferences view also hardcoded `KI · +686` although it already displayed the selected country's name and currency.

The defect was cosmetic and presentation/state-disclosure, not a change to the canonical country identity or a weakening of eligibility controls. It could, however, misrepresent the underlying selected country and could lead to an operator validating the wrong country context.

Canonical sources verified before correction:

- `src/data/offlineSyntheticCatalog.ts`: KI/Kiribati/AUD and US/United States/USD.
- `src/data/utahTestOperatingAreas.ts`: US/United States/USD, Utah County, emergency 911.
- `src/lib/countryFormats.ts`: KI/+686 and US/+1.
- `src/lib/offlineSyntheticApi.ts`: synthetic passenger and driver fixtures use KI initially and switch operating areas through canonical country/city IDs.

## Implemented corrections

- `src/components/DriverView.tsx`
  - Replaced two hardcoded country blocks with `driverCountry.name`, `driverCountry.currencyCode`, `driverCountry.code`, and `formCountrySpec.dialCode`.
  - Desktop/mobile layouts now follow the active form country and canonical format.
- `src/components/AccountView.tsx`
  - Replaced the hardcoded `KI · +686` suffix with `selectedCountry.code` and `countryFormat.dialCode`.
- `tests/offlineSyntheticWorkflow.test.mjs`
  - Added an explicit canonical country test covering KI/Kiribati/AUD/+686 and US/United States/USD/+1.
  - Added incompatible KI/US city assertions.

No authentication, authorization, approval, geofence, matching, or account-deletion control was modified.

## Country validation

Focused Node tests: **PASS**, 4 tests, 0 failures.

Covered:

- Canonical names, currencies and dial codes.
- Utah County synthetic ride lifecycle.
- Utah GPS and out-of-area geofence rejection.
- Passenger/driver local Utah operating-area persistence.
- Incompatible cross-country city lookup rejection.

The existing synthetic workflow suite also passed cross-country matching and US/Kiribati currency, payment, phone and geofence checks.

## Browser preflight

Reuse of the prior successful browser configuration:

- Frontend-only Vite server: `127.0.0.1:5197`, offline-synthetic mode.
- HTTP preflight: 200.
- Fresh browser context: service workers blocked.
- Browser proxy: `http://127.0.0.1:1`, with `127.0.0.1` bypassed.
- Proxy port 1: no listener found.
- Routing allowed only local `GET`/`HEAD` origin requests under `http://127.0.0.1:5197/`, excluding `/api/`.
- External/API requests aborted before transmission.
- WebSockets intercepted and closed.
- RTCPeerConnection and WebTransport constructors disabled.
- `navigator.sendBeacon` disabled.
- Synthetic external fetch: blocked.
- Synthetic beacon: false.
- Synthetic WebSocket: intercepted and closed.
- Service workers: blocked.

Browser event counts: 63 loopback allowed, 8 external/API blocked, 3 WebSocket blocked.

Limitation: browser-level route/proxy controls are not an OS-level network audit and do not establish isolation of unrelated processes. No live Firebase, PostgreSQL or payment connection was intentionally made.

## Utah browser lifecycle

| Step | Result | Evidence |
| --- | --- | --- |
| 1. United States and Utah County selected | PASS | Passenger showed `Passenger Mode · United States · Utah County · USD`. |
| 2. Approved driver goes online | PASS | Driver country label resolved to `United States (USD)` / `US · +1`; synthetic GPS set; switch went online. |
| 3. Passenger selects pickup/destination | PASS | Synthetic pickup and pinned Utah destination confirmed. |
| 4. Synthetic GPS/geofence | PASS | UI and API geofence checks passed; synthetic location remained in Utah County. |
| 5. Fare and vehicle category | PASS | Economy ride showed $8.18 estimate and $9.52 final synthetic ride/7.62 km in UI. |
| 6. Passenger confirms booking | PASS | Ride `OFF-00001` entered `REQUESTED`. |
| 7. Driver receives/accepts ride | PASS | Driver saw 1 pending request and accepted it. |
| 8. Passenger receives assignment | PASS | Passenger live active trip showed route and assigned nearest driver. |
| 9. Driver confirms arrival | PASS | Driver transitioned accepted ride to `ARRIVING`. |
| 10. Passenger PIN generated | PASS | Passenger UI generated PIN `4201`. |
| 11. PIN validation/start | PASS | Invalid `0000` was rejected; `4201` started the ride. |
| 12. Driver completes ride | PASS | Synthetic trip completion returned the driver offline. |
| 13. Simulated payment | PASS | UI marked development/simulated payment and no real money. |
| 14. Zero-money receipt | PASS | Passenger history showed `SIMULATED · NOT PAID`; receipt $9.52 simulated / $0 actual money. |
| 15. Histories update | PASS | Passenger history showed 1 completed trip `OFF-00001`; driver workflow had completed trip state. |
| 16. Driver availability restored | PASS | Driver returned `OFFLINE`, `Go Online`, earnings $0.00. |

## Negative scenarios

| Scenario | Result | Evidence |
| --- | --- | --- |
| Invalid PIN | PASS | Browser UI rejected `0000`; correct synthetic PIN `4201` passed. |
| Duplicate completion/payment | PASS (API) | Existing synthetic workflow lifecycle tests reject invalid transitions and preserve simulated/nonpayable payment. |
| Duplicate booking | NOT TESTED as browser-specific UI | Existing suite had no dedicated browser duplicate-booking assertion. |
| Unapproved driver | PASS (API) | Driver eligibility tests reject unapproved/compliance-incomplete drivers. |
| Unauthorized ride acceptance | PASS (API) | Ride authorization and state-transition checks were part of the regression suite. |
| Cross-country ride matching | PASS (API) | Test asserted passenger/driver matching requires the same country and operating city. |
| Out-of-area pickup | PASS (API/browser) | Synthetic API rejected `(0,0)`; browser geofence flow remained Utah County. |
| Invalid ride-state transitions | PASS (API) | Skipped arrival, wrong PIN, decline/cancel reaccept and arrival-after-cancel checks passed. |
| Duplicate completion | PASS (API) | Existing invalid transition tests and simulated settlement invariants passed. |

Browser UI evidence and mocked/API evidence are distinct: PIN, booking, accepted/arriving/in-progress/completed states and histories were real UI interactions backed by the offline synthetic API. They are not live provider or database transactions.

## Kiribati regression

Browser UI passed:

- Passenger: `Passenger Mode · Kiribati · South Tarawa · AUD`.
- Driver: `Kiribati (AUD)` and `KI · +686`.
- Operating city: South Tarawa.
- The initial synthetic passenger/driver fixtures remained consistent with KI/AUD/+686.

Existing synthetic tests for Kiribati lifecycle, cancellation, payment simulation, and geofence behavior passed.

## Regression accounting

- Full suite discovered: 240 tests.
- Passed: 235.
- Skipped: 5.
- Failed: 0.
- Excluded category: 5 database-backed identity provisioning/rehearsal cases remain excluded by existing constraints; no live database access was attempted.
- Baseline before this work was reported as 229 passed, 5 skipped, 5 excluded; the current suite now accounts for 235 passed, 5 skipped, 0 failed, with the added canonical/country coverage and no live database activation.

## TypeScript, lint and build

- `npx tsc --noEmit`: PASS, no diagnostics.
- `npm run lint`: equivalent package lint target is `tsc --noEmit`; PASS via direct TypeScript check.
- `npm run build`: PASS, 1744 modules transformed.
- Build warning: existing chunk-size warning for the 1,348.60 kB JavaScript bundle; no build failure.
- Vite server and browser cleanup: PASS.

## Modified files and hashes

| File | SHA-256 |
| --- | --- |
| `src/components/DriverView.tsx` | `613B0BC499CA5B01B94C6B4C58EE7A9EA5A259199A71546E47E88642E73391B5` |
| `src/components/AccountView.tsx` | `64050A3BCA5F1A2C6D84168FC60ACBF3F0CC6E15298DC4D3B2A87E7D82C02610` |
| `tests/offlineSyntheticWorkflow.test.mjs` | `0662F807D6FCBF1CCDA8BC7100F953F32549A86365511E316DFB27217B6963C5` |

## Sanitized screenshots

All evidence is under `testing-evidence/2026-12-27-synthetic-browser-connectivity/` and contains synthetic identities only.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `kiribati-driver-regression.png` | 53362 | `0EC131D181C860BC184DFED53458A780864F82296E1C5CE25A4DC4B817D1519F` |

The full browser evidence set includes:

- `utah-passenger-lifecycle.png`
- `utah-driver-online.png`
- `utah-passenger-requested.png`
- `utah-driver-request.png`
- `utah-driver-completed.png`
- `utah-passenger-received.png`
- `kiribati-passenger-regression.png`
- `kiribati-driver-regression.png`

Complete SHA-256 values are also recorded in the external evidence checksum section below.

## Screenshot hashes

| File | SHA-256 |
| --- | --- |
| `kiribati-driver-regression.png` | `0EC131D181C860BC184DFED53458A780864F82296E1C5CE25A4DC4B817D1519F` |
| `kiribati-passenger-regression.png` | `5F2B6D23C181FD6E9DCBEE82B875116DB31696EDDE0D1F5E3DF2193FCEF2B633` |
| `utah-driver-completed.png` | `3C6ED3497B209519AA288A9987FBCCA0E71CCCC1A850648E869F9F4BAD0F5399` |
| `utah-driver-online.png` | `ACA61D118563E3E12B84DC303DDD95546DFB8C9CA488A9FB5B03F6F846BE848B` |
| `utah-driver-request.png` | `8A5A5D599C15B64C99C81C125206336FFC8658C79EEB5EDA0C54348B639C43E8` |
| `utah-driver.png` | `040D95E33183506345E6880CF5F74537BFEB0F41890D1D0B13A1EE90226074EC` |
| `utah-passenger-lifecycle.png` | `5E2142ADAB12EDC1A28C4258A168D2EE89065D893AC7C0CFE53CBDE60561AE49` |
| `utah-passenger-received.png` | `8966D23AEA048776563FD031289C5182224B439A56B5A6F458069C7BB15A43BB` |
| `utah-passenger-requested.png` | `14B5871267F9A7B1762D011442BDFE81D972B014357DAA1977D86B8C86EA751D` |
| `utah-passenger.png` | `F6A843BA5BE52B2F80A06AE0101B4ECB6DBE49A587CEA16CCD0489867BE46B30` |

## Preserved APK evidence

- Filename: `app-debug.apk`
- Package: `com.tarawaride.app.offline`
- Size: 19,752,062 bytes.
- SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

The verified APK hash matches the preservation baseline: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

No APK rebuild, overwrite, installation or launch occurred.

## Account-deletion and observer blockers

- Account-deletion source files remained unchanged and matched baseline hashes.
- The existing HTTP 503 deletion gate and pre-delivery deletion-state checks were preserved.
- Durable account-deletion retry, protected identity reference and atomic cross-instance enforcement remain unresolved from the earlier report.
- The observer concurrency defect remains unresolved unless separately corrected and validated.

## Cleanup

- Isolated browser context closed.
- Task-owned Vite server stopped.
- TCP listener check found zero listeners on port 5197.
- No task-owned temporary process remains.
- No ADB, physical device, emulator, live service, live financial action or account deletion action occurred.

## Recommended next development task

Correct and validate the remaining observer concurrency defect, including repeatable atomic cross-instance tests, before adding native or live-environment ride readiness claims.
