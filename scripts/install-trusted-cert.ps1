param(
  [Parameter(Mandatory = $true)]
  [string]$CertificatePath,
  [ValidateSet("CurrentUser", "LocalMachine")]
  [string]$Scope = "LocalMachine"
)

$ErrorActionPreference = "Stop"
$certPath = (Resolve-Path -LiteralPath $CertificatePath).Path

if ($Scope -eq "LocalMachine") {
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $isAdmin) {
    Write-Output "Requesting administrator permission..."
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $PSCommandPath, "-CertificatePath", $certPath, "-Scope", "LocalMachine"
    exit
  }
}

$storeLocation = [System.Security.Cryptography.X509Certificates.StoreLocation]::$Scope
$certificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($certPath)
$rootStore = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", $storeLocation)
$publisherStore = New-Object System.Security.Cryptography.X509Certificates.X509Store("TrustedPublisher", $storeLocation)
foreach ($store in @($rootStore, $publisherStore)) {
  $store.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
  $store.Add($certificate)
  $store.Close()
}
Write-Output "Certificate installed to $Scope Trusted Root and Trusted Publisher."
Write-Output "Subject: $($certificate.Subject)"
Write-Output "Thumbprint: $($certificate.Thumbprint)"