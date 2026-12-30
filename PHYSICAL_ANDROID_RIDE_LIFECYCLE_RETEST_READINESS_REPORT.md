# Physical Android Ride Lifecycle Retest Readiness Report

## Status

Read-only review complete. A focused, operator-assisted C574 retest is technically supported by existing source and can test the complete synthetic lifecycle. No source remediation or rebuild is currently evidenced as necessary.

The last completed physical action was a stable cold restart, not a ride request or cancellation. The previous session ended after two permitted launches and two force-stops.

## Previous Evidence

- Previous report: `CONTROLLED_PHYSICAL_ANDROID_SYNTHETIC_VALIDATION_REPORT.md`
- Previous report SHA-256: `6D4BCAB653174BAEE00A0E3CECB5A06F4F05E600FF53C05B67B04D68B5813B8E`
- APK: C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803
- Device: Moto G power 5G (2024), Android 15/API 35, serial ZD222N3P6S
- Completed integrated result: 400 passed, 0 failed, 0 skipped

## Completed Device Actions

Confirmed:

- C574 was data-preservingly updated once and installed with the exact C574 hash.
- The synthetic app launched twice cold.
- The synthetic app was force-stopped twice.
- Both launches completed successfully in 1156 ms and 859 ms.
- Startup, restart, synthetic banner, Utah market, USD fare, map and bottom navigation rendered.
- Synthetic GPS/pickup and destination/fare UI worked.
- Economy fare was displayed as $8.18 including a $0.58 fee.
- Status icons and native separation were visible during startup and restart.
- Airplane mode, Wi-Fi, mobile data and Bluetooth remained isolated.
- No live Firebase, account, payment or location prompt appeared.
- The original app remained installed and the synthetic app was stopped after cleanup.

## Why Ride Request Testing Was Incomplete

The last session did not reach a confirmed ride request.

Confirmed reasons:

1. The adult/safety checkbox remained unchecked in screenshots `09-safety-confirmed.png` and `10-safety-confirmed-recheck.png`.
2. The application source rejects booking unless `adultAccompaniedConfirmed` is true.
3. The coordinate taps in the previous automated session did not change the React checkbox state.
4. The ride request button remained below the visible confirmation area and was not reliably targeted.
5. No synthetic ride was created, so no active ride, cancellation control or audit event existed.
6. The session ended at the existing operation limits, not because of a confirmed application crash or validation exception.

No ride request was successfully confirmed. It is not possible to prove whether a failed `/api/rides` POST was attempted because retained evidence contains no application request log or ride-state record. The absence of a ride state establishes that no successful request occurred.

No confirmed application defect is established by the checkbox failure. The evidence is consistent with automation coordinate/scroll limitations. The safety control itself is visible and implemented as a real React checkbox.

## Synthetic Ride Prerequisites

Source and existing tests establish these prerequisites:

### Passenger

- Synthetic passenger profile is available in the offline app.
- Select United States/Utah County when testing Utah.
- Enable Utah synthetic GPS/pickup.
- Select a valid synthetic destination inside the Utah County city area.
- Enter the passenger phone in the country-specific accepted format.
- Select Economy or another synthetic category.
- Check the adult/accompanied passenger checkbox.
- Keep synthetic payment mode in `Synthetic Test Payment`.
- Request the ride through the visible button.

The ride API additionally requires:

- No existing active passenger ride.
- `adultAccompaniedConfirmed === true`.
- Supported country, city and vehicle category.
- Pickup/destination coordinates inside the selected service area.
- Positive distance and duration.

### Driver

- Switch to Driver Mode.
- Use the same country and city as the passenger: US and Utah County for this retest.
- Go online.
- Confirm the synthetic driver location is inside the service area.
- Confirm the open request appears.
- Accept the request once.
- Advance through `accepted -> arriving -> in_progress -> completed`.
- Enter the synthetic pickup PIN only when advancing to `in_progress`.
- Complete the trip without real payment or wallet credit.

## Cancellation Persistence and Audit Evidence

C574 contains an existing read-only diagnostics component in Activity:

