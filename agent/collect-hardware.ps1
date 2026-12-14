[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cs = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1
$board = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$os = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController | Where-Object { $_.Name } | ForEach-Object { $_.Name })
$disks = @(Get-CimInstance Win32_DiskDrive | Where-Object { $_.Model } | ForEach-Object { "$($_.Model) $([math]::Round($_.Size / 1GB)) GB" })
$audio = @(Get-CimInstance Win32_SoundDevice | Where-Object { $_.Name } | ForEach-Object { $_.Name })
$optical = @(Get-CimInstance Win32_CDROMDrive | Where-Object { $_.Name } | ForEach-Object { $_.Name })
$aux = @(Get-PnpDevice -PresentOnly -Class Mouse,Keyboard,USB -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName } | Select-Object -ExpandProperty FriendlyName -Unique)

[PSCustomObject]@{
  processor = "$($cpu.Name)".Trim()
  physicalCores = [int]$cpu.NumberOfCores
  logicalProcessors = [int]$cpu.NumberOfLogicalProcessors
  manufacturer = "$($cs.Manufacturer)".Trim()
  model = "$($cs.Model)".Trim()
  motherboard = (("$($board.Manufacturer) $($board.Product)") -replace '\s+', ' ').Trim()
  graphics = ($gpus -join " / ")
  storage = ($disks -join " / ")
  totalMemoryBytes = [long]$cs.TotalPhysicalMemory
  audioDevices = $audio
  opticalDrives = $optical
  auxiliaryDevices = $aux
  osCaption = (($os.Caption -replace '^Microsoft\s+', '')).Trim()
  osVersion = $os.Version
  architecture = $os.OSArchitecture
  lastBootAt = $os.LastBootUpTime.ToUniversalTime().ToString("o")
} | ConvertTo-Json -Compress
