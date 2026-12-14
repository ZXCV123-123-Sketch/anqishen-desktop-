param(
  [Parameter(Mandatory = $true)]
  [string[]]$Computers,
  [string]$AdminInstaller = "",
  [string]$EmployeeInstaller = "",
  [string]$InstallDir = "",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$installers = @()
foreach ($item in @($AdminInstaller, $EmployeeInstaller)) {
  if ([string]::IsNullOrWhiteSpace($item)) { continue }
  if (-not (Test-Path -LiteralPath $item)) { throw "安装包不存在: $item" }
  $installers += (Resolve-Path -LiteralPath $item).Path
}
if (-not $installers.Count) { throw "至少要提供一个安装包路径（-AdminInstaller 或 -EmployeeInstaller）" }

foreach ($computer in $Computers) {
  foreach ($installer in $installers) {
    $fileName = Split-Path -Leaf $installer
    $remoteDir = "\\$computer\C$\Temp"
    $remoteFile = Join-Path $remoteDir $fileName
    $silentArgs = "/S"
    if (-not [string]::IsNullOrWhiteSpace($InstallDir)) { $silentArgs = "/S /D=$InstallDir" }
    $command = "cmd.exe /c `"`"$remoteFile`" $silentArgs`""

    if ($DryRun) {
      Write-Output "[DryRun] copy $installer -> $remoteFile"
      Write-Output "[DryRun] run on $computer : $command"
      continue
    }

    Write-Output "Deploying $fileName to $computer ..."
    if (-not (Test-Path -LiteralPath $remoteDir)) { New-Item -ItemType Directory -Path $remoteDir -Force | Out-Null }
    Copy-Item -LiteralPath $installer -Destination $remoteFile -Force
    $result = Invoke-CimMethod -ComputerName $computer -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $command }
    if ($result.ReturnValue -ne 0) { Write-Warning "启动失败 computer=$computer return=$($result.ReturnValue)" }
    else { Write-Output "已下发 computer=$computer processId=$($result.ProcessId)" }
  }
}
Write-Output "silent deployment finished"