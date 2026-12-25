# Firebase Restricted Credential Execution Report

## Current result

The actual Firebase Admin impersonated lookup was not executed because owner ADC refresh authentication is currently unavailable. The dedicated service account exists and remains enabled, and its service-account policy includes `roles/iam.serviceAccountTokenCreator`; however, owner ADC currently returns exit 1 and no access token can be obtained or delivered.

No live Firebase user was created, modified, revoked, disabled or deleted.

## Project and service account

- Project: `tarawa-ride-web-test`
- Project number: `918277182333`
- Rehearsal service account: `tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com`
- Role: `roles/firebaseauth.viewer`
- ADC credential type: `authorized_user`
- Private key: none

## Impersonation verification

- A service-account impersonation access-token command previously succeeded after IAM permission propagation.
- A subsequent exact service-account impersonation command returned exit 1.
- Owner ADC `print-access-token` now also returns exit 1.
- The service account itself can be described and remains enabled.
- Direct effective impersonation and Firebase Admin lookup remain unverified.

## Firebase Admin SDK 14.5.1 compatibility

Firebase Admin SDK 14.5.1 supports the `Credential` interface:

```js
{ getAccessToken(): Promise<{ access_token: string, expires_in: number }> }
```

A short-lived impersonated access token can be supplied through a custom in-memory credential implementation; no private key or credential file is required.

The implementation added in `src/lib/shortLivedCredential.ts`:

- caches only in memory,
- refreshes near expiry,
- refuses empty or expired tokens,
- never persists credentials,
- never exposes credentials in command-line arguments or logs.

## Secure restricted-process delivery

The approved process design is:

1. TRRehearsal owner/admin obtains a short-lived impersonation token through an approved interactive or automated credential provider.
2. The token is placed in the Node process memory or inherited environment, never in command-line arguments.
3. The process starts only after verifying project ID, service account fingerprint and token expiration.
4. The `Credential.getAccessToken()` callback refreshes or fails closed.
5. The credential is discarded on process exit.
6. TRRehearsal has no owner ADC file, refresh token or original PostgreSQL credential.

## Negative-access boundary

- Firebase viewer role limits ordinary rehearsal identity to read-only Firebase Auth operations.
- Delete/revoke/custom-token privileges remain absent.
- TRRehearsal cannot start on port 3001 until the port guard and credential guard both pass.
- The startup guard rejects wrong port, wrong database host/port/name and missing isolation flag.
- Original PostgreSQL remains on 5432 and rehearsal PostgreSQL on 5433.

## Actual execution result

- Owner ADC `print-access-token`: exit 1 in the actual execution context.
- Owner ADC also failed when calling the exact rehearsal service account: exit 1.
- The ADC file exists as `authorized_user` with a refresh-token field and quota project `tarawa-ride-web-test`, but access-token acquisition fails.
- The ADC failure category in the latest sanitized check is `credential_error`; no access token was issued or exposed.
- The service account exists and remains enabled, and the service-account policy is unchanged.
- The TRRehearsal process was not launched for Firebase verification.
- No credential file was installed, no token was delivered, and no `listUsers(1)` or `getUser` request executed.

## Remaining blocker

The owner ADC session or refresh credential must be repaired or reauthenticated before impersonated access tokens can be obtained. No private key or IAM role change is needed for this step.

## Exact next action

The owner must separately approve and complete interactive Google Cloud reauthentication:

```powershell
gcloud auth application-default login
```

No service account private key, IAM role change or live Firebase mutation is needed for that step.

After reauthentication, rerun:

```powershell
gcloud auth application-default print-access-token --impersonate-service-account=tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com
```

The token must be suppressed from terminal output and delivered only in memory to TRRehearsal.

## Final recommendation

**Actual execution result: BLOCKED at credential delivery, not Firebase permission.**

Confirmed environment discrepancy:

- The Copilot execution environment inherited `GOOGLE_APPLICATION_CREDENTIALS=C:\TarawaRehearsal\work\impersonation-credential.json`, which did not exist.
- Removing that override in-process restored owner ADC and impersonation exit 0.
- `TRRehearsal` received no credential through `Start-Process -Credential` because PowerShell 5.1 does not inherit or support a secure child environment in this launch path.
- The package-free verifier itself is correct, but process credential delivery remains incomplete.

No actual `listUsers(1)` or `getUser` request executed. No live Firebase mutation occurred.

The smallest corrective action is an approved CreateProcessWithLogonW launcher or Workload Identity/impersonation process that establishes `REHEARSAL_FIREBASE_ACCESS_TOKEN` only in the TRRehearsal child environment. No private key or IAM role change is required.

**NO-GO for application startup and live Firebase mutation.**

## Resumed execution attempt (2026-12-22)

