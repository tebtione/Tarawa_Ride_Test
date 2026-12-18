# Security Summary

A full pre-release security and reliability review was performed across the Tarawa Ride backend (`server.ts`), authentication middleware, payment integration, PostgreSQL database schema, and React frontend components.

## Issues Identified and Fixed

1. **Untrusted Host Header Injection & Outbound Request Risk (High — Fixed)**
   - **Risk:** The public app-URL resolver read untrusted `X-Forwarded-Host` headers directly. An attacker could inject an external domain into downloadable Apple `.mobileconfig` web-clip profiles (`/api/public/ios-profile`) or trigger outbound health checks against arbitrary servers (`/api/public/app-url`).
   - **Fix:** Added a strict host allowlist permitting only configured Tarawa Ride origins (`APP_URL`, `SHARED_APP_URL`, `ALLOWED_ORIGINS`, known Cloud Run deployment hosts, and `*.tarawaride.com`). Untrusted `X-Forwarded-Host` values are ignored and never probed.

2. **Unauthorized Exposure of Live Passenger Ride Locations & Tracking Links (High — Fixed)**
   - **Risk:** Any signed-in passenger—even without a driver profile—could call `GET /api/driver/workspace` and read all open ride requests, including other passengers' pickup/dropoff addresses, GPS coordinates, and private live-tracking `shareToken` values.
   - **Fix:** Restricted `openRequests` in `GET /api/driver/workspace` exclusively to compliant, non-suspended drivers and administrators. Updated ride redaction to strip both `pickupPin` and `shareToken` from driver-facing payloads.

3. **Suspended / Rejected Driver Self-Approval Bypass (High — Fixed)**
   - **Risk:** `PATCH /api/driver/availability` automatically updated `verificationStatus` to `'approved'` when going online without checking whether an administrator had previously suspended or rejected the driver, and ride acceptance did not block suspended drivers.
   - **Fix:** Updated driver compliance checks, availability toggling, and ride acceptance to explicitly block `'suspended'` and `'rejected'` drivers with HTTP `403`.

4. **Ride Status State-Machine Bypass & Duplicate Reward Points Exploit (Medium–High — Fixed)**
   - **Risk:** `POST /api/driver/rides/:id/status` allowed an assigned driver to revert a `completed` ride back to `arriving` and mark it `completed` again, triggering repeated passenger reward point awards.
   - **Fix:** Enforced a strict forward-only state machine (`accepted -> arriving | in_progress`, `arriving -> in_progress`, `in_progress -> completed`), locked `cancelled` and `completed` rides with HTTP `409`, and added an idempotency check preventing duplicate `ride_earned` reward rows for the same ride.

5. **Public Driver Vehicle Photo Content-Type & Sandbox Hardening (Medium — Fixed)**
   - **Risk:** `GET /api/public/driver-vehicle-photo/:driverId` served stored images using the database MIME type without strict raster allowlisting or sandbox headers.
   - **Fix:** Restricted serving strictly to `image/jpeg`, `image/png`, and `image/webp` with `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff`.

6. **Admin Mutation Input Validation, Owner Protection & Clean Deletion Status Codes (Medium — Fixed)**
   - **Risk:** Several admin endpoints lacked enum/numeric bounds checks or `404` responses, suspending a driver did not force them offline on the live map, and `DELETE /api/passenger/payment-methods/:id` returned `200` even when targeting another user's card ID.
   - **Fix:** Added enum/numeric validation, `404` not-found handling, forced offline broadcast when an admin suspends/rejects a driver, prevented downgrading the primary owner role, and updated card deletion to return `404` when no owned record matches.

## Remaining Pre-Production Security Considerations

- **Card Collection & Stripe Elements (Important before live-money launch):** The card-linking modal currently sends raw card numbers and CVV to the app server for Luhn validation (they are never saved to PostgreSQL—only brand, last 4 digits, expiry, and holder name are stored). Card rides currently create a Stripe Test `PaymentIntent` on the server and mark the ride captured without client-side Stripe Elements confirmation. Before accepting real money in production, switch to Stripe Elements / Stripe SetupIntents so raw card numbers never touch the application server and real charges confirm via Stripe webhooks.
- **Transitive Dependency Advisories:** `bun audit` reported 5 transitive advisories inside Firebase SDK (`@grpc/grpc-js`, `websocket-driver`) and dev-only `drizzle-kit` (`esbuild`). Monitor upstream package updates before public launch.
- **Persistent Session Secret:** Ensure `AUTH_SESSION_SECRET` (32+ random characters) is set in production secrets so user sessions stay valid across server restarts.

---

## PoC Verification

All Proof-of-Concept tests were executed live against `http://localhost:3000` before and after the fixes, and all temporary test accounts and records were removed afterward.

| # | Test Scenario | Before Fix | After Fix | Status |
|---|---|---|---|---|
| 1 | `GET /api/public/ios-profile` with `X-Forwarded-Host: evil.example` | Returned `200` with `https://evil.example/` injected into Apple `.mobileconfig` XML | Returned `200` with allowlisted Tarawa Ride origin only (`evil.example` ignored) | **Verified Fixed** |
| 1b | `GET /api/public/app-url` with `X-Forwarded-Host: ais-dev-evil.example` | Reflected `https://evil.example` and attempted outbound check | Returned trusted Tarawa Ride origin (`evil.example` ignored) | **Verified Fixed** |
| 2 | Non-driver passenger calling `GET /api/driver/workspace` while another ride is open | Returned `200` leaking live passenger pickup/dropoff addresses & `shareToken` | Returned `200` with `openRequests: []`; eligible drivers see requests with both `pickupPin` and `shareToken` stripped | **Verified Fixed** |
| 3 | Driver reverting a `completed` ride back to `arriving` and re-completing it | Returned `200` on revert and `200` on second completion, awarding duplicate reward points | Returned `409 Conflict` on both revert and re-completion; idempotent reward guard added | **Verified Fixed** |
| 4 | `GET /api/public/driver-vehicle-photo/:driverId` response headers | Served `image/png` with no `Content-Security-Policy` sandbox header | Served `image/png` with `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff` | **Verified Fixed** |
| 5 | Admin-suspended driver attempting `PATCH /api/driver/availability` (`isOnline: true`) or `POST /api/driver/rides/:id/accept` | Auto-approved back to `'approved'` and allowed going online / accepting rides | Blocked with `403 Forbidden`; `verificationStatus` remains `'suspended'`, `isReadyToDrive: false`, `openRequests: []` | **Verified Fixed** |
| 6 | Cross-user card delete (`DELETE /api/passenger/payment-methods/:id` by another user) | Returned `200 { ok: true }` (no row deleted) | Returns `404 Not Found` | **Verified Fixed** |
| 7 | Cookie-authenticated `DELETE /api/me` without `Origin` or with `Origin: https://evil.example` | Blocked with `403` | Blocked with `403`; same-origin request with `confirmText: "DELETE"` succeeds (`200`) | **Verified Holding** |