- “Offline synthetic cancellation audit diagnostics.”
- “Read persisted audit records.”

It displays:

- Storage status.
- Persisted cancellation event count.
- Invalid event count.
- Duplicate event count.
- Cancelled ride count.
- Ride ID and ride code.
- Ride status.
- Cancellation timestamp.
- Event ID.
- Event type.
- Event status.
- Occurred-at timestamp.
- Actor role.
- Verification status.

The synthetic implementation creates:

- Ride ID: positive integer.
- Ride code: `OFF-00001`, `OFF-00002`, etc.
- Event ID: `cancellation-<rideId>`.
- Event type: `ride.cancelled`.
- Occurred-at timestamp equal to the ride's `cancelledAt` value.
- Exactly one event per ride.

Cancellation is allowed while a ride is `requested`, `accepted` or `arriving`. In-progress rides cannot use the passenger cancellation transition in the current implementation.

A future retest can capture diagnostics before app restart and after restart, without ADB storage access or source changes:

1. Open Activity.
2. Expand offline cancellation audit diagnostics.
3. Record persisted event count and full ride/event values.
4. Force-stop once.
5. Relaunch once.
6. Return to Activity and diagnostics.
7. Require the same ride ID/code/event ID/timestamp/count and no duplicate record.

The diagnostic is sufficient for read-only audit evidence. It does not verify the PIN, real financial ledger or device storage internals beyond the application's synthetic persisted state.

## UI Requirement Classification

| Requirement | Classification | Evidence |
|---|---|---|
| Pickup address clipping | INCONCLUSIVE | Utah text was visible, but the prior session did not perform a complete text-layout stress check |
| Sticky header overlap | INCONCLUSIVE | Fare view remained readable; broad scroll recovery was not tested |
| Status-bar icon visibility | PASS during this C574 session | Startup and restart screenshots showed visible status separation |
| Native safe-area handling | PASS at startup/restart | No content crossed the status area |
| Navigation reset | PASS | Second cold launch returned to startup/Home state |
| Passenger status transitions | NOT TESTED | No requested ride was created |
| Driver status transitions | NOT TESTED | No open request or acceptance occurred |
| Route-progress consistency | NOT TESTED | No active ride was established |
| Kiribati region | NOT TESTED | Region selector did not expose a verified Kiribati option on the available pass |
| South Tarawa | NOT TESTED | No location selection occurred |
| Betio | NOT TESTED | No location selection occurred |
| AUD currency | NOT TESTED | No Kiribati selection occurred |
| KI country designation | NOT TESTED | No Kiribati selection occurred |
| +686 telephone code | NOT TESTED | No Kiribati phone validation occurred |
| SIMULATED/NOT PAID | PASS | Fare view and synthetic payment wording were observed |
| Synthetic wallet unchanged | NOT TESTED | No ride acceptance or cancellation changed the synthetic wallet |

## Exact Operator-Assisted Retest Plan

### Precondition

- Keep the Moto G in Airplane mode with Wi-Fi, mobile data, Bluetooth and USB tethering disabled.
- C574 is already installed; do not reinstall unless the operator sees an integrity mismatch.
- Preserve existing synthetic app data.
- Use one operator-assisted cold launch and at most one restart.
- Do not manually use real GPS, real card data or real account credentials.

### Phase 1: Passenger Ride Request

1. Launch C574 once.
2. Confirm the app displays the synthetic banner, Passenger mode and United States/Utah County.
3. Open the passenger fare screen.
4. Choose Utah County synthetic GPS.
5. Select a valid synthetic pickup and destination.
6. Verify the pickup text remains readable and not clipped.
7. Confirm a USD fare and `No Real Money` wording are visible.
8. Scroll until the adult confirmation checkbox is fully visible.
9. Tap the checkbox itself, not adjacent text, and verify it becomes checked.
10. Verify the minor/young-rider warning clears.
11. Tap `Request Ride` once.
12. Stop and record if a validation alert appears.
13. Expected state: `Synthetic ride requested`, ride status `requested`, ride code visible, and no real payment.

