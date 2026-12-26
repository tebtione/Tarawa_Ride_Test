# Utah County 30-Minute Synthetic Device Retest Plan

## Session Budget

- Interactive testing: 25 minutes
- Automatic cleanup reserve: 5 minutes
- Hard watchdog limit: 30 minutes
- Deadline starts before APK install or first app launch
- An independent Node watchdog uses `process.hrtime.bigint()` and stops `com.tarawaride.app.offline` if the action deadline or hard deadline expires
- Once the action deadline expires, only synthetic force-stop, isolation verification, log cleanup, and evidence verification are allowed
- The original `com.tarawaride.app` package and app data are never terminated or cleared
- New owner approval is required for each session

## Preflight (before interactive deadline)

- Verify serial `ZD222N3P6S`
- Verify approved APK hash and size
- Verify package, launcher, signature and signer compatibility
- Verify original package APK hash is unchanged
- Verify airplane mode, radios, VPN/tethering, active route/network and ADB bridges
- Confirm synthetic auth is disabled and no live backend/payment credential path is enabled
- Start the independent watchdog and wait for a healthy heartbeat
- Preserve the 25-minute action deadline and 30-minute hard deadline records

## Test Sequence

1. 0-3 min: update only `com.tarawaride.app.offline` and launch synthetic package
2. 3-6 min: cold/warm startup, status-bar/banner spacing, 320px/large-font behavior, themes
3. 6-9 min: no unexpected location prompt, Passenger/Account/Activity navigation, back/foreground behavior
4. 9-12 min: Passenger Settings -> United States -> Utah County
5. 12-14 min: search Provo and Orem destinations; select a Utah destination
6. 14-16 min: verify USD fare and Economy/Comfort/XL tiers
7. 16-18 min: submit Utah synthetic ride, switch to Driver, go online in Utah County
8. 18-21 min: accept matching ride, confirm passenger assignment, mark arrival
9. 21-23 min: reject wrong PIN, verify correct PIN, start trip
10. 23-25 min: simulate route, complete trip, simulated payment, non-payable earnings, passenger/driver history

## Negative Checks, if Time Remains

- Driver offline rejection
- Wrong PIN remains in ARRIVING
- Duplicate completion remains blocked
- Payout action remains disabled
- No live auth/payment/database operation

## Cleanup

- Force-stop only `com.tarawaride.app.offline`
- Verify no synthetic process remains
- Verify both packages remain installed
- Verify original package is unchanged
- Verify no active network route, VPN agent, tether upstream or ADB bridge
- Preserve screenshots/XML/logs outside the app package data directories
- Update report with exact start/deadline/stop timestamps

## Stop Conditions

- Deadline reached
- Watchdog heartbeat unavailable or stale
- Network isolation lost
- APK hash/signer mismatch
- Original package is touched
- Live auth/payment/database behavior becomes possible
- Unexpected location prompt appears
- Any fatal app crash or ANR

Only synthetic cleanup actions and read-only evidence checks remain authorized after stop.