- The execution shell was explicitly invoked from `C:\Program Files\PowerShell\7\pwsh.exe`; `$PSVersionTable.PSVersion` reported `7.6.6`.
- A harmless `Start-Process -Environment` child-process check delivered a synthetic marker successfully. The child ran under the current execution identity, not `SALUT\TRRehearsal`; this does not verify `-Credential` or restricted-process isolation.
- The marker check set `GOOGLE_APPLICATION_CREDENTIALS` to an empty value in that child only. No global or persistent environment setting was changed.
- The owner ADC and impersonation success (exit code 0) are prior results supplied for this resumption; they were not repeated, and no token was requested or captured in this attempt.
- The manual launcher was not run. Its current implementation still obtains a token and then throws before launching a verifier, so it is not a corrected or validated restricted launcher.
- No restricted Windows process was launched; no Firebase `listUsers(1)` or `getUser` call ran. Token expiration, missing/expired-token failure behavior, and negative access to owner ADC, database credentials, or old-project Firebase credentials were not tested.
- No temporary credential artifact was created. The synthetic marker existed only in the short-lived child environment.
- Local port check: PostgreSQL processes were listening on 5432 and 5433; port 3001 had no listener. This confirms listener/process state, not the original-versus-rehearsal instance mapping.

### Remaining blocker and next action

The current execution context has no safely available `PSCredential` or approved credential broker for `SALUT\TRRehearsal`. Therefore `Start-Process -Credential`, target-user identity, and effective access restrictions could not be verified. The smallest corrective action is to run the synthetic launch test from an approved interactive session with the `SALUT\TRRehearsal` credential supplied locally (not in chat or command arguments), verify that identity and isolation first, and only then have an authorized operator continue the short-lived-token lookup.

### Resumed-attempt recommendation

**NO-GO for restricted Firebase lookup.** PowerShell 7.6.6 and synthetic environment delivery work in the current identity, but the restricted identity, credential isolation, and Firebase read-only operations remain unverified. No application, database, or Firebase state was changed.

## Resumption: synthetic gate prepared (2026-12-23)

- The current execution identity is `SALUT\tebak`. A PowerShell process owned by `SALUT\TRRehearsal` was observed, but this execution context cannot control that interactive session. Its presence does not verify its environment or isolation.
- Listing `C:\TarawaRehearsal\work` from this owner execution context returned access denied. This is an observation about the owner context, not a failure of the restricted account's access.
- The operator-reported restricted-account and earlier ADC results have not been independently repeated in this resumption.
- `MANUAL_TRREHEARSAL_FIREBASE_LOOKUP.ps1` is now a **synthetic-only, fail-closed gate**, not a Firebase lookup launcher. It requires PowerShell 7.4 or newer and the expected restricted identity and profile, starts an explicit PowerShell 7 child, checks a synthetic environment value, and clears the ADC override and token variable in that child only. It never prompts for a password or requests a token.
- The launcher parses successfully and rejects the owner identity. It has not yet been executed under the restricted identity.
- The synthetic gate checks restricted-parent to restricted-child inheritance only. It does **not** prove cross-identity token delivery, negative file access, database authentication isolation, or Firebase permissions.
- Owner ADC and impersonation were not rechecked because the requested synthetic gate has not passed. No access token was requested or captured; no lookup ran.
- Database-free regression tests: 19 passed, 0 failed. TypeScript verification (`npm run lint`): passed.
- No temporary credential artifact or verifier process was created by this resumption. The already-running restricted PowerShell session is operator-owned and was not terminated.

### Required operator action

In the existing verified `SALUT\TRRehearsal` PowerShell 7 session, paste and run the following synthetic-only check. It requires no password and does not access Firebase:

```powershell
& {
    if ($PSVersionTable.PSVersion.Major -ne 7 -or -not (Get-Command Start-Process).Parameters.ContainsKey('Environment') -or [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong PowerShell version, identity, or profile.' }
    $child = "if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or `$env:USERPROFILE -ine 'C:\Users\TRRehearsal' -or `$env:TR_REHEARSAL_SYNTHETIC -cne 'synthetic-delivery-check' -or `$env:GOOGLE_APPLICATION_CREDENTIALS -or `$env:REHEARSAL_FIREBASE_ACCESS_TOKEN) { exit 1 }; exit 0"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
    $p = Start-Process -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' -ArgumentList @('-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded) -Environment @{ TR_REHEARSAL_SYNTHETIC = 'synthetic-delivery-check'; GOOGLE_APPLICATION_CREDENTIALS = $null; REHEARSAL_FIREBASE_ACCESS_TOKEN = $null } -Wait -PassThru -NoNewWindow
    if ($p.ExitCode -ne 0) { throw "Restricted synthetic child check failed: $($p.ExitCode)." }
    'Restricted synthetic child check passed.'
}
```

