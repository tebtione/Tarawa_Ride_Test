# Android Stage B2 Operator-Assisted Policy Review Report

## Status

**CHECKPOINT 1 PASS; CHECKPOINT 2 INCONCLUSIVE; CHECKPOINT 2A PASS FOR HISTORICAL AGGREGATION; CHECKPOINT 3 PASS FOR API AVAILABILITY ONLY.** The passes concern operator-reported inspections only, not independently collected runtime evidence. This review does not authorize the Stage B2 synthetic process probe. **Stage B1 remains INCOMPLETE** and its original canary cleanup remains formally deferred. The retained canary was not accessed in this session.

The [Stage B2 offline readiness report](ANDROID_STAGE_B2_OFFLINE_SECURITY_READINESS_REMEDIATION_REPORT.md) and its sidecar matched the supplied SHA-256 `99D4763C1CCC8AF4F4FB9F60FF8A477548F247494B1946CB8DD67BD29150C4F0`. Its 60 passed mock regressions were not rerun and do not establish runtime isolation or real process behavior.

## Baseline Review

- The [Stage B2 proposal](ANDROID_STAGE_B2_INDEPENDENT_PROCESS_COMPLETION_AUTHORIZATION_PROPOSAL.md) identifies one candidate restricted synthetic process and owner observer but marks execution NO-GO pending isolation, provenance, trusted observer path and handle-closure assurance.
- The fixture-only `classifyStageB2SyntheticFixture` in [STAGE_A_DEVICE_EVIDENCE.mjs](STAGE_A_DEVICE_EVIDENCE.mjs) returns runtime `INCONCLUSIVE` even for consistent simulated data. It does not enforce Windows policy or independently authenticate observations.
- The [prior Windows security report](ANDROID_OPERATOR_ASSISTED_WINDOWS_SECURITY_VERIFICATION_REPORT.md) records Windows 11 Home and operator-reported snapshots of owner and restricted account identities, groups, privileges and candidate directory ACLs. These are historical observations, not proof of the current token or effective access.
- No Stage B2 child, process observer, active network/permission probe or Android command was run in this review. No firewall, policy, account, ACL, ownership, privilege, registry, service or feature setting was changed.

## Policy Review Boundaries

The first operator checkpoint read Windows version, owner identity/elevation and active firewall-profile configuration. All three profiles reported outbound Allow. Profile defaults are **configured policy**, not proof of effective per-process isolation. Current outbound rule applicability, application-control policy, auditing, device/file restrictions and the restricted token remain **UNVERIFIED** in this review.

Checkpoint 2 stopped twice at its bounded-output safeguard; Checkpoint 2A aggregated the retained session data without another firewall query. Checkpoint 3 checks selected native entry points in an existing restricted session. Later checkpoints may inspect application-control status, auditing and selected filesystem/device policy metadata. None is authorized to run automatically. Do not query or print credential, token, private-key or sensitive environment-variable values.

| Resource / assurance | Current assessment |
|---|---|
| Network services and Firebase | **UNVERIFIED.** Profile defaults alone do not account for applicable outbound rules, child processes, loopback, IPC or credential availability. |
| Cloud credentials and production/rehearsal databases | **UNVERIFIED.** No stores, credentials, database or endpoint were accessed. Policy review cannot alone prove a child cannot access them. |
| Android / ADB | **UNVERIFIED.** No device or ADB access occurred. Read-only policy inspection cannot alone establish effective device, executable or IPC denial. |
| Retained canary and protected evidence | **UNVERIFIED for runtime isolation.** Prior single write-open denial was operator-reported and limited to one path. The canary and its contents were not accessed now. |
| Other files and processes | **UNVERIFIED.** Token, effective ACLs, inherited handles and device/process interfaces need a separately authorized design and runtime verification. |
| Parent-child assurance | **UNVERIFIED.** The existing observer checks a probe-specific SID, creation time, executable, arguments and exit, but does not independently establish a complete parent-child creation chain. A recorded parent PID can be reused or spoofed; console output alone is not provenance. |
| Handle lifecycle | **UNVERIFIED.** Native handle APIs may permit independent wait and exit observation, but no current process handle was opened for the proposed child. Successful actual completion or handle closure cannot be inferred from policy or mock tests. |

