param(
  [string]$Version = '0.1.34',
  [string]$ServerUrl = 'http://192.168.2.163:8787'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'package-output.ps1')
$AgentDir = $PSScriptRoot
Clear-StalePackageDirs -AgentDir $AgentDir
$StagingDir = New-PackageStagingDir -AgentDir $AgentDir
$PackageName = "anqishen-agent-windows-amd64-$Version"
$PackageDir = Join-Path $StagingDir $PackageName
$ZipPath = Join-Path $StagingDir "$PackageName.zip"
$HashPath = Join-Path $StagingDir "$PackageName.sha256"

$GoCommand = Get-Command go -ErrorAction SilentlyContinue
if ($GoCommand) { $GoExe = $GoCommand.Source } elseif (Test-Path 'C:\Program Files\Go\bin\go.exe') { $GoExe = 'C:\Program Files\Go\bin\go.exe' } else { throw 'Go 1.27 or newer is required.' }

try {
  Push-Location $AgentDir
  try {
    & $GoExe test ./...
    if ($LASTEXITCODE -ne 0) { throw 'Go tests failed.' }
    New-Item -ItemType Directory -Path $PackageDir -Force | Out-Null
    & $GoExe build -trimpath -ldflags '-s -w' -o (Join-Path $PackageDir 'anqishen-agent.exe') .
    if ($LASTEXITCODE -ne 0) { throw 'Go build failed.' }
  } finally {
    Pop-Location
  }

  Copy-Item -LiteralPath (Join-Path $AgentDir 'install-service.cmd') -Destination $PackageDir
  Copy-Item -LiteralPath (Join-Path $AgentDir 'install-windows-agent.cmd') -Destination $PackageDir
  $WrapperPath = Join-Path $PackageDir 'install-windows-agent.cmd'
  $WrapperText = Get-Content -LiteralPath $WrapperPath -Raw
  $WrapperText = $WrapperText.Replace('__SERVER_URL__', $ServerUrl)
  [System.IO.File]::WriteAllText($WrapperPath, $WrapperText, [System.Text.Encoding]::ASCII)
  Copy-Item -LiteralPath (Join-Path $AgentDir 'uninstall-service.cmd') -Destination $PackageDir
  Copy-Item -LiteralPath (Join-Path $AgentDir 'PACKAGE-README.txt') -Destination (Join-Path $PackageDir 'README.txt')

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::CreateFromDirectory($PackageDir, $ZipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  $Stream = [System.IO.File]::OpenRead($ZipPath)
  try {
    $Hasher = [System.Security.Cryptography.SHA256]::Create()
    $Hash = [System.BitConverter]::ToString($Hasher.ComputeHash($Stream)).Replace('-', '')
  } finally {
    $Stream.Dispose()
  }
  Set-Content -LiteralPath $HashPath -Value "$Hash  $PackageName.zip" -Encoding ascii

  Publish-PackageOutput -AgentDir $AgentDir -StagingDir $StagingDir -Patterns @('anqishen-agent-windows-amd64-*')
  Write-Output "Package: $(Join-Path (Join-Path $AgentDir 'dist') "$PackageName.zip")"
  Write-Output "SHA256: $Hash"
} finally {
  if (Test-Path -LiteralPath $StagingDir) { Remove-OutputItem -Path $StagingDir -Root $AgentDir }
}
