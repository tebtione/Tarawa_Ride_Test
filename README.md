<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/79aa3fb8-d591-4b14-8e6f-953d62ca0c3b

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Utah Development GPS Testing

Utah testing is development-only and requires a separate PostgreSQL database and explicitly allowlisted test account UIDs. It uses the device's real GPS; the Kiribati production operating areas remain unchanged. Do not use a production database or real passenger/driver accounts.

1. Create a dedicated empty PostgreSQL database named with a `_test` or `-test` suffix (for example `tarawa_ride_development_test`).
2. Copy `.env.example` to `.env` and set (PowerShell: `Copy-Item .env.example .env`):

   ```dotenv
   NODE_ENV=development
   DATABASE_URL=postgresql://.../tarawa_ride_test
   DEVELOPMENT_TEST_DATABASE_URL=postgresql://.../tarawa_ride_development_test
   ENABLE_UTAH_TEST_AREA=true
   VITE_ENABLE_UTAH_TEST_AREA=true
   ENABLE_DEVELOPMENT_TEST_PAYMENTS=true
   STRIPE_MODE=test
   DEVELOPMENT_TEST_ACCOUNT_UIDS=test-driver-firebase-uid,test-passenger-firebase-uid
   ```

   `DATABASE_URL` must not refer to the development test database. The server routes Utah-testing connections to `DEVELOPMENT_TEST_DATABASE_URL` and refuses a database name without the required test suffix. `DEVELOPMENT_TEST_ACCOUNT_UIDS` is a comma-separated allowlist of immutable Firebase UIDs; profile names, email addresses, and roles do not grant testing access. Add only accounts created for this isolated database. To grant or revoke access, edit this server-side list and restart the server; do not expose an account-management endpoint or enable these flags in production.
3. Initialize the isolated database and seed operating areas. For an existing test database, apply the additive driver-profile migration and seed:

   ```powershell
   npm install
   psql $env:DEVELOPMENT_TEST_DATABASE_URL -v ON_ERROR_STOP=1 -f migrations\0001_driver_vehicle_color.sql
   npm run db:seed
   npm run dev
   ```

   The migration only adds `drivers.vehicle_color` with a default and does not alter or delete existing records. For a newly created empty database, initialize the full schema with `npm run db:push` before applying the migration. The startup seed is repeatable and deactivates Utah entries when the development flags are disabled without deleting records. Use Stripe test keys only if configured; with no Stripe keys, the app uses its local test ledger. Cash is disabled for the Utah test market.
4. Sign in with an allowlisted test UID. Open **Developer Testing Settings**, select Provo, Orem, Utah County, or Salt Lake City, and allow the browser/device to use location. The selected area is assigned to the passenger profile and, if present, an offline driver profile. GPS simulation is not used in Utah mode.
5. Drivers must still pass the existing approval, background-check, document, and safety requirements. A driver must be assigned to the selected city and physically inside its configured geofence to go online. Passenger pickup and destination must also be inside the selected Utah area.

## Driver Profile Management

Open Driver mode and choose **Edit Profile** beside the driver status controls, or tap the driver profile picture. The profile includes editable name, preferred language, photo URL, vehicle details, existing secure document upload/replacement, operating-area and actual-GPS status, and the backend-derived readiness checklist. Phone and email remain read-only until secure contact verification is available. Vehicle or identity changes are saved for administrator review and disable online access until the affected verification is restored. Only allowlisted development test accounts can select Utah through the server-authorized development area control.

Run the automated checks with:

```powershell
npm test
npm run lint
npm run build
```
