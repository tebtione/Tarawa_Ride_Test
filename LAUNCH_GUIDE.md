# Tarawa Ride — Production Launch Guide (Stages 1–7)

This guide covers every operational step required to take **Tarawa Ride** from hardened pilot code into commercial ride-hailing operations in South Tarawa, Kiribati.

---

## Stage 1 — Security Hardening (Implemented in Code)
The following protections are active in the application server and client:
- **Session & Token Security**: Set a permanent 32+ character `AUTH_SESSION_SECRET` (`openssl rand -hex 32`) in your production environment so Email and Kiribati Phone (`+686`) sessions stay valid across server restarts.
- **CSRF & Origin Protection**: Cookie-authenticated state changes verify request origin against the host and `ALLOWED_ORIGINS`.
- **Rate Limiting**: Login, registration, account lookup, and payout endpoints enforce request rate limits.
- **Authenticated WebSockets**: Real-time dispatch sockets verify cryptographic session tokens and route private trip chats, earnings alerts, and SOS notifications strictly to trip participants and admins.
- **Document & Payout Protection**: Driver onboarding uploads validate MIME type + base64 alignment and return `Cache-Control: no-store, private`. Driver payouts execute inside atomic database transactions and automatically refund driver balances if rejected.

---

## Stage 2 — Real Payments for Kiribati (Stripe AUD + ANZ Pacific + Cash AUD)
Tarawa Ride supports three payment rails for Kiribati (`AUD`):
1. **Cash (AUD)** — Enabled immediately for South Tarawa (`countries.cashAllowed = true`). Riders pay drivers directly in AUD cash at drop-off; the platform ledger automatically tracks the platform commission split on trip completion.
2. **Stripe (AUD Card Payments & Refunds)** — Supports Visa/Mastercard/Amex in AUD with automated refunds on ride cancellation and admin refunds:
   - Create a Stripe account configured for **AUD** settlement (via your Kiribati/regional banking entity or Stripe partner bank).
   - Add `STRIPE_SECRET_KEY` (`sk_test_...` for Stage 5 demonstration, `sk_live_...` for Stage 7 commercial launch), `STRIPE_PUBLISHABLE_KEY`, and `STRIPE_WEBHOOK_SECRET` to your production secrets.
   - Register the webhook endpoint in Stripe Dashboard:
     - URL: `https://<your-production-domain>/api/webhooks/stripe`
     - Events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`
3. **ANZ Pacific / Local Bank Payouts** — Drivers submit payout requests in the Driver Console; admins settle verified payouts via ANZ Kiribati / Bank of Kiribati transfer and mark them `paid` in **Account → Admin Console → Rides, Payouts & Promos**.

---

## Stage 3 — Production Backend, Billing, Backups & Monitoring
1. **PostgreSQL Hosting**:
   - Verify automated daily snapshots and point-in-time recovery (PITR) are enabled in your Cloud SQL / PostgreSQL console.
   - Use **Account → Admin Console → Readiness & Backups → Download Backup Snapshot** to export sanitized operational JSON backups before major updates or weekly audits.
2. **Firebase Authentication**:
   - Add your final custom production domain (e.g., `tarawaride.ki`) to **Firebase Console → Authentication → Settings → Authorized domains**.
   - Keep Google Sign-In enabled alongside Tarawa Ride's Kiribati `+686` phone and email authentication.
3. **Google Maps Billing & API Key Restrictions**:
   - Enable billing on your Google Cloud project and set a monthly budget alert (e.g., AUD $50 / $100 / $200).
   - Create **two separate keys**:
     - `VITE_GOOGLE_MAPS_API_KEY` (Browser key): Restrict by **HTTP referrers** (`https://<your-domain>/*`) and limit APIs to *Maps JavaScript API*, *Places API (New)*, and *Routes API*.
     - `GOOGLE_MAPS_API_KEY` (Server key): Restrict by **Cloud Run IP / server** and limit to *Geocoding API* and *Routes API*.
   - Tarawa Ride automatically falls back to its interactive Offline Vector Map if Google Maps quota is exceeded or South Tarawa cellular signal drops.
4. **Live Health & Uptime Monitoring**:
   - Point an external uptime monitor (Cloud Monitoring / UptimeRobot) at `GET https://<your-domain>/api/health` every 5 minutes and alert on non-200 status or `dbOk !== true`.
   - Review live latency, memory, database ping, active WebSocket sessions, and recent errors in **Account → Admin Console → Readiness & Backups**.

---

## Stage 4 — Android & iOS Native Packaging (Capacitor)
The repository includes `capacitor.config.ts` (`appId: com.tarawaride.app`), npm scripts, and native permission templates in `/mobile/`.

Run these commands on your macOS (iOS + Android) or Windows/Linux (Android) build machine:

