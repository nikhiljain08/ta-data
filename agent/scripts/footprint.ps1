<#
Rule 0 check: the installer and uninstaller must leave the Tally folder untouched.
Hashes every file in -TallyDir (config files included, so the Tally settings are covered)
at three points: before install, after install, after uninstall. Exits 1 if they differ.
This script only READS the Tally folder. Run it on the accountant's PC copy or a test PC.
#>
param(
  [Parameter(Mandatory)][string]$TallyDir,
  [Parameter(Mandatory)][string]$InstallerPath,
  [string]$UninstallerPath = "$env:LOCALAPPDATA\Programs\TallySync Agent\Uninstall TallySync Agent.exe"
)
$ErrorActionPreference = 'Stop'

function Get-TallyHash {
  $lines = Get-ChildItem -LiteralPath $TallyDir -Recurse -File -Force |
    Sort-Object FullName |
    ForEach-Object { '{0}  {1}' -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash, $_.FullName }
  $text = $lines -join "`n"
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  ([System.BitConverter]::ToString($sha.ComputeHash($bytes))) -replace '-', ''
}

$before = Get-TallyHash
Write-Host "before install : $before"
& $InstallerPath /S
$after = Get-TallyHash
Write-Host "after install  : $after"
& $UninstallerPath /S
$final = Get-TallyHash
Write-Host "after uninstall: $final"

if ($before -ne $after -or $before -ne $final) {
  Write-Host 'FAIL: the Tally folder changed.'
  exit 1
}
Write-Host 'OK: the Tally folder is identical at all three points.'
exit 0
