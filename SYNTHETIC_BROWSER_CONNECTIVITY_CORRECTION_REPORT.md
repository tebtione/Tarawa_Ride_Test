# Synthetic Browser Connectivity Correction Report

## Outcome

**Connectivity correction: PASS.** The offline synthetic frontend rendered in the integrated browser over IPv4 loopback, and the limited passenger, driver, and navigation smoke checks completed without initiating a ride.

**Future full Utah synthetic browser lifecycle: NO-GO pending review of the driver country display.** The driver form showed `Kiribati (AUD)` and `KI · +686` while its operating-city selector was set to Utah County and the form showed United States formatting. This observation was not investigated as a workflow defect or changed during this connectivity-only task. Confirm or resolve the inconsistency before relying on a Utah lifecycle run.

This result is not evidence of physical Android, production, live-service, payment, or app-store readiness. The complete ride lifecycle was not executed.

## Diagnosis and correction

The earlier browser preflight did not establish that the loopback frontend was unreachable. Its route-handler environment lacked the `URL`, `fetch`, and `Buffer` globals used in earlier callbacks, so the callback failed before recording requests. Separately, attempts to use Playwright `route.fetch()` or `context.request.get()` failed with `Protocol error (Storage.getCookies): Method not found: Storage.getCookies`.

A disposable HTTP fixture bound to `127.0.0.1:5197` returned HTTP 200 from both the Windows host and integrated browser using `127.0.0.1` and `localhost`. Both received connection refusal for `[::1]`, consistent with the fixture listening on IPv4 only. The fixture was stopped. A simple string-based Playwright routing handler using `route.continue()` successfully loaded the fixture and the actual frontend; no application source change, dependency installation, custom network infrastructure, or firewall change was required.

The task-owned frontend-only Vite server was started with:

```powershell
$env:DISABLE_HMR='true'; & '.\node_modules\.bin\vite.cmd' --host 127.0.0.1 --port 5197 --strictPort --mode offline-synthetic
```

The local frontend returned HTTP 200 at `http://127.0.0.1:5197/`. It was not the Express or PostgreSQL server.

## Browser isolation and checks

The fresh browser context blocked service workers and used a loopback proxy at `127.0.0.1:1`, with `127.0.0.1` bypassed; the proxy port was checked and no listener was found. Playwright routing allowed only `GET` and `HEAD` requests under the exact local origin `http://127.0.0.1:5197/`, excluding `/api/`; other routed requests were aborted. WebSockets were intercepted and closed. An initialization script disabled WebRTC and WebTransport constructors and made `sendBeacon` return false.

A reserved-domain synthetic external fetch was blocked, a synthetic WebSocket was intercepted and closed, WebRTC construction was blocked, and the beacon call returned false. The context event counters at cleanup recorded 61 allowed loopback requests, 8 blocked external-or-API requests, and 3 blocked WebSocket attempts, including the isolation probes. These counters do not identify destinations and are not an OS-level network audit. The controls apply to this test browser context; they do not prove isolation of unrelated processes or all possible traffic. No live Firebase, PostgreSQL, or payment interaction was intentionally performed.

## Limited smoke results

- The frontend rendered the `DEVELOPMENT TEST — NO REAL TRANSACTIONS` banner and synthetic fixtures.
- Passenger settings selected United States and Utah County; the page displayed `Passenger Mode · United States · Utah County · USD` and synthetic location data.
- Driver mode rendered `Offline synthetic driver mode` and `Synthetic Test Driver`, with the driver offline and the operating city selector set to Utah County. The country-label inconsistency above was also observed.
- Activity and Account opened and Home was reachable again. Activity showed zero trips and no active ride. Account displayed synthetic identity and unavailable secure payment methods.
- No ride was requested, accepted, or completed; no real GPS, payment, account deletion, or live authentication operation was performed.

## Screenshot evidence

The mobile-viewport screenshots were inspected and contain synthetic test UI, not real credentials or account data.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `testing-evidence/2026-12-27-synthetic-browser-connectivity/utah-passenger.png` | 48972 | `F6A843BA5BE52B2F80A06AE0101B4ECB6DBE49A587CEA16CCD0489867BE46B30` |
| `testing-evidence/2026-12-27-synthetic-browser-connectivity/utah-driver.png` | 52247 | `040D95E33183506345E6880CF5F74537BFEB0F41890D1D0B13A1EE90226074EC` |

## Cleanup and preserved state

The task-created browser context was closed, and only the task-owned Vite terminal was stopped. A subsequent TCP listener check found no listener on port 5197. No physical device, ADB, emulator, APK build or installation, external service, or unrelated process was used or modified.

The following hashes matched their pre-task baselines:

| File | SHA-256 |
| --- | --- |
| `server.ts` | `3CC6246C7CBCF4203574B8F8CC0F58FB36A6530935CEEE9AA10F876818C1654F` |
| `src/middleware/auth.ts` | `DDAA13A79B635BDC6AAA2CCCF36F43D79E65EC1BDA83C27FA02ADA421760F103` |
| `src/lib/accountDeletionAccess.ts` | `C1185BC9FC6A475ED808E1AF816A164E2536E7001DAA68D4E6C54D593BD96C34` |
| `android-offline/app/build/outputs/apk/debug/app-debug.apk` | `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6` |

The existing APK remains 19,752,062 bytes. Account deletion remains disabled behind its existing HTTP 503 gate; durable retry, a protected identity reference, and atomic cross-instance enforcement remain incomplete as documented in the earlier account-deletion security report. These safeguards were not modified or retested in this task.
