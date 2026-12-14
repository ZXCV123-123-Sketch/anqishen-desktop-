param(
  [string]$Subject = "CN=KJZS Software",
  [string]$OutDir = "E:\kjzs\cert",
  [string]$Password = "kjzs123"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $Subject `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -KeyExportPolicy Exportable `
  -KeyUsage DigitalSignature `
  -KeySpec Signature `
  -NotAfter (Get-Date).AddYears(3)

$secure = ConvertTo-SecureString -String $Password -Force -AsPlainText
$pfxPath = Join-Path $OutDir "kjzs-selfsigned.pfx"
$cerPath = Join-Path $OutDir "kjzs-selfsigned.cer"
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $secure | Out-Null
Export-Certificate -Cert $cert -FilePath $cerPath | Out-Null
Write-Output "self-signed certificate created"
Write-Output "PFX: $pfxPath"
Write-Output "CER: $cerPath"
Write-Output "Password: $Password"
Write-Output "Import the CER into Trusted Root and Trusted Publishers on company computers."