Report only the pass/fail message. Do not send passwords, tokens, file contents, or user information. If this check fails, stop before requesting or delivering a real credential.

### Current recommendation

**NO-GO for real credential delivery, Firebase lookup, application startup, and cutover.** Restricted synthetic delivery, effective isolation and PostgreSQL authentication denial still require verification. A cross-identity short-lived credential delivery mechanism has not been implemented or verified.

## Follow-up: operator synthetic result and PostgreSQL blocker

- The operator reported that the restricted synthetic child check passed. This is an operator attestation, not a result independently observed by this execution context. It establishes only the restricted-parent to restricted-child synthetic check described above.
- The `postgresql-x64-19` Windows service is currently **Stopped**, even though `127.0.0.1:5432` accepts TCP connections and a `postgres.exe` process owns listeners on port 5432. The current execution identity could not read that process's command line or executable path, so the listener cannot yet be identified as the original instance. No listener was observed on 5433 or 3001 during this check.
- Do not send rehearsal database credentials to an unidentified listener. The original-instance authentication-denial check is blocked; no database login was attempted. The PostgreSQL service was not started or restarted.
- The remaining file-isolation checks, ADC/impersonation recheck, cross-identity delivery, Firebase lookup, and credential cleanup verification remain unperformed. No real token was requested.

### Smallest safe next action

From an authorized PowerShell 7 session with sufficient rights to inspect the listener's process metadata, run the following. It prints only a status, not the command line or any credentials:

```powershell
& {
    $ids = @(Get-NetTCPConnection -State Listen -LocalPort 5432 -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($ids.Count -ne 1) { 'INCONCLUSIVE: unexpected listener count'; return }
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])" -ErrorAction Stop
    if ($p.Name -ine 'postgres.exe' -or [string]::IsNullOrWhiteSpace($p.CommandLine)) { 'INCONCLUSIVE: process metadata unavailable'; return }
    if ($p.CommandLine.IndexOf('C:\Program Files\PostgreSQL\19\data', [StringComparison]::OrdinalIgnoreCase) -ge 0) { 'MATCH: listener command line references original data directory' }
    else { 'INCONCLUSIVE: original data directory not explicit in listener command line' }
}
```

Report only the status. Do not restart PostgreSQL or disclose process command lines. A command-line match is useful identification evidence, not proof of database isolation.

**NO-GO remains in effect** until the original listener is identified and every required isolation and delivery check passes.

### Operator response

The operator reported the listener identification check was **inconclusive**. The port 5432 listener therefore remains unidentified, and the required authentication-denial test cannot safely be performed against it. Stop here: do not request or deliver a real access token or attempt a database login.

The smallest next action is for an authorized operator to identify the port 5432 PostgreSQL instance and its data directory using appropriately privileged process/service inspection, without exposing credentials or restarting PostgreSQL, then provide only the identification result. If it cannot be identified, the isolation verification remains blocked.

## Resumption: operator-supplied listener identification

The authorized operator reported prior Administrator PowerShell evidence identifying the port 5432 listener as PID 4820, `postgres.exe`, owned by `NT AUTHORITY\NETWORK SERVICE`, with executable `C:\Program Files\PostgreSQL\19\bin\postgres.exe` and data directory `C:\Program Files\PostgreSQL\19\data`. The operator also reported that this corresponds to registered service `postgresql-x64-19`, that the service was stopped while the process remained listening, and that the current listener was reconfirmed. These details are **operator-supplied evidence**; the latest elevated output was not supplied.

Independent checks in this execution context observed port 5432 owned by PID 4820 named `postgres.exe`, and service `postgresql-x64-19` stopped. This context still could not read the listener's executable path or command line, so it did not independently verify the data directory or process owner. No service state was changed.

The owner execution context confirmed that the application `.env`, owner ADC file, original `postgresql.conf`, and original `global\pg_control` exist without opening them. The usual owner `postgresql\pgpass.conf` path was not present. Restricted-identity access checks and the bounded rehearsal-credential authentication test are still outstanding.

### Restricted file-access check

Run this in the existing `SALUT\TRRehearsal` PowerShell 7 session. It attempts to open the files for reading but never reads their contents; it stops on the first result other than access denied.

