<#
 TRACKIT - one-script Windows build. Run in PowerShell on YOUR Windows PC, from the project folder:

   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Master
   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Test
   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Release -PubKey <64-hex PUBLIC key from Trackit Master>

 Modes
   Master   Builds the Trackit Master installer (owner app). Do this FIRST, generate your production key inside it.
   Test     Builds a Client marked UNLICENSED-TEST (red banner, license check OFF). For trying Trackit now. NOT for customers.
   Release  Builds the real Client (license enforced) with your production PUBLIC key. Refuses to build without it.

 No GitHub token, no private key is ever needed. Only the PUBLIC key is used, only for -Mode Release.
 Output: .\release-out\  (installers + SHA256SUMS.txt + build-report.txt)
#>
param(
  [Parameter(Mandatory=$true)][ValidateSet('Master','Test','Release')][string]$Mode,
  [string]$PubKey = '',
  [switch]$SkipTests
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$out = Join-Path (Get-Location) 'release-out'; New-Item -ItemType Directory -Force $out | Out-Null
$log = @("Trackit build  mode=$Mode  $(Get-Date -Format s)")

function Need($cmd, $hint) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing '$cmd'. $hint" }
}
function Run($label, [scriptblock]$b) {
  Write-Host "`n=== $label ===" -ForegroundColor Cyan
  & $b
  if ($LASTEXITCODE -ne 0) { throw "FAILED: $label (exit $LASTEXITCODE)" }
  $script:log += "OK    $label"
}

# ---- prerequisites (clear messages, nothing is installed silently) ----
Need node  'Install Node 22 LTS:  winget install OpenJS.NodeJS.LTS   (then reopen PowerShell)'
Need cargo 'Install Rust (MSVC):  winget install Rustlang.Rustup ; then: rustup default stable-msvc   (then reopen PowerShell)'
$vsw = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not ((Test-Path $vsw) -and (& $vsw -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath))) { throw 'Missing Visual Studio Build Tools (C++ workload). Install: winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"  then reopen PowerShell.' }
if ((rustc -vV) -notmatch 'host: x86_64-pc-windows-msvc') { throw "Rust host must be x86_64-pc-windows-msvc. Run: rustup default stable-msvc" }
$log += "Node $(node -v) | $(rustc -V) | $([Environment]::OSVersion.VersionString)"

if ($Mode -eq 'Release') {
  if ($PubKey -notmatch '^[0-9a-fA-F]{64}$') { throw "-Mode Release needs -PubKey <64 hex characters>: the PUBLIC key shown in Trackit Master. Never the private key." }
  $env:TRACKIT_PUBKEY = $PubKey; $env:VITE_TRACKIT_PUBKEY = $PubKey
}

Run 'npm ci (Client)' { npm ci }

if (-not $SkipTests) {
  Run 'Rust tests (licensing + Master core, incl. Windows DPAPI tests)' { cargo test -p trackit-license -p trackit-master-core }
  Run 'License engine tests (TypeScript)' { npm run test:license }
}

switch ($Mode) {
  'Master' {
    Run 'npm ci (Master UI)' { Push-Location master-app; try { npm ci } finally { Pop-Location } }
    Run 'Build Trackit Master installers' { Push-Location master-app; try { npm run tauri build } finally { Pop-Location } }
  }
  'Test' {
    $env:TRACKIT_BUILD_KIND = 'unlicensed-test'
    Run 'Build Trackit Client (UNLICENSED-TEST)' { npm run tauri build -- --config src-tauri/tauri.unlicensed-test.conf.json }
  }
  'Release' {
    $env:TRACKIT_BUILD_KIND = 'release'
    Run 'Build Trackit Client (RELEASE, license enforced)' { npm run tauri build }
  }
}
if ($Mode -ne 'Master') {
  Run 'Separation check (no Master/private-key code inside the Client)' { node scripts/verify-separation.mjs target/release/trackit.exe }
}

# ---- collect installers ----
$tag = @{Master='MASTER-owner-only'; Test='CLIENT-TEST-not-for-customers'; Release='CLIENT-RELEASE'}[$Mode]
$found = Get-ChildItem -Recurse target/release/bundle -Include *.exe,*.msi -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt (Get-Date).AddHours(-3) }
if (-not $found) { throw 'No installer found under target\release\bundle.' }
$sums = @()
foreach ($f in $found) {
  $dst = Join-Path $out ("$tag-" + $f.Name -replace ' ','-'); Copy-Item $f.FullName $dst -Force
  $h = (Get-FileHash $dst -Algorithm SHA256).Hash; $sums += "$h  $(Split-Path $dst -Leaf)"; $log += "Installer: $dst"
}
$sums | Set-Content (Join-Path $out 'SHA256SUMS.txt')
$log += "NOT verified by this script: installation on a clean PC, UI behaviour. Follow docs\WINDOWS_RELEASE.md section 'First run checklist'."
$log | Set-Content (Join-Path $out 'build-report.txt'); $log | Out-Host
Write-Host "`nDONE. Installers are in: $out" -ForegroundColor Green
if ($Mode -eq 'Test') { Write-Host 'This is a TEST build (no license check). Do not give it to customers.' -ForegroundColor Yellow }
