# Android Stage B1 Cleanup Resolution Assessment

## Executive Summary

**Recommend formally deferring cleanup as an open Stage B1 item and requesting separate authorization for a bounded Stage B2 process-completion feasibility probe.** This does not mark Stage B1 complete, waive cleanup or grant evidence-security or physical-test acceptance. The original canary remains preserved according to the last operator report; it was not accessed during this assessment.

A future read-only native handle can establish an authoritative identity **from the time that handle is opened**, but the existing creation-time record is path-based `fsutil` text, not a retained native `FILE_ID_INFO` baseline. Neither a fresh snapshot nor matching content, size, owner and ACL independently proves uninterrupted historical object identity. A defensible bridge to the original creation event has not been demonstrated; cleanup remains **NO-GO**.

## Reference And Scope

The [latest remediation report](ANDROID_HANDLE_BOUND_CANARY_CLEANUP_REMEDIATION_REPORT.md) SHA-256 `3C10524B33FAC5E1937E20CA721C5508CE83FF4780632FAADE86D32B4CA28AFA` matched both the supplied value and its checksum sidecar. The prior [Stage B1 report](ANDROID_SYNTHETIC_ACL_EFFECTIVE_ACCESS_PROBE_REPORT.md) records the restricted write-open denial and post-probe integrity as operator-reported PASS, with cleanup INCONCLUSIVE. Those observations were not independently repeated.

No original-canary access, fixture creation, regression rerun, deletion-helper implementation, ACL or ownership change, restricted write-open, synthetic process launch, Stage B2, Android device command, APK build/install, live Firebase, database, payment or publication operation occurred. Only this assessment and its checksum are intended additions.

## Existing Identity Evidence

- The operator reported creation-time `fsutil` text ID `0X0000000000000000005300000004D41F`, logical-disk volume serial `B6A4AB3F`, 64-byte content and its recorded SHA-256. The creation and post-probe screenshots were reviewed by the operator, not independently inspected here.
- At creation and reconfirmation, `fsutil` queried the path while a separate stream handle was open. No creation-time `FILE_ID_INFO` byte array from that same retained stream handle was recorded. The prior verification's sharing restrictions reduce some races but do not establish an unbroken handle chain or all parent/link protections.
- Three simultaneously open disposable NTFS fixtures showed the displayed `fsutil` ID matching the reverse of the complete 16-byte `FILE_ID_INFO` array. The sampled upper 64 bits were all zero. This is local empirical evidence, not a documented general text-encoding contract or a verified mapping of the original canary.
- Matching content, size, owner and ACLs are useful corroboration, but a different file can have the same values. A fresh identity baseline cannot retroactively prove continuity merely by matching those fields.

## Native Identity And Historical Continuity

[GetFileInformationByHandleEx](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getfileinformationbyhandleex) with `FileIdInfo` can obtain [FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info) from a retained handle. Microsoft documents comparing its volume serial and 128-bit file ID to determine whether two **open handles** identify the same file. A later authorized, non-destructive checkpoint could open the current object, inspect its type/reparse status, full native ID, volume, link count, content and security, and establish a baseline for comparisons while the trusted handle remains held. Actual access rights, directory binding, concurrent changes and API behavior on this computer remain untested.

That future baseline would establish **current object identity**, not automatically bridge back to the creation-time `fsutil` text. Microsoft's [BY_HANDLE_FILE_INFORMATION documentation](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/ns-fileapi-by_handle_file_information) states that file IDs are not guaranteed unique over time because filesystems may reuse them; on NTFS a file retains its ID until deletion. Even a correctly decoded match after a gap is therefore not, by itself, proof that no deletion/reuse occurred. No continuous native handle, creation-time native byte snapshot, or independently authenticated complete history covering that gap is evidenced here. Creation timestamps and metadata are corroboration, not a substitute for that missing chain.

The fixture's `FILE_ID_INFO` volume serial was `46B6A4B9B6A4AB3F`, whereas `Win32_LogicalDisk.VolumeSerialNumber` was `B6A4AB3F`. Their low 32 bits matched locally; the two representations are not assumed interchangeable. No current native volume serial was read from the original.

## OpenFileById Assessment

[OpenFileById](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-openfilebyid) can open an object by a correctly supplied ID using a volume hint handle; Microsoft describes the hint as a handle to any file on the same volume or share. Access and share checks still apply. The [FILE_ID_DESCRIPTOR](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_descriptor) distinguishes a 64-bit `FileIdType` from a 128-bit `ExtendedFileIdType`; its documentation describes the latter for ReFS. Support and correct descriptor construction for this NTFS case must be verified, not inferred from the textual `fsutil` value.

`OpenFileById` does **not** solve the historical problem by itself: it needs a correctly represented, volume-bound ID, cannot prove that a reused ID denotes the earlier object, and an object may have multiple hard links. A returned handle can help compare current handles and reduce path lookup exposure, but safe deletion still requires a trusted parent/link boundary and verified handle-bound deletion semantics. No such API was called on the canary here.

## Resolution Options

Estimates are rough engineering-person-days, excluding operator scheduling and independent review. Windows 11 Home and existing free Windows/PowerShell tooling are sufficient in principle; no paid dependency or OS upgrade is identified.

