//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type windowsDeviceRecord struct {
	Name           string `json:"name"`
	Category       string `json:"category"`
	Manufacturer   string `json:"manufacturer"`
	Status         string `json:"status"`
	ConnectionType string `json:"connectionType"`
	DeviceID       string `json:"deviceId"`
	Driver         string `json:"driver"`
	DriverVersion  string `json:"driverVersion"`
	Location       string `json:"location"`
	Source         string `json:"source"`
	Present        bool   `json:"present"`
}

const windowsDeviceListScript = `
$ErrorActionPreference = 'SilentlyContinue'
$drivers = @{}
Get-CimInstance Win32_PnPSignedDriver | ForEach-Object {
  if ($_.DeviceID) { $drivers[[string]$_.DeviceID] = $_ }
}
$items = @()
Get-CimInstance Win32_PnPEntity | ForEach-Object {
  if ($_.Present -eq $false -or -not $_.Name) { return }
  $deviceId = [string]$_.PNPDeviceID
  $connection = [string]$_.PNPClass
  if ($deviceId -like 'USB\*') { $connection = 'USB' }
  elseif ($deviceId -like 'PCI\*') { $connection = 'PCI' }
  elseif ($deviceId -like 'BTH\*') { $connection = 'Bluetooth' }
  elseif ($deviceId -like 'SWD\*') { $connection = '软件设备' }
  $driverInfo = $drivers[$deviceId]
  $status = [string]$_.Status
  if (-not $status) { $status = 'Unknown' }
  $items += [pscustomobject]@{
    name = [string]$_.Name
    category = [string]$_.PNPClass
    manufacturer = [string]$_.Manufacturer
    status = $status
    connectionType = $connection
    deviceId = $deviceId
    driver = if ($driverInfo) { [string]$driverInfo.DriverProviderName } else { [string]$_.Service }
    driverVersion = if ($driverInfo) { [string]$driverInfo.DriverVersion } else { '' }
    location = [string]$_.Location
    source = 'Windows PnP'
    present = $true
  }
}
ConvertTo-Json -InputObject @($items) -Compress -Depth 4
`

func collectPlatformDeviceList() ([]deviceListItem, error) {
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", powershellUTF8Prefix+windowsDeviceListScript).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return nil, fmt.Errorf("读取 Windows 设备列表失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return nil, fmt.Errorf("读取 Windows 设备列表失败: %w", err)
	}
	output = bytes.TrimSpace(output)
	if len(output) == 0 || bytes.Equal(output, []byte("null")) {
		return []deviceListItem{}, nil
	}
	var raw []windowsDeviceRecord
	if err := json.Unmarshal(output, &raw); err != nil {
		return nil, fmt.Errorf("解析 Windows 设备列表失败: %w", err)
	}
	items := make([]deviceListItem, 0, len(raw))
	for _, item := range raw {
		items = append(items, deviceListItem{
			Name: item.Name, Category: item.Category, Manufacturer: item.Manufacturer, Status: item.Status,
			ConnectionType: item.ConnectionType, DeviceID: item.DeviceID, Driver: item.Driver,
			DriverVersion: item.DriverVersion, Location: item.Location, Source: item.Source, Present: item.Present,
		})
	}
	return items, nil
}