```powershell
& {
    if ($PSVersionTable.PSVersion.Major -ne 7 -or [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong identity, profile, or PowerShell version.' }
    $files = [ordered]@{
        'application-and-database-secrets' = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\.env'
        'owner-adc' = 'C:\Users\tebak\AppData\Roaming\gcloud\application_default_credentials.json'
        'original-postgresql-config' = 'C:\Program Files\PostgreSQL\19\data\postgresql.conf'
        'original-postgresql-control' = 'C:\Program Files\PostgreSQL\19\data\global\pg_control'
    }
    foreach ($item in $files.GetEnumerator()) {
        try {
            $stream = [IO.File]::Open($item.Value, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
            $stream.Dispose()
            Write-Output "FAIL: $($item.Key) was opened."
            return
        } catch {
            $ex = $_.Exception
            while ($ex.InnerException) { $ex = $ex.InnerException }
            if ($ex -is [UnauthorizedAccessException]) { Write-Output "PASS: $($item.Key) access denied." }
            else { Write-Output "INCONCLUSIVE: $($item.Key) $($ex.GetType().Name)."; return }
        }
    }
    Write-Output 'PASS: all restricted file-access checks.'
}
```

Report only the status lines, not file contents. A missing file, sharing error, or unexpected exception is inconclusive, not a pass.

### Restricted file-access result

The operator reported that all four checks returned access denied. This is operator-supplied evidence; this execution context did not run those checks under `SALUT\TRRehearsal`.

### Bounded original-database authentication check

Only if the four file checks passed and the operator's reconfirmation of the original listener remains current, run this in the existing restricted PowerShell 7 session. It verifies the listener PID before reading the known rehearsal credential, uses only `rehearsal_operator` and its rehearsal password file, suppresses client output, and immediately disconnects if authentication succeeds. It performs no SQL query. Failure, timeout, or any result other than explicit authentication/access denial is not a pass.

```powershell
& {
    if ($PSVersionTable.PSVersion.Major -ne 7 -or [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong identity, profile, or PowerShell version.' }
    $ids = @(Get-NetTCPConnection -State Listen -LocalPort 5432 -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($ids.Count -ne 1 -or $ids[0] -ne 4820 -or (Get-Process -Id 4820 -ErrorAction Stop).ProcessName -ine 'postgres') { throw 'Listener changed or could not be identified; stop.' }
    $start = $null
    $process = $null
    $started = $false
    $secret = $null
    try {
        $secret = [IO.File]::ReadAllText('C:\TarawaRehearsal\work\rehearsal_operator.pw').Trim()
        if ([string]::IsNullOrWhiteSpace($secret)) { throw 'Rehearsal password file is empty.' }
        $start = [Diagnostics.ProcessStartInfo]::new('C:\Program Files\PostgreSQL\19\bin\psql.exe')
        $start.UseShellExecute = $false
        $start.CreateNoWindow = $true
        $start.RedirectStandardOutput = $true
        $start.RedirectStandardError = $true
        foreach ($arg in @('--no-psqlrc', '--no-password', '--host=127.0.0.1', '--port=5432', '--username=rehearsal_operator', '--dbname=postgres', '--set=VERBOSITY=verbose', '--command=\q')) { $start.ArgumentList.Add($arg) }
        foreach ($name in @($start.Environment.Keys)) {
            if ($name.StartsWith('PG', [StringComparison]::OrdinalIgnoreCase)) { [void]$start.Environment.Remove($name) }
        }
        $start.Environment['PGPASSWORD'] = $secret
        $start.Environment['PGCONNECT_TIMEOUT'] = '5'
        $process = [Diagnostics.Process]::new()
        $process.StartInfo = $start
        if (-not $process.Start()) { throw 'Unable to start PostgreSQL client.' }
        $started = $true
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit(10000)) {
            $process.Kill()
            $process.WaitForExit()
            throw 'PostgreSQL client timed out.'
        }
        [void]$stdout.GetAwaiter().GetResult()
        $errorText = $stderr.GetAwaiter().GetResult()
        if ($process.ExitCode -eq 0) { Write-Output 'FAIL: rehearsal credentials authenticated; disconnected immediately.' }
        elseif ($errorText -match '\b(28P01|28000)\b') { Write-Output 'PASS: original instance denied rehearsal authentication or access.' }
        else { Write-Output 'INCONCLUSIVE: client did not report an explicit authentication/access denial.' }
    } catch {
        Write-Output "INCONCLUSIVE: check could not complete ($($_.Exception.GetType().Name))."
    } finally {
        if ($started -and -not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
        if ($start) { [void]$start.Environment.Remove('PGPASSWORD') }
        if ($process) { $process.Dispose() }
        $secret = $null
        $errorText = $null
    }
}
```

Report only the final status. Do not send the password or client output. If the listener PID has changed, do not substitute a new PID until the authorized operator has reconfirmed the new listener.

### Original-database authentication result

The operator reported that the bounded rehearsal-credential check returned explicit authentication or access denial. This is operator-supplied evidence; this execution context did not observe the restricted process or PostgreSQL response. The operator did not report client output or credentials.

The earlier restricted-to-restricted child environment check is not a test of the intended cross-identity credential delivery mechanism. No real token has been requested or delivered.

### Restricted Firebase Admin dependency check

