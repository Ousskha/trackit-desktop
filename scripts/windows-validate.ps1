<#
 Trackit Phase 3C — run this ON YOUR WINDOWS PC (PowerShell) if you cannot run GitHub Actions.
 Needs: Rust (stable, MSVC), Node 22, WebView2 (included with Windows 11/Edge). No keys, no tokens: it only creates TEMPORARY test keys.
 Output: a PASS/FAIL summary + windows-validation-report.txt (send me that file).
#>
$ErrorActionPreference = 'Continue'
$report = @(); $fail = 0
function Step($name, [scriptblock]$body) {
  Write-Host "`n=== $name ===" -ForegroundColor Cyan
  & $body 2>&1 | Tee-Object -Variable out | Out-Host
  if ($LASTEXITCODE -ne 0) { $script:fail++; $script:report += "FAIL  $name" } else { $script:report += "PASS  $name" }
}
Set-Location (Split-Path $PSScriptRoot -Parent)
$report += "Windows: $([System.Environment]::OSVersion.VersionString)  Node: $(node -v)  Rust: $(rustc -V)"
Step "npm ci (root)"                        { npm ci }
Step "cargo test (Client + Master crates; includes Windows-only DPAPI and hardware-identity tests)" { cargo test -p trackit-license -p trackit-master-core }
Step "legacy engine + vectors (TypeScript)" { npm run test:license }
Step "Rust Master -> TypeScript Client parity" { cargo run -q -p trackit-master-core --example emit_parity -- parity.json; node --experimental-strip-types --disable-warning=ExperimentalWarning master/tests/vectors.mjs parity.json }
Step "Master UI build"                      { Push-Location master-app; npm ci; npm run build; Pop-Location }
Step "Build Trackit Master installers (NSIS + MSI)" { Push-Location master-app; npm run tauri build; Pop-Location }
Step "UNLICENSED-TEST Client build (marked test build)" { $env:TRACKIT_BUILD_KIND='unlicensed-test'; npm run tauri build -- --config src-tauri/tauri.unlicensed-test.conf.json; Remove-Item Env:TRACKIT_BUILD_KIND }
Step "Client/Master separation check"       { node scripts/verify-separation.mjs target/release/trackit.exe }
$report += "Installers:"; $report += (Get-ChildItem -Recurse target/release/bundle -Include *.exe,*.msi -ErrorAction SilentlyContinue | ForEach-Object { "  $($_.FullName)  $($_.Length) bytes" })
$report += "NOT covered by this script: automated UI E2E (needs tauri-driver + msedgedriver; see the windows-e2e job) and manual checks in docs/PHASE_3C_RUNBOOK.md."
$report | Tee-Object windows-validation-report.txt
if ($fail) { Write-Host "`n$fail step(s) FAILED" -ForegroundColor Red; exit 1 } else { Write-Host "`nAll scripted steps passed" -ForegroundColor Green }
