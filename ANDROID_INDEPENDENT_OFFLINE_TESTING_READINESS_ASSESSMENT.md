# Independent Offline Android Testing Readiness Assessment

## Decision

**NO-GO to request independent offline device preflight authorization at present**, until the existing Stage A compatibility-probe prerequisites are independently established and the authority approves its exact read-only scope. **NO-GO to request lifecycle-testing authorization**, because mandatory secure evidence, process/watchdog and independent audit requirements remain unresolved. These decisions do not authorize a device action. A separate limited compatibility-preflight request may become defensible after its documented prerequisites are met; it is not permission to run lifecycle tests.

The offline APK and its synthetic workflows are technically separate from the specific Stage B2 process probe and live integration. However, the existing controls require trustworthy device transport, watchdog/completion, isolation and evidence handling. It is not established that those requirements can be met by an independent track without Stage B2 or an independently accepted equivalent. The security authority must identify the applicable dependencies and accept an equivalent boundary if one is proposed; this assessment does not waive, replace or weaken any gate. Protected evidence publication remains disabled. Stage B1 remains **INCOMPLETE** and its deferred canary remains untouched.

## Previously Recorded Evidence

These are historical report findings, not new APK, phone, signature or permission checks. Current host APK and device state are unknown; reverify only under an appropriate later authorization.