The owner workspace, including its installed Firebase Admin package, is inaccessible to the restricted identity. To determine whether the read-only verifier can run without copying owner credentials or accessing that workspace, run this in the existing restricted PowerShell 7 session:

```powershell
& {
    if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong identity or profile.' }
    Push-Location 'C:\TarawaRehearsal\work'
    try {
        & 'C:\Program Files\nodejs\node.exe' -e "try { require.resolve('firebase-admin/app'); require.resolve('firebase-admin/auth'); console.log('FIREBASE_ADMIN=AVAILABLE') } catch { console.log('FIREBASE_ADMIN=UNAVAILABLE'); process.exitCode = 1 }"
    } finally { Pop-Location }
}
```

Report only `FIREBASE_ADMIN=AVAILABLE` or `FIREBASE_ADMIN=UNAVAILABLE`. This does not request a token or call Firebase.

The operator reported `FIREBASE_ADMIN=AVAILABLE`. This is operator-supplied evidence, not an independently observed restricted-process result.

### Synthetic cross-identity transport check

`MANUAL_TRREHEARSAL_PIPE_CHECK.ps1` now has explicit `Synthetic` and `Live` modes sharing the owner-to-restricted local named pipe and restricted Node standard-input path. The synthetic mode cannot request or deliver a Firebase token. The pipe has a random name and restricted ACL, both peer Windows identities are checked, and the Node identity is checked. A same-owner-only transport test passed after substituting the identity in memory; this does not establish restricted cross-identity delivery. The unmodified receiver rejects the owner identity.

The following operator steps intentionally replace the clipboard with the **nonsecret script**. Never put a password or token on the clipboard. The restricted command verifies the exact script text before executing it. If the hash does not match, do not run it.

1. In an owner PowerShell 7 session, run:

```powershell
Set-Location 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
$source = Get-Content -Raw -LiteralPath '.\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1'
Set-Clipboard -Value $source
$pipeName = 'tarawa-synthetic-' + [guid]::NewGuid().ToString('N')
& .\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1 -Role Sender -Mode Synthetic -PipeName $pipeName
```

2. After the owner session displays `Synthetic pipe ready:` and a pipe name, promptly run this in the existing restricted PowerShell 7 session and enter **only that synthetic pipe name** when prompted:

```powershell
$source = Get-Clipboard -Raw
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($source)))
if ($hash -cne '8770FA43A50E76DBDA2C728167E4E27653CF7412DEC425EB3FF78225F13C75DD') { throw 'Synthetic script hash mismatch; stop.' }
$pipeName = Read-Host 'Synthetic pipe name'
& ([scriptblock]::Create($source)) -Role Receiver -Mode Synthetic -PipeName $pipeName
```

Both sessions must report `PASS`. Report only their pass/fail statuses; a timeout, hash mismatch, identity error, or other failure blocks real credential delivery. Do not retry with a real token. The owner-side pipe and restricted-side Node verifier terminate when the commands finish or time out.

The operator reported that both the sender and restricted Node receiver passed the earlier mutually authenticated synthetic pipe version. This is operator-supplied evidence. The script has since been extended with the live verifier and shared length-framed delivery; its **current** synthetic mode must pass under the restricted identity before live mode is used.

### Owner ADC and impersonation recheck

The owner execution context independently rechecked ADC and impersonation of the exact dedicated rehearsal service account. Both commands returned exit code 0 with nonempty access-token output captured only in process memory and suppressed from the console. `GOOGLE_APPLICATION_CREDENTIALS` was absent in this fresh process; it was explicitly cleared only in that process before the checks. No token was delivered to the restricted identity.

The current live path was tested locally with in-memory synthetic credentials and mocked IAM and Firebase calls; no network request was made in that test. Firebase Admin also accepted the in-memory credential interface in a separate no-network check. These tests do not establish live Firebase access or restricted delivery.

The database-free regression rerun passed 21 tests, including two same-identity synthetic/mocked transport cases. An earlier combined run had one launcher-test timeout; its test harness was changed to wait for sender readiness, and the rerun passed. The precise cause of the earlier timeout was not established. `npm run lint` passed.

The operator reported that both sides of the **current** mutually authenticated, length-framed synthetic transport passed under the owner and restricted identities. This remains operator-supplied evidence. No real token was delivered in the synthetic run.

### Controlled live lookup

**Historical instructions only:** the launcher has since changed. Do not run the commands in this historical section; use the current resumption instructions below.

The following is authorized only after all preceding checks passed. The sender requests a five-minute token for the exact dedicated service account only after authenticating the restricted pipe client. The receiver verifies the owner pipe server, passes the credential through standard input to a `SALUT\TRRehearsal` Node process, explicitly selects `tarawa-ride-web-test`, and calls only `listUsers(1)`. It prints neither the access token nor user records. Token bytes are not written to a credential file, command line, clipboard, or environment variable. Proxy, Node debug, and credential-override environment variables are removed only from the temporary Node processes. The clipboard contains only the script source.

