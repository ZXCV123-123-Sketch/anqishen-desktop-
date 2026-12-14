param(
  [ValidateSet("admin", "employee", "both")]
  [string]$Target = "both",
  [string]$CertificatePath = "",
  [string]$CertificatePassword = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($CertificatePath) {
  $env:CSC_LINK = (Resolve-Path $CertificatePath).Path
  $env:CSC_KEY_PASSWORD = $CertificatePassword
  Write-Output "Using certificate: $env:CSC_LINK"
} else {
  Write-Warning "No certificate configured; building unsigned installers."
}

if ($Target -eq "admin" -or $Target -eq "both") {
  Push-Location (Join-Path $projectRoot "apps\admin-desktop")
  try { npm run build } finally { Pop-Location }
}
if ($Target -eq "employee" -or $Target -eq "both") {
  Push-Location (Join-Path $projectRoot "apps\employee-desktop")
  try { npm run build } finally { Pop-Location }
}
Write-Output "desktop build finished"