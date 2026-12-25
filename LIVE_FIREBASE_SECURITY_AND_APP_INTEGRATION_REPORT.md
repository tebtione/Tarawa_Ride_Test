# Live Firebase Security and App Integration Report

Status: live disposable test completed and cleaned. Isolated app integration did not start.

## Live Firebase project

- Project: `tarawa-ride-web-test`
- Project number: `918277182333`
- Required APIs remained active.
- The exact project was verified before and during the live test.
- The active application/Firebase configuration was not changed.

## Disposable user outcome

- Exactly one synthetic Firebase identity was created in `tarawa-ride-web-test`.
- Email domain: `example.invalid`; no real person was impersonated.
- No custom administrator, owner or driver claims were assigned.
- UID reference was written outside Git in the restricted rehearsal log.
- UID fingerprint: `d27acebd0cab69b005f2041dddb76f9421c75fc3c33a51d9a8d6409fe6932624`
- Password sign-in exchange returned Identity Toolkit `invalid`; no ID token was obtained.
- Live wrong-project, live revoked-token and live disabled-account tests were not executed because Firebase-issued token exchange did not succeed.
- The exact UID was deleted and read back as `auth/user-not-found`.
- No unrelated Firebase users were modified.
- Temporary live scripts and UID reference were removed.

## Isolated application integration

- No application process was started on port 3001.
- No active database or Firebase credential was copied into the application workspace.
- A staged rehearsal-only environment was removed after credential-mechanism validation remained inconclusive.
- No migration or seed operation ran.
- No real payment, ride dispatch or external side effect was enabled.
- OAuth authorized-origin settings were not modified.

## Owner bootstrap

- Synthetic owner-bootstrap policy and tests passed.
- Exactly-one-owner, separate-reviewer, trusted-project and self-approval protections were verified.
- No actual owner mapping or owner role change was executed.

## Tests and build

- TypeScript passed.
- Application build passed.
- 52 tests passed, 1 database-backed migration suite skipped, 0 failed.
- The primary rehearsal database was preserved and synthetic user records were not added.

## Remaining approvals

- Genuine Google-provider browser sign-in.
- Firebase password/revoke/disable test if Identity Toolkit remains configured for the next approved test.
- Live owner bootstrap.
- OAuth authorized-origin configuration.
- Starting an isolated app on port 3001.
- Active database migration or Firebase cutover.

No live Firebase identity remains. No active database, Firebase config, payment setting or application process was changed.