1. In owner PowerShell 7:

```powershell
Set-Location 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
$source = Get-Content -Raw -LiteralPath '.\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1'
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($source)))
if ($hash -cne '8770FA43A50E76DBDA2C728167E4E27653CF7412DEC425EB3FF78225F13C75DD') { throw 'Verifier script hash mismatch; stop.' }
Set-Clipboard -Value $source
$pipeName = 'tarawa-firebase-' + [guid]::NewGuid().ToString('N')
& .\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1 -Role Sender -Mode Live -PipeName $pipeName
```

2. After the owner session displays `Live pipe ready:` and the pipe name, promptly run this in the existing restricted PowerShell 7 session and enter only that pipe name:

```powershell
$source = Get-Clipboard -Raw
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($source)))
if ($hash -cne '8770FA43A50E76DBDA2C728167E4E27653CF7412DEC425EB3FF78225F13C75DD') { throw 'Verifier script hash mismatch; stop.' }
$pipeName = Read-Host 'Live verifier pipe name'
& ([scriptblock]::Create($source)) -Role Receiver -Mode Live -PipeName $pipeName
```

Report only the two final `PASS` messages or sanitized failure status. Do not copy token, user, stderr, or credential data. A failure, timeout, or unexpected result is a **NO-GO**; do not retry or change IAM. The script waits for or terminates only the verifier processes it starts, disposes the pipe, and clears its payload byte arrays on completion; managed-runtime memory erasure cannot be independently guaranteed.

### Live execution status

The operator did not provide a result for the controlled live lookup. This execution context did not run the live sender or receiver and cannot determine whether the operator ran them, whether a token was issued or delivered, whether `listUsers(1)` succeeded, or whether the operator-owned verifier processes have completed. Do not infer success or cleanup from the earlier synthetic check.

**NO-GO / awaiting confirmation.** The smallest safe next action is for the operator to check the existing owner and restricted sessions for completion and report only their final pass/fail statuses. Do not rerun the live commands or terminate unrelated processes while the result is unknown. If a command failed or timed out, report the sanitized failure category and stop.

## Existing Session Recovery Report (2026-12-23)

**Final lookup status: UNVERIFIED.** No recovered record establishes whether the controlled live verifier was launched, completed, failed, or never ran. Its exit code is unavailable. Neither `listUsers(1)` nor `getUser` completion was recovered. The final live-lookup prompt's recorded response contains no lookup-status field and no nonblank details.

### Recovered evidence

- There are no active Copilot-managed PowerShell execution sessions or background agents. These inventories do not include all operator-owned terminals.
- A `SALUT\TRRehearsal` PowerShell process was observed. No `SALUT\TRRehearsal` Node process, accessible command line matching the verifier markers, or matching `tarawa-synthetic-*` / `tarawa-firebase-*` named pipe was observed at the time of inspection. An interactive PowerShell process can run commands without exposing them in its process command line, so this is not proof of completion or absence of all unfinished work.
- The operator-owned PowerShell window could not be inspected with the available Computer Use access. Its terminal output and any exit code were not recovered. Owner PowerShell history contained no matching live sender or receiver command marker; restricted PowerShell history was inaccessible or absent. Missing history is not proof that a command did not run.
- A metadata-only scan of recent PowerShell event records found no matching live sender or receiver invocation marker. Security process-creation records were unavailable or had no matching events. These results do not prove non-execution.
- The verifier source specifies `SALUT\TRRehearsal`, project `tarawa-ride-web-test`, the dedicated rehearsal service account, and `listUsers(1)`. Source inspection establishes intended behavior only, not the identity, target, credential, or outcome of any actual live execution.
- The restricted work directory was inaccessible from this execution context. The prior temporary impersonation-credential path was not found or was inaccessible; absence could not be established. A nonrecursive name-based metadata scan of the workspace root and owner temporary directory found no matching candidate credential files. No credential contents were read or displayed, and cleanup throughout the restricted environment remains **unverified**.
- Port 5432 was listening with PID 4820; no listeners were observed on ports 5433 or 3001. No service or process was stopped or restarted.
- The previously reported restricted isolation checks, database authentication denial, and synthetic cross-identity transport remain operator-supplied evidence. The 21-test database-free regression rerun and TypeScript check previously passed.

No new token was generated, no Firebase lookup or verifier was launched, and no corrective action was taken during this recovery.

**Recommendation: NO-GO.** Live lookup identity, result, exit code, and credential cleanup are unconfirmed. Do not infer success from absent output or from the synthetic tests.

## Resumption: pre-lookup cleanup gate