| Area | Evidence and limits |
|---|---|
| Offline APK | [APK qualification](ANDROID_APK_QUALIFICATION_AND_PHYSICAL_TEST_READINESS_REPORT.md) records `com.tarawaride.app.offline`, 18,059,264 bytes, SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`. No rebuild is indicated merely by this assessment. |
| Signature | The qualification and [C574 physical report](CONTROLLED_PHYSICAL_ANDROID_SYNTHETIC_VALIDATION_REPORT.md) record Android Debug signature scheme v2 verified and signer certificate SHA-256 `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68`. This is a debug artifact, not release-signing approval. |
| Permissions | Historical effective-manifest inspection reported no Internet, network-state, coarse/fine location or GPS permission; camera/media and app-scoped receiver permissions remained. A manifest and prior radio snapshot do not prove that every host, device, IPC, broker or credential path is isolated. |
| Live Firebase | The qualification reports a synthetic project ID, blank API credentials/endpoints, no remote Capacitor URL and no live service domains in its restricted static scan. Static checks do not prove absence of all possible live behavior or establish current radio isolation. |
| Passenger and driver | [Earlier physical synthetic testing](ANDROID_SYNTHETIC_END_TO_END_DEVICE_TEST_REPORT.md) completed a Betio lifecycle on a different APK; Utah lifecycle was not tested there, and the session exceeded its approved time limit. Do not transfer that runtime PASS to C574. |
| Simulated payment | Earlier device reports recorded simulated/no-real-money labels and no actual payment. UI labels alone do not independently prove financial-state absence. No live payment operations are approved. |
| C574 physical results | The [C574 validation report](CONTROLLED_PHYSICAL_ANDROID_SYNTHETIC_VALIDATION_REPORT.md) records one data-preserving update, two launches and two force-stops, with partial startup/fare UI results. No ride was confirmed; driver lifecycle, cancellation and audit were not tested. This later report supersedes the earlier qualification's pre-test statement that C574 had not been physically launched. |
| USB/ADB visibility | The [stopped retest](OPERATOR_ASSISTED_PHYSICAL_ANDROID_RIDE_LIFECYCLE_VALIDATION_REPORT.md) saw no device; a subsequent [USB readiness report](ANDROID_USB_DEVICE_VISIBILITY_READINESS_REPORT.md) saw the intended authorized device and an installed C574 hash match. Both are point-in-time observations, not proof of current visibility or isolation. That USB report also observed Wi-Fi scanning available, despite Wi-Fi being disabled. A later [preflight](PHYSICAL_ANDROID_RIDE_LIFECYCLE_FINAL_VALIDATION_REPORT.md) reported scanning disabled at that time but stopped on unsafe raw UI capture. |
| Cancellation durability | No C574 cancellation event, identifier, timestamp or before/after count was captured in the C574 validation. Persistence and duplicate prevention remain unverified. Operator-visible synthetic diagnostic text is not an independently authenticated export. This is distinct from the host `node:test` cancellation fixture, whose separate remediation does not validate Android ride cancellation. |
| Pickup and status bar | C574 startup/restart status icons and limited Utah scrolling looked acceptable, but safety-checkbox interaction, full pickup text stress, Kiribati layout and broader scroll/keyboard cases remained incomplete. Earlier builds showed status-bar overlap and clipped text; those defects cannot be assumed fixed across every C574 state. |

## Mandatory Gates And Technical Independence

The [Stage A final readiness report](STAGE_A_FINAL_OFFLINE_READINESS_REPORT.md) leaves its live integration gated and gives only conditional GO to request a narrowly scoped compatibility probe after executable and evidence-directory protections and local ADB-server behavior are verified. No prior device snapshot substitutes for a current authorized preflight; an ADB client may start a server, which is not implicitly authorized. Device selection is not cryptographic device authentication.

The [protected publication report](ANDROID_PROTECTED_SYNTHETIC_EVIDENCE_PUBLICATION_REPORT.md) marks requesting full physical lifecycle validation **NO-GO**: authenticated collection, independent audit/persistence and financial evidence, protected NTFS publication, trusted completion and cleanup remain unavailable. The unsafe raw UI-dump path remains disabled; do not activate it. A manually observed UI state or a checksum cannot replace mandatory independent evidence. The [secure evidence report](ANDROID_SECURE_EVIDENCE_CAPTURE_IMPLEMENTATION_REPORT.md) likewise distinguishes in-memory operator attestation from independent proof.

Stage B2 is one proposed means of resolving real process completion and isolation, not proof that every independent physical preflight logically requires that exact probe. But the current documented security and evidence requirements apply to the requested testing outcome. The authority must explicitly determine whether an alternative meets every applicable requirement; this report cannot declare that Stage B2 is unnecessary or accept weaker controls. Any separate preflight must remain read-only, scoped and non-acceptance, and must not enable protected publication or alter gates.

## Separate Authorization Proposals

**Proposal A: narrow compatibility preflight, not yet ready to request.** After the prerequisites in Stage A are independently verified, the operator/security authority could review a fresh, time-bounded request naming the one approved device, approved ADB executable and hash, existing trusted host/server behavior, exact read-only queries, private evidence handling, output bounds, owner and stop conditions. It would only confirm visibility, identity and approved isolation/package metadata; no APK install, launch, app interaction, network change, server start/restart/kill, raw UI dump, protected publication or live-service operation is included. Stop on unknown device, extra device, unauthorized/offline state, wrong identity, uncertain server behavior, isolation/scanning ambiguity, incomplete output or unverifiable executable/evidence boundary. The exact allowed query set and treatment of ordinary ADB activity must be approved before requesting execution.

**Proposal B: lifecycle test, not ready to request.** First obtain an approved independent security and evidence architecture meeting all applicable current requirements, or complete the required Stage B2 and publication controls; demonstrate current transport/watchdog/cleanup and audit durability assurance without bypassing existing gates. Then separately review a one-device, fixed-duration, synthetic-only plan with explicit maximum launch/stop counts, safety-checkbox handling, preservation of both applications and all existing data, approved no-raw capture and independently authenticated evidence, and stop conditions for isolation, device identity, sensitive output, timeout or unexpected live behavior. Verify current C574 hash/signature and device state before any test, with no rebuild or install unless separately justified and authorized. Use no real account, GPS, Firebase, database, payment, account deletion or financial operation. Previously observed timing-limit violations must be addressed with a demonstrably enforced deadline, not merely a written limit.

Cancellation confirmation and diagnostic display may be operator-observed, but acceptance of event durability, no duplicates or financial isolation requires an independently validated evidence source. A collector or APK change may eventually be needed, but no defect requiring an APK rebuild has been established by this assessment and no such change is authorized.

## Separate Recommendations

| Decision | Recommendation |
|---|---|
| Request native isolation feasibility testing authorization | **NO-GO** until security authority reviews and approves the disposable design and prerequisites. |
| Execute actual Stage B2 | **NO-GO**. |
| Request independent offline Android device preflight authorization | **NO-GO** until Stage A's executable, evidence-directory and server prerequisites and exact scope are approved. |
| Request independent offline Android lifecycle-testing authorization | **NO-GO** until the mandatory security, transport, watchdog and independent evidence requirements are satisfied or an equivalent is formally accepted. |
| Protected evidence publication | **NO-GO**. |
| Live Firebase integration | **NO-GO**. |
| Application publication | **NO-GO**. |

No device, ADB, APK build/install/launch, live Firebase, database, payment or account-deletion operation, firewall enumeration, Windows policy change, token/profile/job creation, Stage B2 child, protected publication or canary access was performed for this assessment.