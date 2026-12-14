//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type windowsShareRecord struct {
	Name            string `json:"name"`
	Path            string `json:"path"`
	Description     string `json:"description"`
	ShareType       string `json:"shareType"`
	Permissions     string `json:"permissions"`
	Status          string `json:"status"`
	ConnectionCount int    `json:"connectionCount"`
	Scope           string `json:"scope"`
	Special         bool   `json:"special"`
	Enabled         bool   `json:"enabled"`
	Source          string `json:"source"`
}

const windowsShareListScript = `
$ErrorActionPreference = 'SilentlyContinue'
$sessions = @{}
Get-SmbSession | Group-Object ShareName | ForEach-Object {
  $sessions[$_.Name] = $_.Count
}
$items = @()
$useSmb = $true
try {
  $shares = @(Get-SmbShare)
} catch {
  $useSmb = $false
  $shares = @(Get-CimInstance Win32_Share)
}
foreach ($share in $shares) {
  $name = [string]$share.Name
  if (-not $name) { continue }
  $path = [string]$share.Path
  $description = [string]$share.Description
  $scope = [string]$share.ScopeName
  $special = $false
  $shareType = '文件夹'
  $permissions = ''
  $connections = [int]$sessions[$name]
  if ($useSmb) {
    $special = [bool]$share.Special
    if ($path -eq '' -and $name -notlike '*$') { $shareType = '系统共享' }
    $permissions = @(Get-SmbShareAccess -Name $name | ForEach-Object { "$($_.AccountName):$($_.AccessRight)" }) -join '; '
  } else {
    $typeCode = [int]$share.Type
    switch ($typeCode) {
      0 { $shareType = '文件夹' }
      1 { $shareType = '打印机' }
      2 { $shareType = '设备' }
      3 { $shareType = 'IPC'; $special = $true }
      2147483648 { $shareType = '管理共享'; $special = $true }
      default { $shareType = '共享' }
    }
    if ($name -like '*$') { $special = $true }
    if ($share.MaximumAllowed -gt 0) { $permissions = "最大连接数: $($share.MaximumAllowed)" }
  }
  if ($special -and $shareType -eq '文件夹') { $shareType = '特殊共享' }
  $items += [pscustomobject]@{
    name = $name
    path = $path
    description = $description
    shareType = $shareType
    permissions = $permissions
    status = '可用'
    connectionCount = $connections
    scope = if ($scope) { $scope } else { '本机' }
    special = $special
    enabled = $true
    source = 'Windows SMB'
  }
}
ConvertTo-Json -InputObject @($items) -Compress -Depth 4
`

func collectPlatformShareList() ([]shareListItem, error) {
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", powershellUTF8Prefix+windowsShareListScript).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return nil, fmt.Errorf("读取 Windows 共享列表失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return nil, fmt.Errorf("读取 Windows 共享列表失败: %w", err)
	}
	output = bytes.TrimSpace(output)
	if len(output) == 0 || bytes.Equal(output, []byte("null")) {
		return []shareListItem{}, nil
	}
	var raw []windowsShareRecord
	if err := json.Unmarshal(output, &raw); err != nil {
		return nil, fmt.Errorf("解析 Windows 共享列表失败: %w", err)
	}
	items := make([]shareListItem, 0, len(raw))
	for _, item := range raw {
		items = append(items, shareListItem{
			Name: item.Name, Path: item.Path, Description: item.Description, ShareType: item.ShareType,
			Permissions: item.Permissions, Status: item.Status, ConnectionCount: item.ConnectionCount,
			Scope: item.Scope, Special: item.Special, Enabled: item.Enabled, Source: item.Source,
		})
	}
	return items, nil
}
