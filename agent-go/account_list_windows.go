//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type windowsAccountRecord struct {
	Name          string   `json:"name"`
	DisplayName   string   `json:"displayName"`
	AccountType   string   `json:"accountType"`
	Enabled       bool     `json:"enabled"`
	Administrator bool     `json:"administrator"`
	Domain        string   `json:"domain"`
	Computer      string   `json:"computer"`
	Groups        []string `json:"groups"`
	LastLogin     string   `json:"lastLogin"`
	Source        string   `json:"source"`
	Description   string   `json:"description"`
}

const windowsAccountListScript = `
$ErrorActionPreference = 'SilentlyContinue'
$computer = [Environment]::MachineName
$domain = [Environment]::UserDomain
$adminSid = 'S-1-5-32-544'
$adminMembers = @()
$adminGroup = Get-LocalGroup | Where-Object { $_.SID.Value -eq $adminSid } | Select-Object -First 1
if ($adminGroup) {
  $adminMembers = @(Get-LocalGroupMember -Group $adminGroup.Name | ForEach-Object { [string]$_.SID.Value })
}
$users = @()
try {
  $users = @(Get-LocalUser)
} catch {
  $users = @()
}
if ($users.Count -eq 0) {
  $users = @(Get-CimInstance Win32_UserAccount -Filter "LocalAccount=True")
}
$records = @()
foreach ($user in $users) {
  $sid = ''
  if ($user.SID) { $sid = [string]$user.SID }
  $groups = @()
  foreach ($group in @(Get-LocalGroup)) {
    $members = @()
    try { $members = @(Get-LocalGroupMember -Group $group.Name) } catch {}
    $found = $members | Where-Object {
      ($sid -ne '' -and [string]$_.SID.Value -eq $sid) -or
      $_.Name -eq $user.Name -or
      $_.Name -eq "$domain\$($user.Name)"
    } | Select-Object -First 1
    if ($found) { $groups += [string]$group.Name }
  }
  $enabled = $true
  if ($null -ne $user.Enabled) { $enabled = [bool]$user.Enabled }
  elseif ($null -ne $user.Disabled) { $enabled = -not [bool]$user.Disabled }
  $lastLogin = ''
  if ($user.LastLogon) { $lastLogin = $user.LastLogon.ToString('o') }
  $accountType = 'local'
  if ($user.PrincipalSource -eq 'MicrosoftAccount') { $accountType = 'microsoft' }
  elseif ($user.PrincipalSource -eq 'AzureAD') { $accountType = 'azure' }
  elseif ($user.PrincipalSource -eq 'ActiveDirectory') { $accountType = 'domain' }
  $records += [pscustomobject]@{
    name = [string]$user.Name
    displayName = [string]$user.FullName
    accountType = $accountType
    enabled = $enabled
    administrator = ($adminMembers -contains $sid)
    domain = if ($user.Domain) { [string]$user.Domain } else { $domain }
    computer = $computer
    groups = @($groups | Sort-Object -Unique)
    lastLogin = $lastLogin
    source = 'Windows 本地账户'
    description = [string]$user.Description
  }
}
ConvertTo-Json -InputObject @($records) -Compress -Depth 5
`

func collectPlatformAccountList() ([]accountListItem, error) {
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", powershellUTF8Prefix+windowsAccountListScript).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return nil, fmt.Errorf("读取 Windows 账户失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return nil, fmt.Errorf("读取 Windows 账户失败: %w", err)
	}
	output = bytes.TrimSpace(output)
	if len(output) == 0 || bytes.Equal(output, []byte("null")) {
		return []accountListItem{}, nil
	}
	var raw []windowsAccountRecord
	if err := json.Unmarshal(output, &raw); err != nil {
		return nil, fmt.Errorf("解析 Windows 账户失败: %w", err)
	}
	accounts := make([]accountListItem, 0, len(raw))
	for _, item := range raw {
		accounts = append(accounts, accountListItem{
			Name: item.Name, DisplayName: item.DisplayName, AccountType: item.AccountType,
			Enabled: item.Enabled, Administrator: item.Administrator, Domain: item.Domain,
			Computer: item.Computer, Groups: item.Groups, LastLogin: item.LastLogin,
			Source: item.Source, Description: item.Description,
		})
	}
	return accounts, nil
}
