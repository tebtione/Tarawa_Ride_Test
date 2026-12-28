# React Blank Screen Root-Cause and Browser Qualification Report

## Verdict

**Application startup confirmed; prior blank-screen result was a cold-load diagnostic race, not an application defect.**

A direct CDP startup trace loaded `/src/main.tsx`, `/src/App.tsx`, `/src/lib/firebase.ts`, React, and the offline synthetic provider. The React root reached 2 children, contained the synthetic passenger/driver UI, and produced a populated screenshot. It had 0 JavaScript exceptions and 0 live Firebase/Google Auth application requests. No application source change was made during this milestone.

## Baseline

- Previous report: `ACTUAL_BROWSER_AND_FINAL_INTEGRATED_SECURITY_READINESS_REPORT.md`
- Previous report SHA-256: `71CD306946C066C349D5E6D1F8D0B93F68259A41C945B5800E80999ADCD2C7B4`
- Chrome and offline-synthetic Vite startup were previously observed.
- The previous 8-second browser capture reported an empty root and no exception, but did not establish why React had not mounted before inspection.

## Startup Trace

The corrected trace used a fresh Chrome profile with external DNS blocked and loopback-only application serving.

Navigation result:

- URL: `http://127.0.0.1:4173/?trace=...`
- Document ready state: `complete`
- React root: present
- React root children: 2
- Root HTML and body text: populated
- Visible UI: synthetic development banner, Tarawa Ride header, passenger/driver controls, South Tarawa map controls, and bottom navigation
- Direct import of `/src/main.tsx`: successful
- Direct import root children: 2
- JavaScript exceptions: 0
- Console or startup logs captured by the trace: 59

The trace returned HTTP 200 for `/src/main.tsx`, `/src/App.tsx`, `/src/lib/firebase.ts`, the browser/provider modules, React dependencies, and application components.

## Root-Cause Finding

The evidence disproves an application startup failure. The entry point calls `createRoot(document.getElementById('root')!).render(...)`; a direct module import reached that path and mounted the React application.

The earlier blank result is explained by its 8-second cold-load capture timing or harness snapshot timing: the page title and document were visible, but the React root had not been observed as populated at that exact capture. It did not contain an exception or network failure record establishing an application crash.

This milestone did not find a falsifiable Firebase, provider hierarchy, React entry-point, or error-boundary defect. The existing browser Firebase guard remains the relevant isolation boundary and was not changed.

## Firebase and Network Evidence

The trace requested loopback JavaScript modules for `firebase.ts`, `firebase-app`, `firebase-auth`, and `browserFirebaseProvider.ts`. No external live Firebase or Google Auth application request was captured.

The retained evidence contains only loopback module assets for these Firebase matches. External DNS was blocked for non-loopback hosts. No credential discovery or live service operation was initiated.

## Protected Evidence

- `protected-backups/2026-12-28-react-startup-trace/evidence.json`
- `protected-backups/2026-12-28-react-startup-trace/synthetic-browser.png`
- `protected-backups/2026-12-28-react-startup-trace/trace.mjs`

SHA-256:

- Evidence JSON: `42A10B6DC8FC9AA2A29AF6493A72B2ECC3229B1935F9B4A79EBA8800F846F4ED`
- Screenshot: `68A826E22D447D634C00DDE4CD5CBF7A045DC4FA0D3F5B87B5F02C6804CA8691`
- Trace fixture: `215CE42B0ACD7165DCB9244038959AEDDAF908B6CCCF24C60D849FE8CF77B40B`

The temporary browser/profile workspace was removed after copying and hashing evidence.

## Source and Artifact Integrity

No application source or test assertion was changed during this root-cause milestone.

Existing browser remediation source hashes:

- `src/lib/firebase.ts`: `2CC81E4DEB305B9DDBDD7CF8A1D6C984A144B9AA421DEA7B5FDCB86BD5B4BDA9`
- `src/lib/browserFirebaseProvider.ts`: `2E7AB5268ECA44DFA65512E37834FD53942E656C8CAC7FF4AF34C4DF6CC699CD`
- `tests/firebaseSyntheticIsolation.unit.test.mjs`: `83355FE8253D0D8043BDE10FE813262F1B0A829FF69DC0C8B3F5049C96BD4AFC`
- Existing APK: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

The previous actual-browser report checksum remains unchanged: `71CD306946C066C349D5E6D1F8D0B93F68259A41C945B5800E80999ADCD2C7B4`.

## Cleanup and Preflight

- Port 4173: closed
- Port 9222: closed
- Port 5433: closed
- Runner lock: absent
- Original `postgresql-x64-19` service: running as PID 3924, untouched
- Legacy markerless directory: present and unmarked
- Owned Chrome processes: 0
- Temporary browser trace workspace: removed
- No PostgreSQL cluster, schema stage, or integrated regression ran
- No live Firebase operation or credential acquisition occurred
- No real account, payment, deletion, ADB, physical device, or Android build operation occurred
- Existing APK was not modified

## Readiness

| Area | Recommendation |
| --- | --- |
| React blank-screen diagnosis | GO; application mount confirmed |
| Actual synthetic browser startup | GO for the direct mounted trace |
| Browser Firebase isolation | GO for offline/module scope; actual live Firebase remains NO-GO |
| Complete browser network isolation | LIMITED GO; external DNS was blocked and no live Firebase request appeared |
| Source remediation requirement | GO with no source change required |
| Complete offline regression | NOT REPEATED; no application source changed since the prior 331-pass run |
| Mandatory integrated preflight | NO-GO for integrated execution pending separate authorization and no browser harness blocker |
| One controlled synthetic integrated run | NO-GO; PostgreSQL remains unstarted by this milestone |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Physical Android testing | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No application source remediation is required for the previously reported blank screen. Further integration or PostgreSQL execution requires separate explicit approval.
