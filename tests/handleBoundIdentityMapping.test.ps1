$ErrorActionPreference = 'Stop'

if (-not $IsWindows) { throw 'Windows is required.' }
$volume = Get-Volume -DriveLetter C -ErrorAction Stop
if ($volume.FileSystem -ne 'NTFS' -or $volume.HealthStatus -ne 'Healthy') { throw 'Healthy NTFS is required.' }
$temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if (-not $temporaryRoot.StartsWith('C:\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected temporary volume.' }
$temporaryItem = Get-Item -LiteralPath $temporaryRoot -Force -ErrorAction Stop
if (-not $temporaryItem.PSIsContainer -or ($temporaryItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe temporary directory.' }

if (-not ('TarawaFixtureFileIdReader' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

[StructLayout(LayoutKind.Sequential)]
public struct TarawaFixtureFileIdInfo {
    public ulong VolumeSerialNumber;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)]
    public byte[] FileId;
}

public static class TarawaFixtureFileIdReader {
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetFileInformationByHandleEx(
        SafeFileHandle handle, int informationClass,
        out TarawaFixtureFileIdInfo information, uint bufferSize);
}
'@
}

$fixtureDirectory = Join-Path $temporaryRoot ('tarawa-handle-id-fixture-' + [guid]::NewGuid().ToString('N'))
$createdDirectory = $false
$cleanupFailed = $false
$streams = [Collections.Generic.List[IO.FileStream]]::new()
$fixturePaths = [Collections.Generic.List[string]]::new()
$result = $null
try {
    if (Test-Path -LiteralPath $fixtureDirectory) { throw 'Fixture directory already exists.' }
    [void][IO.Directory]::CreateDirectory($fixtureDirectory)
    $createdDirectory = $true
    $mappings = @()
    $identifiers = @()
    for ($index = 1; $index -le 3; $index++) {
        $fixture = Join-Path $fixtureDirectory ("fixture-$index.bin")
        $options = [IO.FileStreamOptions]::new()
        $options.Mode = [IO.FileMode]::CreateNew
        $options.Access = [IO.FileAccess]::ReadWrite
        $options.Share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
        $options.Options = [IO.FileOptions]::DeleteOnClose
        $stream = [IO.FileStream]::new($fixture, $options)
        $streams.Add($stream)
        $fixturePaths.Add($fixture)
            $bytes = [Text.Encoding]::UTF8.GetBytes("synthetic-fixture-$index")
            $stream.Write($bytes, 0, $bytes.Length)
            $stream.Flush($true)
            $info = [TarawaFixtureFileIdInfo]::new()
            $size = [uint32][Runtime.InteropServices.Marshal]::SizeOf([type][TarawaFixtureFileIdInfo])
            if (-not [TarawaFixtureFileIdReader]::GetFileInformationByHandleEx($stream.SafeFileHandle, 18, [ref]$info, $size)) {
                throw "FileIdInfo failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
            }
            $output = @(& 'C:\Windows\System32\fsutil.exe' file queryfileid $fixture 2>&1)
            if ($LASTEXITCODE -ne 0) { throw "fsutil queryfileid failed: exit $LASTEXITCODE" }
            $matches = [regex]::Matches(($output -join ' '), '(?i)0x([0-9a-f]{32})\b')
            if ($matches.Count -ne 1) { throw 'Ambiguous fsutil file-ID output.' }
            $fsutilId = $matches[0].Groups[1].Value.ToUpperInvariant()
            $native = [Convert]::ToHexString($info.FileId)
            $reversedBytes = [byte[]]$info.FileId.Clone()
            [Array]::Reverse($reversedBytes)
            $reversed = [Convert]::ToHexString($reversedBytes)
            $mapping = if ($fsutilId -ceq $native -and $fsutilId -cne $reversed) { 'DIRECT_16_BYTES' }
            elseif ($fsutilId -ceq $reversed -and $fsutilId -cne $native) { 'REVERSED_16_BYTES' }
            else { throw 'File-ID representation is ambiguous or unmatched.' }
            $mappings += $mapping
            $identifiers += $fsutilId
            Write-Output "FIXTURE=$index MAPPING=$mapping FSUTIL_ID=$fsutilId NATIVE_BYTES=$native HANDLE_VOLUME_SERIAL=$($info.VolumeSerialNumber)"
    }
    if ((@($mappings | Select-Object -Unique)).Count -ne 1 -or (@($identifiers | Select-Object -Unique)).Count -ne 3) { throw 'Fixture mapping or identities were not distinct and consistent.' }
    $logicalDisk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" -ErrorAction Stop
    Write-Output "LOGICAL_DISK_VOLUME_SERIAL=$($logicalDisk.VolumeSerialNumber)"
    $result = "MAPPING_TEST_PASS fixtures=3 mapping=$($mappings[0])"
} finally {
    foreach ($stream in $streams) {
        try { $stream.Dispose() }
        catch { $cleanupFailed = $true }
    }
    foreach ($fixture in $fixturePaths) {
        if ([IO.File]::Exists($fixture)) { $cleanupFailed = $true; Write-Output "FIXTURE_FILE_PRESERVED=$fixture" }
    }
    if ($createdDirectory) {
        try { [IO.Directory]::Delete($fixtureDirectory, $false) }
        catch { $cleanupFailed = $true; Write-Output "FIXTURE_DIRECTORY_PRESERVED=$fixtureDirectory" }
    }
    if ($cleanupFailed) { throw 'Disposable fixture directory cleanup failed.' }
}
Write-Output $result