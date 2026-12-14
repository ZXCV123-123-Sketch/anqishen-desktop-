//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type windowsScheduledTask struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	State   string `json:"state"`
	Enabled bool   `json:"enabled"`
	Trigger string `json:"trigger"`
	Command string `json:"command"`
	User    string `json:"user"`
	LastRun string `json:"lastRun"`
	NextRun string `json:"nextRun"`
	Source  string `json:"source"`
}

func collectPlatformScheduledTasks() ([]scheduledTaskItem, error) {
	script := `$ErrorActionPreference = 'SilentlyContinue'
$items = @(Get-ScheduledTask | ForEach-Object {
  $task = $_
  $info = $null
  try { $info = Get-ScheduledTaskInfo -TaskName $task.TaskName -TaskPath $task.TaskPath } catch {}
  $trigger = @($task.Triggers | ForEach-Object {
    $name = $_.CimClass.CimClassName
    if ($_.StartBoundary) { "$name $($_.StartBoundary)" } else { $name }
  }) -join '; '
  $command = @($task.Actions | ForEach-Object {
    $exec = $_.Execute
    $args = $_.Arguments
    if ($exec) { if ($args) { "$exec $args" } else { $exec } }
  }) -join '; '
  $lastRun = ''
  $nextRun = ''
  if ($info) {
    $lastRun = [string]$info.LastRunTime
    $nextRun = [string]$info.NextRunTime
  }
  [pscustomobject]@{
    name = $task.TaskName
    path = $task.TaskPath
    state = [string]$task.State
    enabled = [bool]$task.Settings.Enabled
    trigger = $trigger
    command = $command
    user = $task.Principal.UserId
    lastRun = $lastRun
    nextRun = $nextRun
    source = 'Windows Task Scheduler'
  }
})
if ($items.Count -eq 0) { '[]' } else { $items | ConvertTo-Json -Compress -Depth 4 }`
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", powershellUTF8Prefix+script).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return nil, fmt.Errorf("读取计划任务失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return nil, fmt.Errorf("读取计划任务失败: %w", err)
	}
	output = bytes.TrimSpace(output)
	if len(output) == 0 || bytes.Equal(output, []byte("null")) {
		return []scheduledTaskItem{}, nil
	}
	if output[0] == '{' {
		output = append([]byte("["), output...)
		output = append(output, ']')
	}
	var raw []windowsScheduledTask
	if err := json.Unmarshal(output, &raw); err != nil {
		return nil, fmt.Errorf("解析计划任务失败: %w", err)
	}
	items := make([]scheduledTaskItem, 0, len(raw))
	for _, task := range raw {
		items = append(items, scheduledTaskItem{
			Name: task.Name, Path: task.Path, State: task.State, Enabled: task.Enabled,
			Trigger: task.Trigger, Command: task.Command, User: task.User,
			LastRun: task.LastRun, NextRun: task.NextRun, Source: task.Source,
		})
	}
	return items, nil
}
