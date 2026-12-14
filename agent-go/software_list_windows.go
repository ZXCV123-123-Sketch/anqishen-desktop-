//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type windowsSoftwareRecord struct {
	Name            string `json:"name"`
	Version         string `json:"version"`
	Publisher       string `json:"publisher"`
	Architecture    string `json:"architecture"`
	Source          string `json:"source"`
	InstallLocation string `json:"installLocation"`
	InstallDate     string `json:"installDate"`
	UninstallString string `json:"uninstallString"`
	SystemComponent bool   `json:"systemComponent"`
}

const windowsSoftwareListScript = `
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
  @{ Path = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'; Architecture = '64-bit' },
  @{ Path = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'; Architecture = '32-bit' },
  @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'; Architecture = '当前用户' },
  @{ Path = 'HKCU:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'; Architecture = '当前用户 32-bit' }
)
$items = foreach ($entry in $paths) {
  Get-ItemProperty -Path $entry.Path -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | ForEach-Object {
    [pscustomobject]@{
      name = [string]$_.DisplayName
      version = [string]$_.DisplayVersion
      publisher = [string]$_.Publisher
      architecture = [string]$entry.Architecture
      source = 'Windows 注册表'
      installLocation = [string]$_.InstallLocation
      installDate = [string]$_.InstallDate
      uninstallString = [string]$_.UninstallString
      systemComponent = [bool]$_.SystemComponent
    }
  }
}
ConvertTo-Json -InputObject @($items) -Compress -Depth 4
`

func collectPlatformSoftwareList() ([]softwareListItem, error) {
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", powershellUTF8Prefix+windowsSoftwareListScript).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return nil, fmt.Errorf("读取 Windows 软件列表失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return nil, fmt.Errorf("读取 Windows 软件列表失败: %w", err)
	}
	output = bytes.TrimSpace(output)
	if len(output) == 0 || bytes.Equal(output, []byte("null")) {
		return []softwareListItem{}, nil
	}
	var raw []windowsSoftwareRecord
	if err := json.Unmarshal(output, &raw); err != nil {
		return nil, fmt.Errorf("解析 Windows 软件列表失败: %w", err)
	}
	items := make([]softwareListItem, 0, len(raw))
	for _, item := range raw {
		items = append(items, softwareListItem{
			Name: item.Name, Version: item.Version, Publisher: item.Publisher, Architecture: item.Architecture,
			Source: item.Source, InstallLocation: item.InstallLocation, InstallDate: item.InstallDate,
			UninstallString: item.UninstallString, SystemComponent: item.SystemComponent,
		})
	}
	return items, nil
}
