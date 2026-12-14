function Assert-WithinRoot {
  param([string]$Path, [string]$Root)
  $resolvedPath = [System.IO.Path]::GetFullPath($Path)
  $resolvedRoot = [System.IO.Path]::GetFullPath($Root)
  if ($resolvedPath -ne $resolvedRoot -and -not $resolvedPath.StartsWith($resolvedRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to touch path outside root: $resolvedPath"
  }
  return $resolvedPath
}
function Remove-OutputItem {
  param([string]$Path, [string]$Root)
  $safePath = Assert-WithinRoot -Path $Path -Root $Root
  if (Test-Path -LiteralPath $safePath) { Remove-Item -LiteralPath $safePath -Recurse -Force }
}
function Clear-StalePackageDirs {
  param([string]$AgentDir)
  Get-ChildItem -LiteralPath $AgentDir -Directory -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like '.dist-next-*' -or $_.Name -like '.dist-previous-*' } |
    ForEach-Object { Remove-OutputItem -Path $_.FullName -Root $AgentDir }
}
function New-PackageStagingDir {
  param([string]$AgentDir)
  $staging = Join-Path $AgentDir ('.dist-next-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $staging -Force | Out-Null
  return $staging
}
function Prune-DistArtifacts {
  param([string]$AgentDir)
  $safeAgentDir = [System.IO.Path]::GetFullPath($AgentDir)
  $distDir = Join-Path $safeAgentDir 'dist'
  $allowed = @('anqishen-agent-windows-amd64-*', 'anqishen-agent-darwin-amd64-*', 'anqishen-agent-darwin-arm64-*')
  if (-not (Test-Path -LiteralPath $distDir)) { return }
  Get-ChildItem -LiteralPath $distDir -Force | ForEach-Object {
    $keep = $false
    foreach ($pattern in $allowed) { if ($_.Name -like $pattern) { $keep = $true; break } }
    if (-not $keep) { Remove-OutputItem -Path $_.FullName -Root $safeAgentDir }
  }
}

function Publish-PackageOutput {
  param([string]$AgentDir, [string]$StagingDir, [string[]]$Patterns)
  $safeAgentDir = [System.IO.Path]::GetFullPath($AgentDir)
  $safeStagingDir = Assert-WithinRoot -Path $StagingDir -Root $safeAgentDir
  $distDir = Join-Path $safeAgentDir 'dist'
  $backupDir = Join-Path $safeAgentDir ('.dist-previous-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $distDir -Force | Out-Null
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  $movedOld = @()
  $movedNew = @()
  $published = $false
  try {
    foreach ($pattern in $Patterns) {
      Get-ChildItem -LiteralPath $distDir -Force | Where-Object { $_.Name -like $pattern } | ForEach-Object {
        $target = Join-Path $backupDir $_.Name
        Move-Item -LiteralPath $_.FullName -Destination $target -Force
        $movedOld += [pscustomobject]@{ Original = $_.FullName; Backup = $target }
      }
    }
    Get-ChildItem -LiteralPath $safeStagingDir -Force | ForEach-Object {
      $target = Join-Path $distDir $_.Name
      Move-Item -LiteralPath $_.FullName -Destination $target -Force
      $movedNew += $target
    }
    $published = $true
    Prune-DistArtifacts -AgentDir $safeAgentDir
    Write-Output "Published to: $distDir"
  } catch {
    foreach ($item in $movedNew) { if (Test-Path -LiteralPath $item) { Remove-OutputItem -Path $item -Root $safeAgentDir } }
    foreach ($item in $movedOld) { if (Test-Path -LiteralPath $item.Backup) { Move-Item -LiteralPath $item.Backup -Destination $item.Original -Force } }
    throw
  } finally {
    Remove-OutputItem -Path $backupDir -Root $safeAgentDir
    if (-not $published -and (Test-Path -LiteralPath $safeStagingDir)) { Remove-OutputItem -Path $safeStagingDir -Root $safeAgentDir }
  }
}
