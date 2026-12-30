# Android Handle-Bound Canary Cleanup Remediation Report

## Decision

**NO-GO for requesting cleanup authorization for the original protected canary.** A repeatable fixture observation was obtained, but an assumption-free `fsutil` text-to-`FILE_ID_INFO` mapping and a validated same-handle deletion method for the original were not established. No deletion helper was enabled or applied to the original. The original canary was not opened, write-opened, modified or deleted in this session; its continued existence is based on the prior operator report, not a new inspection.

## Reference And Scope

The previous [Stage B1 report](ANDROID_SYNTHETIC_ACL_EFFECTIVE_ACCESS_PROBE_REPORT.md) and its sidecar matched the supplied SHA-256 `6558E41480DFD9014E0EC3F9ED205ED2F2C3344F6B5EBCB4AA60FA914EBD8AAF`. It records the restricted write-open denial and post-probe integrity as operator-reported PASS, with original cleanup INCONCLUSIVE. Those observations were not independently repeated.

This session used local documentation, disposable synthetic fixtures and offline tests only. No protected-canary cleanup, repeated restricted probe, Stage B2, Android device command, APK build/install, live Firebase, database, payment or publication operation occurred. No existing ACL or ownership was modified.

## Microsoft API Review

- [CreateFileW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew): `OPEN_EXISTING`, access/share flags and `FILE_FLAG_OPEN_REPARSE_POINT` affect the opened object. `FILE_FLAG_DELETE_ON_CLOSE` schedules deletion before subsequent validation and is unsuitable for a fail-closed original-canary cleanup.
- [GetFileInformationByHandleEx](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getfileinformationbyhandleex) with `FileIdInfo` returns [FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info), including a 64-bit volume serial and [FILE_ID_128](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-file_id_128), a 16-byte identifier. Microsoft documents comparing the volume serial and file identifier of two handles; support and behavior must still be checked on the actual filesystem and OS.
- [GetSecurityInfo](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo) can read owner and DACL from a handle with `READ_CONTROL`; its documentation warns that security-descriptor changes can race the call.
- [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle) with [FILE_DISPOSITION_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_disposition_info) requires an appropriately opened handle with DELETE access. A successful disposition request marks the file for deletion; it is not, by itself, proof that the handle closed or the expected name is absent.
- [CloseHandle](https://learn.microsoft.com/en-us/windows/win32/api/handleapi/nf-handleapi-closehandle) reports success or failure. Handle closure and post-cleanup state need separate verification.
- Microsoft's [fsutil file documentation](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-file) describes `queryfileid`, but does not specify a normative conversion between its 32-digit text and the `FILE_ID_128` byte array. It also notes that one file can have more than one link name. The documentation reviewed did not establish the requested assumption-free textual mapping.

## Disposable Fixture Mapping

The new [handleBoundIdentityMapping.test.ps1](tests/handleBoundIdentityMapping.test.ps1) creates only UUID-scoped disposable files in a new local temporary directory. It opens three files concurrently with `CreateNew` and delete-on-close, queries `FILE_ID_INFO` from their open handles, and compares all 16 bytes with each fixture's `fsutil` output. It does not accept a path to the original canary. Its empty run-owned fixture directory is removed non-recursively after the fixture handles close.

On this healthy NTFS C: volume, three simultaneously open fixtures produced distinct IDs and each `fsutil` 32-digit value matched the **reversed full 16-byte** handle array. All sampled `fsutil` IDs had an all-zero upper 64 bits. This is a local observation, not a documented universal encoding, proof for nonzero upper halves, or an identity binding for the original. No padding or truncation was used by the comparison, but assuming the observed reversal for the original would still rely on an undocumented representation.

The observed handle `FILE_ID_INFO.VolumeSerialNumber` was decimal `5095441145956444991`, hexadecimal `46B6A4B9B6A4AB3F`. `Win32_LogicalDisk.VolumeSerialNumber` was `B6A4AB3F`. Their low 32 bits matched in this fixture run; the full 64-bit handle value and the 32-bit logical-disk representation are distinct and no general equivalence is assumed.

The final simultaneous fixture run passed with three distinct IDs. Its success marker is emitted only after all three handles are disposed, the files are absent and the run-owned directory is removed. An earlier simultaneous run failed because result aggregation used a child PowerShell scope; the test was corrected and the same check passed on rerun. No fixture-cleanup failure was reported. An earlier sequential three-fixture run also passed, but reused a file-record slot and is not the basis for the simultaneous-identity conclusion.

## Implementation And Tests

| Item | Result |
|---|---|
| New mapping test source | [tests/handleBoundIdentityMapping.test.ps1](tests/handleBoundIdentityMapping.test.ps1), new file; original SHA-256 not applicable; current SHA-256 `B87C62F5E704BA142D3EDBC873E6AC7A061C9B7F829BAF556125875766A531CF`. |
| Handle-ID mapping fixture | PASS: 3 simultaneously open disposable NTFS files; full-byte reversal observed; cleanup completed. This tests identification mapping only, not a cleanup helper for the original. |
| Existing offline safety regressions | 46 passed, 0 failed, 0 skipped. The watchdog and persistence cases use mock/synthetic fixtures and do not validate native deletion. |
| TypeScript | `npm run lint` (`tsc --noEmit`) passed. |
| PowerShell syntax | New fixture script parsed with 0 errors. |
| Approved APK | Local APK remained 18,059,264 bytes, SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`. It was not rebuilt or installed. |

No production or original-canary deletion helper was implemented because the original's recorded baseline is a path-based `fsutil` text value, not a `FILE_ID_INFO` snapshot from a retained trusted handle, and the requested assumption-free representation bridge is not established by the documented API contract and these limited fixtures. Treating the observed reversal as a guaranteed identity proof would weaken the stated acceptance criteria.

Consequently, **NOT TESTED** for a cleanup helper: successful same-handle deletion; wrong file ID or volume; wrong hash or size; owner or ACL mismatch; reparse points; hard links; path substitution; sharing violations; interruption; handle-close failure; deletion failure; and post-disposition verification failure. Existing unrelated mock tests do not establish these properties. No claim is made that rejected original files would remain unchanged under an unimplemented helper.

## Remaining Requirements

1. Establish an approved native-handle identity baseline for the specific original canary without relying on an undocumented `fsutil` text conversion. This requires a separately reviewed and authorized procedure; a fresh snapshot alone must not silently replace the recorded creation-time identity or overlook path substitution.
2. Independently review and test an isolated Windows helper that binds volume and full file ID, file type/reparse status, link count, content hash, owner and DACL to the same retained handle; checks deletion authorization; protects the parent/link boundary; requests deletion only after all checks; verifies closure and post-cleanup state; and never falls back to path-based deletion.
3. Exercise every failure case above on separately authorized disposable fixtures. Preserve rejected fixtures whenever deletion has not been requested, and classify interruption or closure uncertainty after a deletion request as inconclusive rather than success.

The original protected canary remains preserved according to the last operator report. No original-canary access or cleanup command is supplied or authorized by this report. Await separate explicit authorization before any further original-canary operation.