| Approach | Security assurance and feasibility | Complexity / cost | Remaining risk and disposition |
|---|---|---|---|
| Fresh read-only native baseline | Can bind current volume and full native ID to an open handle and compare other current handles. Feasible in principle; not executed. | Medium, approximately 1-3 days plus operator/security review; free tooling. | Does not prove historical continuity without independent evidence bridging the gap. GO only to request a separately reviewed read-only investigation, not cleanup. |
| `OpenFileById` using historical `fsutil` text | Potentially useful after a documented, validated descriptor is available. | Medium-high, approximately 2-5 days plus fixture and API review; free tooling. | The text-to-native representation and ID reuse problem remain; do not assume truncation, padding or byte order. NO-GO as a sole identity solution. |
| Handle-bound cleanup implementation | Can be engineered to validate the same handle, ACL, link count and content before handle-bound deletion. | High, approximately 4-8 days plus independent review and comprehensive disposable-fixture testing; free tooling. | Original historical continuity, parent/link binding and failure recovery remain unproven. NO-GO for an original-target cleanup implementation until those prerequisites are resolved. |
| Preserve original as a documented synthetic artifact | Avoids an uncertain destructive operation and does not require file access now. | Low immediate effort; free. | Leaves an owner-controlled synthetic marker in place. Its current state and long-term ACL/retention cannot be assumed; record custody, access restrictions, location and review ownership without changing them. Stage B1 remains incomplete. |
| Independent Stage B2 feasibility probe while preserving the canary | A separate restricted child and owner observer can test process-handle identity and exit observation without using the canary. | Low-medium, approximately 0.5-2 days plus operator review; existing tooling. | Only a bounded feasibility observation, not cleanup, evidence publication, watchdog acceptance, device-state proof or physical testing. Requires explicit separate authorization and controls below. |

## Cleanup Deferral And Stage B2

The original Stage B1 authorization explicitly required verified cleanup. It is therefore an **unmet requirement of that stage**, not a pass and not something this assessment can waive. Whether eventual cleanup is mandatory for a later security acceptance, or can be treated as deferred housekeeping, is an owner/security decision dependent on the acceptance policy, retention obligations, threat model and actual contents/ACLs. The available record describes a fixed synthetic marker, but this assessment did not access the file to reconfirm it. No policy evidence here authorizes changing the acceptance criterion.

Formal deferral can be proposed as a controlled risk decision: identify the exact artifact and last verified identity, record cleanup as **INCONCLUSIVE / PENDING**, assign an owner and review date, preserve existing ACLs and logs, prohibit automatic cleanup and accidental inclusion in later run artifacts, and reassess on any path/ACL/state change. Do not claim secure deletion, current effective access, or complete Stage B1 acceptance. If a policy requires cleanup before the next stage, stop rather than override it.

A **separately authorized** Stage B2 feasibility probe can be independent of that artifact if its approved scope does not access, rename, delete, write-open or rely on the canary or its containing evidence directory. The existing [restricted synthetic probe](WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1) and [owner observer](WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1) are candidate components only. Before B2, recheck their exact approved paths and hashes, owner/restricted identities and tokens, process-isolation assumptions, run ID and bounded timeout; keep the observer bound to the exact process instance. Stop on any mismatch, inaccessible or changed component, ambiguous ownership, unexpected side effect or inability to retain/observe the process handle. Do not kill an unverified process or fall back to self-reported completion.

B2 should create no intentional canary or acceptance evidence file and must not enable publication or Android access; ordinary OS audit/runtime temporary activity cannot be assumed absent. A successful B2 would establish only the observed cross-account process identity/exit behavior, not protected publication, cleanup, audit durability or application correctness. The earlier recommendation and detailed boundaries are in the [Windows security verification report](ANDROID_OPERATOR_ASSISTED_WINDOWS_SECURITY_VERIFICATION_REPORT.md#proposed-separate-authorizations). No B2 operation is authorized or executed by this assessment.

## Narrow Future Verification Proposal

If the owner chooses to investigate identity rather than defer, first obtain separate authorization for **read-only original-canary access only**. Review a small owner-side native tool before use; it must open the exact existing object without write or delete access, reject final reparse points, bind and inspect the relevant parent path, retrieve the full native volume/file ID and security data from a retained handle, and report only nonsecret metadata. It must not recreate, rename, write-open, change ACLs or delete the file. A second handle can be compared using the documented native ID and volume while the first remains open.

Before treating that result as continuity with creation, independently establish a defensible link to the original creation-time object, including trusted history and correct identifier representation, and evaluate ID reuse, hard links and path substitution. If that cannot be established, classify continuity as INCONCLUSIVE and preserve the artifact. Any deletion helper and any deletion attempt require additional separate authorization, independent review, fixture testing and same-handle verification; no executable cleanup command is proposed here.

## Recommendations

1. **Read-only original-canary identity baseline verification: GO to request** a separately reviewed and authorized, non-destructive feasibility checkpoint only. It can establish a present baseline, not by itself historical continuity.
2. **Handle-bound cleanup implementation: NO-GO for the original** until an independently defensible historical identity bridge and the complete handle/parent/link safety design are established. Fixture-only research would need its own authorization.
3. **Formal cleanup deferral: GO to propose** to the responsible owner/security authority as a documented open risk, provided Stage B1 stays incomplete and no acceptance criterion is waived.
4. **Request separate Stage B2 authorization: GO**, conditional on the owner accepting the explicit deferral and approving a narrow probe that does not access the canary or enable publication. The probe itself is not authorized by this report.
5. **Physical Android testing: NO-GO.** Protected evidence publication, independent audit evidence and required acceptance remain unresolved.

The least complex defensible next step is explicit deferral plus a separately authorized bounded Stage B2 feasibility probe. If the owner or governing policy requires completed cleanup before B2, retain NO-GO and resolve the identity chain first.