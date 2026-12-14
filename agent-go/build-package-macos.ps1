param(
  [string]$Version = '0.1.30',
  [string]$ServerUrl = '',
  [string]$EnrollmentToken = ''
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'package-output.ps1')
$AgentDir = $PSScriptRoot
Clear-StalePackageDirs -AgentDir $AgentDir
$StagingDir = New-PackageStagingDir -AgentDir $AgentDir
$GoCommand = Get-Command go -ErrorAction SilentlyContinue
if ($GoCommand) { $GoExe = $GoCommand.Source } elseif (Test-Path 'C:\Program Files\Go\bin\go.exe') { $GoExe = 'C:\Program Files\Go\bin\go.exe' } else { throw 'Go is required.' }

try {
  Push-Location $AgentDir
  try {
    & $GoExe test ./...
    if ($LASTEXITCODE -ne 0) { throw 'Go tests failed.' }
    foreach ($Arch in @('amd64', 'arm64')) {
      $PackageName = "anqishen-agent-darwin-$Arch-$Version"
      $PackageDir = Join-Path $StagingDir $PackageName
      $ZipPath = Join-Path $StagingDir "$PackageName.zip"
      New-Item -ItemType Directory -Path $PackageDir -Force | Out-Null
      $env:GOOS = 'darwin'
      $env:GOARCH = $Arch
      & $GoExe build -trimpath -ldflags '-s -w' -o (Join-Path $PackageDir 'anqishen-agent') .
      if ($LASTEXITCODE -ne 0) { throw "Go build failed for darwin-$Arch" }
      Copy-Item -LiteralPath (Join-Path $AgentDir 'install-macos-agent.sh') -Destination $PackageDir
      Copy-Item -LiteralPath (Join-Path $AgentDir 'install-macos-agent.command') -Destination $PackageDir
      Copy-Item -LiteralPath (Join-Path $AgentDir '安装 AnQiShen Agent.command') -Destination $PackageDir
      Copy-Item -LiteralPath (Join-Path $AgentDir 'PACKAGE-MACOS-README.txt') -Destination (Join-Path $PackageDir 'README.txt')
      $configPath = Join-Path $PackageDir 'install-config.sh'
      $configLines = @('# 由管理员生成，员工双击安装时自动读取，不需要手工输入。')
      if ($ServerUrl) { $configLines += ('AQS_SERVER=' + [char]39 + $ServerUrl + [char]39) }
      if ($EnrollmentToken) { $configLines += ('AQS_ENROLL_TOKEN=' + [char]39 + $EnrollmentToken + [char]39) }
      $configLines | Set-Content -LiteralPath $configPath -Encoding UTF8
      Compress-Archive -Path (Join-Path $PackageDir '*') -DestinationPath $ZipPath -CompressionLevel Optimal -Force
    }
  } finally {
    Remove-Item Env:GOOS -ErrorAction SilentlyContinue
    Remove-Item Env:GOARCH -ErrorAction SilentlyContinue
    Pop-Location
  }
  Publish-PackageOutput -AgentDir $AgentDir -StagingDir $StagingDir -Patterns @('anqishen-agent-darwin-*')
  Get-ChildItem -LiteralPath (Join-Path $AgentDir 'dist') -Filter 'anqishen-agent-darwin-*.zip' | ForEach-Object { Write-Output "Package: $($_.FullName)" }
} finally {
  if (Test-Path -LiteralPath $StagingDir) { Remove-OutputItem -Path $StagingDir -Root $AgentDir }
}