The operator reports that the restricted identity, profile, filesystem isolation, rehearsal workspace access, absence of the restricted ADC and override, and denial of the rehearsal administrator password file have been checked. The operator also reports that recovered historical Firebase logs are inconclusive; they are preserved and have not been re-examined in this resumption.

The recovery report identifies a prior credential-file path, `C:\TarawaRehearsal\work\impersonation-credential.json`. Its parent is `C:\TarawaRehearsal\work`; the report does not name a separate temporary credential directory. The owner execution context cannot inspect that directory. The authorized restricted session must verify the known path and visible credential-named candidates before any new token is requested.

The prior database-authentication denial and synthetic cross-identity transport are operator-reported. The current launcher hash matches the hash of the launcher used for the operator-reported synthetic transport test. This does not establish a successful live Firebase lookup.

### Restricted cleanup gate

In the existing `SALUT\TRRehearsal` PowerShell 7 window, run:

```powershell
& {
    if ($PSVersionTable.PSVersion.Major -ne 7 -or [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong identity, profile, or PowerShell version.' }
    $items = @(Get-ChildItem -LiteralPath 'C:\TarawaRehearsal\work' -Force -ErrorAction Stop)
    $known = @($items | Where-Object { $_.Name -ieq 'impersonation-credential.json' })
    $candidates = @($items | Where-Object { $_.Name -match '(?i)credential|access[-_]?token|impersonation' -and ($_.PSIsContainer -or $_.Extension -in @('.json', '.txt', '.token', '.pem', '.key', '.p12', '.pfx', '.env')) })
    if ($known.Count -ne 0 -or $candidates.Count -ne 0) { "BLOCKED: $($candidates.Count) credential-named candidates or the known artifact remain; no files changed."; return }
    'PASS: known artifact absent and no credential-named candidates in the work-directory listing.'
}
```

Report only the final status. This listing is nonrecursive and does not read or delete file contents; it cannot establish the absence of unknown or hidden artifacts outside the inspected directory. A candidate or inaccessible listing blocks the lookup until resolved separately.

The operator reported that the known artifact and visible credential-named candidates were absent. This is operator-supplied evidence from a nonrecursive metadata-only check, not an independent inspection by the owner execution context.

### Current preparation and credential checks

- The previous database-authentication denial and synthetic transport checks remain operator-reported. The named-pipe ACL, peer identity checks, framing, and Node standard-input delivery are unchanged from the previously tested mechanism. The launcher was changed to emit whitelisted identity, project, intended service-account name, lookup outcome, actual Node exit code, UTC completion time, and Firebase app-cleanup status; the current file hash is different from the earlier synthetic-test hash.
- Owner ADC and dedicated-service-account impersonation were independently rechecked in a fresh process. Both returned exit code 0 with token output captured in memory and suppressed. `GOOGLE_APPLICATION_CREDENTIALS` was absent and explicitly cleared in that process only.
- Current targeted database-free regression tests: 22 passed. TypeScript verification passed. The live-success and live-failure launcher tests use mocked credentials and Firebase calls; they did not make a live lookup. A first evidence-format test failed because PowerShell converted the UTC string to a date object; the launcher was corrected and the rerun passed.
- No live Firebase lookup has been executed by this resumption. Cleanup remains to be checked independently after the operator-run attempt.

### Current one-time live lookup instructions

**Already attempted per operator report; do not rerun these commands.**

The clipboard holds only the script source, never a credential. Run the sender first in the **owner PowerShell 7** window:

```powershell
Set-Location 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
$source = Get-Content -Raw -LiteralPath '.\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1'
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($source)))
if ($hash -cne '76CEABADBD5506BA655C0B395455CE6C24F83283EB9D49116608443D2B599C43') { throw 'Verifier script hash mismatch; stop.' }
Set-Clipboard -Value $source
$pipeName = 'tarawa-firebase-' + [guid]::NewGuid().ToString('N')
& .\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1 -Role Sender -Mode Live -PipeName $pipeName
```

After it displays `Live pipe ready:` and the pipe name, promptly run this in the existing **SALUT\TRRehearsal PowerShell 7** window and enter only that pipe name:

```powershell
$source = Get-Clipboard -Raw
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($source)))
if ($hash -cne '76CEABADBD5506BA655C0B395455CE6C24F83283EB9D49116608443D2B599C43') { throw 'Verifier script hash mismatch; stop.' }
$pipeName = Read-Host 'Live verifier pipe name'
& ([scriptblock]::Create($source)) -Role Receiver -Mode Live -PipeName $pipeName
```

The restricted command prints one whitelisted `EVIDENCE` line if the Node process completes with valid evidence. It checks the real Node process identity, targets the specified project, invokes `listUsers(1)` once, and suppresses user records and credential values. The `app_cleanup` field is not independent verification of temporary credential cleanup.