Free native candidates such as Windows Firewall/WFP, process handles, Windows audit policy and AppContainer-style isolation may be reviewed for feasibility on Windows 11 Home. Their availability, configuration, scope and effective behavior for this specific child are not established by their existence. No firewall rule, audit policy, account, feature or isolation boundary was changed.

## Operator Checkpoint 1: Host And Firewall Profiles

**PASS for inspection only.** The operator reported screenshot results from the following previously issued command; the screenshot itself was not independently inspected here. It reads identity, Windows edition/build and ActiveStore firewall profile defaults. Windows may generate ordinary audit activity.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
$os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
$profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore -ErrorAction Stop)
if ($profiles.Count -ne 3) { throw 'Firewall profile result incomplete; stop.' }
[pscustomobject]@{ Identity=$identity.Name; ElevatedAdministrator=$true; PowerShellVersion=$PSVersionTable.PSVersion.ToString(); Windows=$os.Caption; Version=$os.Version; Build=$os.BuildNumber } | Format-List
$profiles | Select-Object Name,Enabled,DefaultInboundAction,DefaultOutboundAction,AllowLocalFirewallRules,AllowLocalIPsecRules | Format-List
```

Expected: `SALUT\tebak`, `ElevatedAdministrator: True`, Windows edition/version/build, and three profiles named Domain, Private and Public with their configured values. No particular outbound value is assumed safe. Stop and return the complete nonsecret output if identity/elevation is wrong, a profile is missing or duplicated, access is denied, any value is unclear, or a command errors. Do not proceed to another checkpoint until the output is reviewed. No passwords, authentication tokens, private keys or environment-variable values are needed.

Operator-reported results: owner identity `SALUT\tebak`, SID guard passed, elevated administrator `True`, PowerShell `7.6.11`, Microsoft Windows 11 Home `10.0.26100`, build `26100`. Domain, Private and Public were each enabled, inbound `Block`, outbound `Allow`, `AllowLocalFirewallRules: True` and `AllowLocalIPsecRules: True`. All three expected profiles were returned and no errors were visible. This passes the inspection, not runtime network isolation: no specific outbound rule or boundary has yet been validated.

The previous pending version of this report and its sidecar matched SHA-256 `8A43D890B43DB7F4400756F4B35621D7F0391149C1CA8F6429E850A5ABEF7861` before this update.

## Operator Checkpoint 2: Candidate Outbound Rules

**INCONCLUSIVE.** The operator reports running this command twice in the existing elevated `SALUT\tebak` PowerShell 7 terminal. Both attempts stopped with `More than 50 candidate rules; stop without dumping results.` No candidate-rule summary was displayed on either attempt. The bounded-output safeguard functioned as designed; it establishes no firewall restriction. The original command is retained below as historical evidence, not an instruction to rerun it.

The verified previous version of this report and its checksum sidecar matched SHA-256 `B7F7D4648F0AA18B337B228C3784F5343ADD0A35AAD41B349D135CF31CD8600A` before this update.

The candidate logic deliberately treats missing, blank, non-`Any`, or otherwise unresolved package scope as potentially relevant; this can select many rules, including unrelated application rules. It also retains generic application block rules, potential executable/wildcard matches, unresolved program values, and rules explicitly mentioning the restricted SID. LocalUser is only checked for a literal SID reference; group membership, SDDL meaning and applicability remain unresolved. Other scoped filters are labeled coarsely, not established as applicable. The subsequently reported snapshot classified package scope as missing or unresolved for every rule, explaining the excessive candidate count under this conservative logic; it does not establish why Windows returned those values.

The prior command collapsed exact executable and wildcard matches into `CandidateMatch`, and collapsed other program cases into `OtherOrUnresolved`. Thus the retained rows cannot determine the exact-match count, or reliably separate missing from other program scope. Missing or non-`Any` package scope is also not proof of an applicable boundary. Generic allow and other-application rules were counted but excluded from the rows; their details cannot be recovered from those counts. The original command read enabled outbound ActiveStore rules and their associated filters; it did not test runtime enforcement.

```powershell
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Wrong owner identity or unelevated token.' }
if ($PSVersionTable.PSVersion.Major -ne 7) { throw 'PowerShell 7 required.' }
$target = 'C:\Program Files\PowerShell\7\pwsh.exe'
$restrictedSid = 'S-1-5-21-2370088039-1672668210-2177582017-1004'
function ScopeLabel($value) {
	$values = @($value | Where-Object { $null -ne $_ })
	if ($values.Count -eq 0) { return 'MissingOrUnresolved' }
	if (@($values | Where-Object { [string]$_ -notin @('Any', '*') }).Count -eq 0) { return 'Any' }
	return 'RestrictedOrUnresolved'
}
function RequiredFilter($rule, $command) {
	$result = @($rule | & $command -ErrorAction Stop)
	if ($result.Count -ne 1) { throw "Incomplete or ambiguous $command result; stop." }
	return $result[0]
}
function RequiredProperty($object, $name) {
	if ($null -eq $object.PSObject.Properties[$name]) { throw "Missing filter property $name; stop." }
	return $object.$name
}
$rules = @(Get-NetFirewallRule -PolicyStore ActiveStore -Enabled True -Direction Outbound -ErrorAction Stop)
$rows = @()
$genericAllows = 0
$otherApplications = 0
foreach ($rule in $rules) {
	$app = RequiredFilter $rule 'Get-NetFirewallApplicationFilter'
	$security = RequiredFilter $rule 'Get-NetFirewallSecurityFilter'
	$program = [string](RequiredProperty $app 'Program')
	$package = RequiredProperty $app 'Package'
	$localUser = RequiredProperty $security 'LocalUser'
	$localUserText = [string]$localUser
	$accountMentioned = $localUserText.IndexOf($restrictedSid, [StringComparison]::OrdinalIgnoreCase) -ge 0
	$expanded = [Environment]::ExpandEnvironmentVariables($program)
	$generic = $program -in @('Any', '*')
	$candidate = $expanded -ieq $target -or ($program.IndexOfAny([char[]]'*?') -ge 0 -and $target -like $expanded)
	$uncertainApp = [string]::IsNullOrWhiteSpace($program) -or $expanded.Contains('%') -or (ScopeLabel $package) -ne 'Any'
	if (-not ($generic -or $candidate -or $uncertainApp -or $accountMentioned)) { $otherApplications++; continue }
	if ($rule.Action -eq 'Allow' -and $generic -and -not $accountMentioned -and -not $uncertainApp) { $genericAllows++; continue }
	$service = RequiredFilter $rule 'Get-NetFirewallServiceFilter'
	$address = RequiredFilter $rule 'Get-NetFirewallAddressFilter'
	$port = RequiredFilter $rule 'Get-NetFirewallPortFilter'
	$interface = RequiredFilter $rule 'Get-NetFirewallInterfaceFilter'
	$interfaceType = RequiredFilter $rule 'Get-NetFirewallInterfaceTypeFilter'
	$rows += [pscustomobject]@{
		Action = [string]$rule.Action
		Profile = if ([string]$rule.Profile -match '^(Any|Domain|Private|Public|Domain, Private|Domain, Public|Private, Public|Domain, Private, Public)$') { [string]$rule.Profile } else { 'OtherOrUnresolved' }
		Program = if ($generic) { 'Any' } elseif ($candidate) { 'CandidateMatch' } else { 'OtherOrUnresolved' }
		Package = ScopeLabel $package
		Service = ScopeLabel (RequiredProperty $service 'Service')
		LocalUser = if ($accountMentioned) { 'RestrictedSidMentioned' } else { ScopeLabel $localUser }
		RemoteUser = ScopeLabel (RequiredProperty $security 'RemoteUser')
		RemoteMachine = ScopeLabel (RequiredProperty $security 'RemoteMachine')
		Authentication = ScopeLabel (RequiredProperty $security 'Authentication')
		Encryption = ScopeLabel (RequiredProperty $security 'Encryption')
		LocalAddress = ScopeLabel (RequiredProperty $address 'LocalAddress')
		RemoteAddress = ScopeLabel (RequiredProperty $address 'RemoteAddress')
		Protocol = ScopeLabel (RequiredProperty $port 'Protocol')
		LocalPort = ScopeLabel (RequiredProperty $port 'LocalPort')
		RemotePort = ScopeLabel (RequiredProperty $port 'RemotePort')
		Interface = ScopeLabel (RequiredProperty $interface 'InterfaceAlias')
		InterfaceType = ScopeLabel (RequiredProperty $interfaceType 'InterfaceType')
	}
}
if ($rows.Count -gt 50) { throw 'More than 50 candidate rules; stop without dumping results.' }
[pscustomobject]@{ Status='INSPECTION_ONLY'; EnabledOutboundRules=$rules.Count; CandidateRows=$rows.Count; GenericAllowsOmitted=$genericAllows; OtherApplicationRulesOmitted=$otherApplications } | Format-List
for ($index = 0; $index -lt $rows.Count; $index++) {
	[pscustomobject]@{ CandidateNumber=$index + 1 } | Format-List
	$rows[$index] | Format-List
}
```

Expected: `INSPECTION_ONLY`, counts and at most 50 coarse candidate rows; zero rows is a possible result. A row is not a verdict that the rule applies to the restricted child. `Any` is literal filter scope, while other labels may include unresolved or narrower conditions. Generic allows and rules for other applications are counted, not dumped. Explicit account membership, wildcard/path equivalence, service/package identity, profile activation, IPsec, WFP, other filtering layers, loopback and IPC remain unresolved. Rule filters alone do not prove an effective network boundary or runtime enforcement.

- **PASS:** the owner identity/elevation guard passes, every query and filter succeeds, output is bounded and comprehensible, and the operator returns the complete nonsecret output. This passes inspection only.
- **FAIL:** an observed candidate demonstrably lacks the required scope for a claimed restriction, or the inspection cannot meet a required condition. Do not infer a comprehensive effective-policy failure from a partial list.
- **INCONCLUSIVE:** missing/ambiguous filters, no comprehensive applicable block, uncertain identities or boundaries, omitted relevant rules, conflicting rules, unavailable output, or runtime-enforcement claims. Zero rows is not proof of isolation.
- **Stop:** wrong identity/elevation, an error, access denied, more than 50 candidate rows, missing or unclear output, unexpected sensitive information, or any request to change policy or run a network/process test. Do not share sensitive information. Return the nonsecret output and await review; do not proceed to another checkpoint.

## Operator Checkpoint 2A: Retained Snapshot Aggregation

**PASS for historical snapshot aggregation only**, based on operator-provided screenshot results; the screenshot itself was not independently inspected. The following previously issued command checked expected session variables and emitted fixed-category aggregates without another firewall query. Its checks cannot authenticate retained data or establish collection time. It is retained as historical evidence, not an instruction to rerun it.

```powershell
& {
	$ErrorActionPreference = 'Stop'
	$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
	$principal = [Security.Principal.WindowsPrincipal]::new($identity)
	if ($identity.Name -ine 'SALUT\tebak' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1001' -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or $PSVersionTable.PSVersion.Major -ne 7) { throw 'Wrong account, elevation or PowerShell version; stop.' }
	$names = @('rows', 'rules', 'genericAllows', 'otherApplications')
	$retained = @{}
	foreach ($name in $names) {
		$variable = Get-Variable -Name $name -Scope Global -ErrorAction SilentlyContinue
		if ($null -eq $variable -or $null -eq $variable.Value) { throw 'Required session variables unavailable; stop.' }
		$retained[$name] = $variable.Value
	}
	if ($retained.rows -isnot [array] -or $retained.rules -isnot [array] -or $retained.genericAllows -isnot [int] -or $retained.otherApplications -isnot [int]) { throw 'Unexpected snapshot variable types; stop.' }
	$snapshotRows = $retained.rows
	$ruleCount = $retained.rules.Count
	if ($snapshotRows.Count -le 50 -or $retained.genericAllows -lt 0 -or $retained.otherApplications -lt 0 -or ($snapshotRows.Count + $retained.genericAllows + $retained.otherApplications) -ne $ruleCount) { throw 'Snapshot counts inconsistent; stop.' }
	function CountSnapshot($field, [string[]]$allowed) {
		$counts = [ordered]@{}
		foreach ($label in $allowed) { $counts[$label] = 0 }
		foreach ($row in $snapshotRows) {
			$property = $row.PSObject.Properties[$field]
			if ($null -eq $property -or $null -eq $property.Value -or $allowed -cnotcontains [string]$property.Value) { throw 'Unexpected snapshot row schema or value; stop.' }
			$counts[[string]$property.Value]++
		}
		return (($allowed | ForEach-Object { "${_}=$($counts[$_])" }) -join '; ')
	}
	$scope = @('Any', 'RestrictedOrUnresolved', 'MissingOrUnresolved')
	$summary = [ordered]@{
		Status = 'HISTORICAL_UNAUTHENTICATED_SNAPSHOT_ONLY'
		EnabledOutboundRules = $ruleCount
		CandidateRows = $snapshotRows.Count
		GenericAllowsOmitted = $retained.genericAllows
		OtherApplicationRulesOmitted = $retained.otherApplications
		Action = CountSnapshot 'Action' @('Allow', 'Block')
		Program = CountSnapshot 'Program' @('Any', 'CandidateMatch', 'OtherOrUnresolved')
		ExactExecutableMatches = 'UNAVAILABLE_CANDIDATE_MATCH_INCLUDES_WILDCARDS'
		Package = CountSnapshot 'Package' $scope
		LocalUser = CountSnapshot 'LocalUser' @('Any', 'RestrictedSidMentioned', 'RestrictedOrUnresolved', 'MissingOrUnresolved')
		Profile = CountSnapshot 'Profile' @('Any', 'Domain', 'Private', 'Public', 'Domain, Private', 'Domain, Public', 'Private, Public', 'Domain, Private, Public', 'OtherOrUnresolved')
		Service = CountSnapshot 'Service' $scope
		RemoteUser = CountSnapshot 'RemoteUser' $scope
		RemoteMachine = CountSnapshot 'RemoteMachine' $scope
		Authentication = CountSnapshot 'Authentication' $scope
		Encryption = CountSnapshot 'Encryption' $scope
		LocalAddress = CountSnapshot 'LocalAddress' $scope
		RemoteAddress = CountSnapshot 'RemoteAddress' $scope
		Protocol = CountSnapshot 'Protocol' $scope
		LocalPort = CountSnapshot 'LocalPort' $scope
		RemotePort = CountSnapshot 'RemotePort' $scope
		Interface = CountSnapshot 'Interface' $scope
		InterfaceType = CountSnapshot 'InterfaceType' $scope
	}
	[pscustomobject]$summary | Format-List
}
```

Expected: fixed aggregate fields headed `HISTORICAL_UNAUTHENTICATED_SNAPSHOT_ONLY`, a candidate count above 50, omission counts, and categorical counts per candidate row. Counts are separate dimensions and can overlap across dimensions. The profile categories show configured profile labels, not active profile coverage. `CandidateMatch` is an upper bound on exact matches, not an exact-match count. Counts of `Any` program exclude generic allows omitted by the original command. The omitted other-application category can include rules applicable through unresolved account/group or boundary relationships. The snapshot is not fresh policy evidence, and no data from the first attempt is assumed retained.

- **PASS:** the same session and unchanged variables are operator-confirmed, all guard, type, consistency and schema checks succeed, and bounded nonsecret aggregates are returned. This passes snapshot aggregation only.
- **FAIL:** the command detects inconsistent counts, unexpected types or schema, or wrong identity/elevation; stop without treating the data as valid.
- **INCONCLUSIVE:** variables are unavailable, provenance or completeness cannot be confirmed, category meaning is ambiguous, or any restriction or runtime-enforcement claim is made from these aggregates. No count by itself proves an effective block.
- **Stop:** any error, missing or changed variables, unexpected output or sensitive information, or request to query policy, modify settings, or run a network/process test. Do not disclose sensitive information or rerun enumeration; return only nonsecret output and await review.

Operator-reported output, with no visible errors:

| Field | Reported aggregate |
|---|---|
| Status | `HISTORICAL_UNAUTHENTICATED_SNAPSHOT_ONLY` |
| Enabled outbound / candidate / generic allows omitted / other applications omitted | 165 / 165 / 0 / 0 |
| Action | Allow 165; Block 0 |
| Program | Any 90; CandidateMatch 0; OtherOrUnresolved 75 |
| Exact executable matches | `UNAVAILABLE_CANDIDATE_MATCH_INCLUDES_WILDCARDS` |
| Package | Any 0; RestrictedOrUnresolved 0; MissingOrUnresolved 165 |
| LocalUser | Any 162; RestrictedSidMentioned 0; RestrictedOrUnresolved 3; MissingOrUnresolved 0 |
| Profile | Any 33; Domain 6; Private 16; Public 10; Domain, Private 9; Domain, Public 0; Private, Public 2; Domain, Private, Public 89; OtherOrUnresolved 0 |
| Service | Any 132; RestrictedOrUnresolved 33; MissingOrUnresolved 0 |
| RemoteUser / RemoteMachine | Each: Any 165; RestrictedOrUnresolved 0; MissingOrUnresolved 0 |
| Authentication / Encryption | Each: Any 0; RestrictedOrUnresolved 165; MissingOrUnresolved 0 |
| LocalAddress | Any 164; RestrictedOrUnresolved 1; MissingOrUnresolved 0 |
| RemoteAddress | Any 139; RestrictedOrUnresolved 26; MissingOrUnresolved 0 |
| Protocol | Any 93; RestrictedOrUnresolved 72; MissingOrUnresolved 0 |
| LocalPort / RemotePort | Each: Any 139; RestrictedOrUnresolved 26; MissingOrUnresolved 0 |
| Interface / InterfaceType | Each: Any 165; RestrictedOrUnresolved 0; MissingOrUnresolved 0 |

These are unauthenticated historical aggregates, not fresh or complete effective-policy evidence. They do not establish exact executable applicability, account-group applicability, actual enforcement, or an isolation boundary. The firewall evidence does not establish enforced outbound network isolation. Do not repeat the firewall enumeration.

The previous report and checksum sidecar matched SHA-256 `FC83ED594C023E6AC4F32BBA38615648EA7A01ED927C949AF187B770E504CA5B` before this update.

## Native Isolation Assessment

The [historical Windows security review](ANDROID_OPERATOR_ASSISTED_WINDOWS_SECURITY_VERIFICATION_REPORT.md) records an operator-reported restricted runas token with the expected SID, no administrator elevation, ten reported groups and five privilege states; only `SeChangeNotifyPrivilege` was reported enabled. This is evidence for that token at that time, not the current token or effective access. Do not repeat the group and privilege inspection merely to restate it.

The missing evidence includes whether an existing restricted session is still available, whether the proposed native interfaces are present, whether a constrained child can actually be created in an approved boundary, and whether its effective network, filesystem, credential, device, IPC and inherited-handle access meets the required restrictions. API availability alone answers only part of feasibility.

- **Restricted tokens:** Windows provides native token-restriction mechanisms, but the historical ordinary non-admin token is not proof of a specifically restricted token. Restricted SIDs and removed privileges do not by themselves deny all network, filesystem, broker, device or inherited-handle access. Construction and effective access remain unverified.
- **AppContainer:** native AppContainer APIs and security-capability process attributes are potential no-paid-software building blocks, subject to host support and a separately designed capability, filesystem, broker, loopback and IPC boundary. API exports do not prove the PowerShell child can be launched there or that it has no escape paths; no AppContainer profile or child is created here.
- **Job Objects:** native jobs can support process lifecycle and resource controls. A job alone is not a security sandbox and does not establish network or filesystem isolation.
- **Feasibility decision:** an enforceable narrow boundary without paid software or system-wide firewall changes is **not yet established**. AppContainer plus appropriately restricted tokens and carefully controlled handles/ACLs may be candidates, but require a separately authorized design and effective runtime validation without weakening existing controls. The current review changes no policies or ACLs.

An independently authorized offline synthetic track could be assessed separately from Stage B2, but is **not approved or ready on current evidence**. Its owner must define and verify its own host and, if applicable, emulator/device isolation, deny live services and credentials, prevent protected evidence publication, address retained evidence and Stage B1 obligations without accessing the canary, and approve a scoped plan. Offline fixture-only work does not establish Android runtime behavior; physical Android testing remains NO-GO pending separate review. No such testing is authorized by this report.

## Operator Checkpoint 3: Native Entry-Point Availability

**PASS for API availability only**, based on operator-provided screenshot results; the screenshot itself was not independently inspected. The following previously issued command checked identity and loaded named System32 libraries temporarily into the existing restricted PowerShell process to check export names, then released those loader references. It is retained as historical evidence, not an instruction to rerun it. It did not invoke those native APIs, create a token, profile, job or child process, test network access, inspect the canary, or change policy.

```powershell
& {
	$ErrorActionPreference = 'Stop'
	$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
	$principal = [Security.Principal.WindowsPrincipal]::new($identity)
	if ($identity.Name -ine 'SALUT\TRRehearsal' -or $identity.User.Value -ne 'S-1-5-21-2370088039-1672668210-2177582017-1004' -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or $PSVersionTable.PSVersion.Major -ne 7) { throw 'Wrong account, elevation or PowerShell version; stop.' }
	$checks = [ordered]@{
		'advapi32.dll' = @('CreateRestrictedToken')
		'userenv.dll' = @('CreateAppContainerProfile', 'DeriveAppContainerSidFromAppContainerName')
		'kernel32.dll' = @('CreateJobObjectW', 'AssignProcessToJobObject', 'InitializeProcThreadAttributeList', 'UpdateProcThreadAttribute')
	}
	$results = [ordered]@{ Status = 'ENTRY_POINTS_ONLY'; Identity = $identity.Name; ElevatedAdministrator = $false; Process64Bit = [Environment]::Is64BitProcess }
	foreach ($library in $checks.Keys) {
		$handle = [System.Runtime.InteropServices.NativeLibrary]::Load([System.IO.Path]::Combine([Environment]::SystemDirectory, $library))
		try {
			foreach ($name in $checks[$library]) {
				$address = [IntPtr]::Zero
				$results[$name] = [System.Runtime.InteropServices.NativeLibrary]::TryGetExport($handle, $name, [ref]$address)
			}
		} finally {
			[System.Runtime.InteropServices.NativeLibrary]::Free($handle)
		}
	}
	[pscustomobject]$results | Format-List
}
```

Expected: `ENTRY_POINTS_ONLY`, `SALUT\TRRehearsal`, `ElevatedAdministrator: False`, process architecture and one Boolean per named entry point. `True` indicates only that the export was found in the loaded library. `False`, a 32-bit process, missing library or unavailable session does not establish whether an alternative native implementation exists.

- **PASS:** correct unelevated identity and PowerShell version, a 64-bit process, all queries complete, expected bounded output is returned, and all listed exports are `True`. This passes entry-point availability only.
- **FAIL:** identity/elevation guard fails or an entry point is explicitly absent. Do not infer a comprehensive feasibility failure from one absent export.
- **INCONCLUSIVE:** session unavailable, library load/query error, 32-bit process, ambiguous output, or any claim about effective access or runtime isolation. A `True` export cannot establish actual permission to use an API.
- **Stop:** any guard failure or error, unavailable terminal, unexpected output, or any request to create a token/profile/job/process, access sensitive data, change policy or run a network/device test. Return nonsecret output and await review.

Operator-reported output: `ENTRY_POINTS_ONLY`, identity `SALUT\TRRehearsal`, `ElevatedAdministrator: False`, `Process64Bit: True`; restricted SID and PowerShell 7 guards passed. `CreateRestrictedToken`, `CreateAppContainerProfile`, `DeriveAppContainerSidFromAppContainerName`, `CreateJobObjectW`, `AssignProcessToJobObject`, `InitializeProcThreadAttributeList`, and `UpdateProcThreadAttribute` each returned `True`; no errors were visible. These export names do not prove that the APIs can be used successfully or establish runtime isolation, parent-child provenance or process-handle closure.

Before this update, this report and its checksum sidecar matched SHA-256 `0E43F86B8D7FB681572A5F06EECC284F0225E6D4CDB82BE6812BCC897C7D7CC0`. The [native feasibility assessment](ANDROID_STAGE_B2_NATIVE_ISOLATION_FEASIBILITY_ASSESSMENT.md) and [independent offline Android assessment](ANDROID_INDEPENDENT_OFFLINE_TESTING_READINESS_ASSESSMENT.md) record the proposed next review and unchanged execution gates.

## Readiness Decisions

1. **Runtime isolation: NO-GO.** No effective per-process network, credential, filesystem, device or IPC restriction has been demonstrated.
2. **Parent-child assurance: NO-GO.** Trusted creation provenance and PID-reuse protection are not operationally verified for this flow.
3. **Process-handle lifecycle: NO-GO.** Actual wait, exit and observer-owned handle closure have not been independently observed.
4. **Request separately authorized runtime verification: NO-GO pending policy review and an approved isolated disposable test plan.** A read-only profile listing cannot resolve the runtime blockers.
5. **Actual Stage B2 execution: NO-GO.** No process probe is authorized by this report.
6. **Protected evidence publication: NO-GO.** The publication boundary remains disabled and unverified.
7. **Physical Android testing: NO-GO.** Required security and independent evidence remain incomplete.

The minimum path toward physical testing is to complete the staged policy review, separately authorize and validate an effective isolated disposable runtime boundary and trusted process/handle observation, resolve protected evidence publication and required audit evidence, and obtain separate physical-test authorization. Preserve Stage B1 as INCOMPLETE unless its cleanup requirement is resolved or the responsible security authority explicitly changes the applicable acceptance policy.