```bash
# 1. Install dependencies & Capacitor native platforms
npm install
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios

# 2. Point Capacitor at your deployed production HTTPS domain
export CAPACITOR_SERVER_URL="https://<your-production-domain>"

# 3. Build web assets & create native projects (first time only)
npm run build
npx cap add android
npx cap add ios

# 4. Merge native permissions from this repository:
#    - Android: merge mobile/android-permissions.xml into android/app/src/main/AndroidManifest.xml
#    - iOS:     merge mobile/ios-info-plist-additions.xml into ios/App/App/Info.plist

# 5. Sync and open native IDEs to sign and test on real phones
npm run build:mobile
npm run cap:android   # Opens Android Studio — test on USB Android phone & build signed .aab
npm run cap:ios       # Opens Xcode (macOS) — test on USB iPhone & archive for TestFlight / App Store
```

**Real-Device Checks Before Stage 5**:
- Verify GPS pickup lock outdoors in Betio, Bairiki, and Bikenibeu.
- Verify Driver document camera capture & photo upload on both Android and iPhone.
- Verify weak-signal / 3G handover (offline vector map fallback + WebSocket auto-reconnect).

---

## Stage 5 — South Tarawa Private Demonstration Protocol
Run a controlled 1–2 week pilot with **5–8 vetted drivers** (2015+ inspected vehicles) and **15–25 invited passengers** before public marketing.

| Test Corridor | Scenario to Verify | Pass Criteria |
| --- | --- | --- |
| **Betio Port → Bairiki Causeway** | Exact map-tap destination + Cash AUD booking | Passenger pins & confirms spot, driver sees exact pickup + drop-off pin, trip completes, commission logged |
| **Bairiki → Bikenibeu (Tungaru Hospital)** | Card / Stripe test payment + instant driver earning | Payment confirms cleanly, driver earning appears immediately, receipt matches AUD fare |
| **Bikenibeu → Bonriki International Airport** | Scheduled airport ride + live trip tracking link | Public `/track` share link updates status for family without login |
| **Passenger Cancellation** | Cancel after booking (before pickup) | Stripe test refund / hold release completes; driver receives cancellation notice |
| **Safety & SOS Test** | Trigger SOS alert + 4-digit pickup PIN check | Admin Console receives real-time SOS alert; driver cannot start trip with wrong PIN |
| **Driver Payout Cycle** | Driver requests weekly payout | Balance debits atomically; admin marks paid after bank transfer (or rejects & confirms automatic balance restore) |

**Exit Criteria for Stage 5**: ≥95% booking completion rate, zero unresolved payment discrepancies, and <15s median driver acceptance on active pilot hours.

---

## Stage 6 — Google Play Store & Apple App Store Submission
1. **Compliance URLs (Already Live in App)**:
   - Privacy Policy: `https://<your-production-domain>/privacy`
   - Terms of Service: `https://<your-production-domain>/terms`
   - Account Deletion (Required by both Google Play & Apple): `https://<your-production-domain>/delete-account`
2. **Store Assets to Prepare**:
   - App icon: `512×512` PNG (Google Play) & `1024×1024` PNG without alpha (App Store).
   - Feature graphic (`1024×500` for Google Play) + 4–6 phone screenshots showing: (a) Map booking in South Tarawa, (b) Exact destination pin confirmation, (c) Live driver tracking & PIN safety, (d) Instant fare receipt & Cash/Card choice, (e) Bilingual English / Taetae ni Kiribati support.
3. **App Signing & Review Accounts**:
   - **Google Play Console**: Enroll in Play App Signing, upload signed release `.aab`, complete Data Safety declaration (Location, Name, Phone, Payment info — encrypted in transit, user deletion supported), and provide a demo passenger login for reviewers.
   - **Apple App Store Connect**: Upload archive from Xcode via TestFlight first, verify `NSLocationWhenInUseUsageDescription` & camera strings, complete App Privacy nutrition labels, and include reviewer credentials + South Tarawa test notes.
   - **Support Info**: Publish an active support email (e.g., `support@tarawaride.ki` or `tebakaro.tione@gmail.com`) and Kiribati phone contact on both listings.

---

## Stage 7 — Commercial Launch & Expansion (South Tarawa First)
1. **Launch Footprint**: Start commercial operations strictly along the **Betio – Bairiki – Teaoraereke – Bikenibeu – Bonriki Airport** main corridor where road density and passenger demand are highest.
2. **Weekly Commercial KPIs to Monitor in Admin Console**:
   - **Reliability**: API error rate `< 1%`, average API latency `< 400ms`, database ping `< 100ms`, uptime `≥ 99.5%`.
   - **Unit Economics**: Track Gross Bookings, Platform Commission, Stripe Gateway Fees, Driver Payouts, Cloud + Maps Operating Expenses, and Net Company Profit weekly.
   - **Fleet Liquidity**: Maintain driver acceptance rate `≥ 85%` and average pickup wait time `< 10 minutes` during peak commute hours (7:00–9:00 AM and 4:00–6:30 PM).
3. **Controlled Expansion**: Only open additional islands or regional corridors (e.g., North Tarawa ferry connections or neighboring Pacific markets) after 4 consecutive weeks of positive unit economics, clean weekly driver payouts, and stable support response times in South Tarawa.