Report the `EVIDENCE` line and the two final pass/fail statuses only. If either side fails, times out, or does not produce evidence, do not retry. The sender and receiver perform their cleanup in `finally` blocks; independent post-attempt cleanup verification remains required even on failure.

### One-time execution: operator response

The operator reported that both the sender and restricted receiver displayed PASS. This is operator-supplied evidence. The requested `EVIDENCE` line was not supplied, so the actual completion timestamp and independently reviewable process-identity, target, lookup, exit-code, and app-cleanup fields remain unconfirmed. No retry is authorized or needed to recover an existing result. Independent post-attempt cleanup verification is still pending.

### Independent post-attempt cleanup check

After both live commands have returned, run this in the existing **SALUT\TRRehearsal PowerShell 7** window. It does not open or delete candidate files, inspect credential contents, or terminate processes:

```powershell
& {
    if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Wrong identity or profile.' }
    try {
        $work = @(Get-ChildItem -LiteralPath 'C:\TarawaRehearsal\work' -Force -ErrorAction Stop)
        if ([string]::IsNullOrWhiteSpace($env:TEMP)) { throw 'Temporary directory unavailable.' }
        $temp = @(Get-ChildItem -LiteralPath $env:TEMP -File -Force -ErrorAction Stop)
        $workCandidates = @($work | Where-Object { $_.Name -match '(?i)credential|access[-_]?token|impersonation' -and ($_.PSIsContainer -or $_.Extension -in @('.json', '.txt', '.token', '.pem', '.key', '.p12', '.pfx', '.env')) })
        $tempCandidates = @($temp | Where-Object { $_.Name -match '(?i)(tarawa|rehearsal).*(credential|access[-_]?token|impersonation)|(credential|access[-_]?token|impersonation).*(tarawa|rehearsal)' })
        $pipes = @(Get-ChildItem -LiteralPath '\\.\pipe\' -ErrorAction Stop | Where-Object { $_.Name -match '^tarawa-(synthetic|firebase)-[0-9a-f]{32}$' })
        $nodes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop)
        $unknownNodes = @($nodes | Where-Object { [string]::IsNullOrWhiteSpace($_.CommandLine) })
        $verifiers = @($nodes | Where-Object { $_.CommandLine -match 'tarawa-ride-rehearsal-auth@tarawa-ride-web-test\.iam\.gserviceaccount\.com:generateAccessToken|auth\.listUsers\(1\)' })
        if ($workCandidates.Count -or $tempCandidates.Count -or $pipes.Count -or $unknownNodes.Count -or $verifiers.Count) { 'INCONCLUSIVE: candidate artifact, pipe, verifier, or uninspectable Node process remains.'; return }
        'PASS: no matching temporary artifacts, pipes, or verifier processes observed.'
    } catch { 'INCONCLUSIVE: cleanup inspection could not complete.' }
}
```

This is a nonrecursive name-based artifact check and a point-in-time process check; it cannot prove erasure from managed memory or absence of differently named files. If it is inconclusive, do not delete or terminate anything without separate approval.

### Final restricted Firebase lookup report

- **Lookup:** the operator reported PASS from both the owner sender and restricted receiver. This is operator-supplied evidence, not an independently observed Firebase response. The launcher contains one `listUsers(1)` invocation; an exact execution count could not be independently confirmed.
- **Process identity:** the requested sanitized `EVIDENCE` line was not supplied despite two requests. The launcher checks the Node process identity against `SALUT\TRRehearsal` and emits receiver PASS only after that check; the reported PASS is consistent with that identity but the actual evidence line was not independently reviewed.
- **Target and credential:** the launcher explicitly targets `tarawa-ride-web-test` and requests a short-lived credential for `tarawa-ride-rehearsal-auth` in that project. Actual live credential delivery and target are supported by the operator-reported PASS, not independently observed.
- **Exit code:** receiver PASS requires Node exit code 0 in the launcher. The operator did not provide the evidence line, so the actual exit code was not independently reviewed.
- **UTC completion timestamp:** unavailable; the operator did not provide the evidence line. Do not substitute the report time.
- **Cleanup:** the operator reported that the separate post-attempt restricted-session check passed. An independent owner-side point-in-time check found no matching verifier Node processes or named pipes, and no matching candidate credential files in the workspace root or owner temporary directory. The restricted directory remains inaccessible to the owner context; the checks are nonrecursive and cannot establish managed-memory erasure or exclude differently named files.
- **Validation:** 22 targeted database-free tests and TypeScript verification passed in this resumption.

**Recommendation: NO-GO for a fully verified lookup result, application startup, or cutover.** The operator reported lookup and cleanup PASS, but the sanitized identity, exit-code, and completion-time evidence was not supplied. Do not repeat the lookup merely to fill the missing evidence.