### Phase 2: Driver Acceptance

14. Switch to Driver Mode.
15. Confirm US/Utah County and synthetic GPS location.
16. Tap `Go Online`.
17. Confirm the passenger request appears.
18. Tap `Accept Ride` once.
19. Expected state: passenger `accepted`, driver trip `accepted`, no wallet credit due to synthetic mode.

### Phase 3: Status and Cancellation

If testing cancellation:

20. At `requested` or `accepted`, return to Passenger Mode.
21. Tap `Cancel Ride Request` if it remains available.
22. Confirm visible cancellation confirmation.
23. Open Activity and expand cancellation audit diagnostics.
24. Record ride ID, ride code, event ID, timestamp and count.

If testing full lifecycle instead:

20. On the driver, tap `Mark Arrived at Pickup`.
21. Enter the synthetic PIN only, never a real PIN.
22. On passenger/driver, confirm `in_progress`.
23. Use `Simulate Drive`/`Complete Trip` controls.
24. Confirm passenger completed receipt and driver trip completed.
25. Confirm no simulated wallet credit or real payment.

### Phase 4: Restart Durability

26. Force-stop the synthetic app once.
27. Relaunch once.
28. Open Activity and cancellation diagnostics.
29. Compare ride ID, event ID, timestamp and count exactly.
30. Require no duplicate event and no changed wallet or financial state.

### Phase 5: Kiribati Regression

31. Open country/operating-area settings.
32. Select Kiribati.
33. Select South Tarawa or Betio.
34. Verify KI, AUD, +686 and pickup layout.
35. Stop before creating a real or live ride.

## Evidence Capture

Record only:

- Before/after screenshots of region, fare, safety checkbox, request, acceptance, cancellation and Activity diagnostics.
- Visible ride ID/code.
- Visible event ID/timestamp/count.
- Driver state and wallet balance.
- Network settings.
- Startup and force-stop times.

Do not capture account contact fields, real phone values, PIN values or payment details.

## Stop Conditions

Stop immediately for:

- Any live Firebase or network-dependent operation.
- Any real card, account or payment prompt.
- A ride request API error unrelated to synthetic mode.
- Checkbox not responding to direct UI taps.
- Unexpected package modification or data loss.
- Duplicate or missing cancellation event.
- Unexpected wallet or financial change.
- Any application crash or repeated process instability.
- Any evidence field that could expose personal data.

## Operation Limits

Recommended minimum safe limits:

- One integrity check.
- One data-preserving update only if C574 is missing or mismatched.
- One cold launch.
- One force-stop.
- One restart.
- No third launch.
- No more than one cancellation attempt.
- No more than one complete synthetic ride and no repeated ride.
- One set of sanitized screenshots.

## Remediation and Rebuild Decisions

- Source remediation: NOT EVIDENCED for ride lifecycle implementation.
- Android rebuild: NOT REQUIRED for C574, based on the source/asset comparison.
- C574 no-rebuild baseline remains valid.
- Source change would be justified only if direct manual testing proves the safety checkbox or selected region control is defective.
- A rebuild would be justified only after any separately approved source remediation.

## GO/NO-GO Recommendations

| Area | Recommendation |
|---|---|
| Next physical ride-lifecycle retest | GO for operator-assisted manual testing; C574 is installed and exact |
| C574 integrity | GO |
| Source remediation before retest | NO-GO: no demonstrated source defect |
| Android rebuild before retest | NO-GO: C574 matches current packaged assets |
| Utah ride cancellation durability | GO to test, but no live or real financial operation |
| Kiribati retest | GO for UI verification only; not yet verified |
| Publication readiness | NO-GO |

## Remaining Risks

- The previous session used automation coordinate taps rather than direct UI control activation.
- The exact ride POST outcome is unavailable.
- A real application bug remains possible if the checkbox is visually checked but state does not update in manual testing.
- Cancellation persistence is source-supported but not physically verified.
- Kiribati selector behavior is inconsistent or not exposed in the historical C574 UI pass.
- No current physical evidence proves route-progress or wallet preservation across a complete ride.
