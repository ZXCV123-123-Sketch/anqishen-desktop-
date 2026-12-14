//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

const macActivityScript = `
tell application "System Events"
  set frontProcess to first application process whose frontmost is true
  set processName to name of frontProcess
  set windowTitle to ""
  try
    set windowTitle to name of front window of frontProcess
  end try
  return processName & tab & windowTitle
end tell
`

func collectActivitySample() (activitySample, error) {
	output, err := exec.Command("osascript", "-e", macActivityScript).Output()
	if err != nil {
		return activitySample{}, fmt.Errorf("读取 macOS 前台窗口失败: %w", err)
	}
	parts := strings.SplitN(strings.TrimSpace(string(output)), "\t", 2)
	appName := strings.TrimSpace(parts[0])
	title := ""
	if len(parts) > 1 {
		title = strings.TrimSpace(parts[1])
	}
	if appName == "" {
		return activitySample{}, fmt.Errorf("macOS 前台应用为空")
	}
	return activitySample{AppName: appName, ProcessName: appName, WindowTitle: title, IdleSeconds: 0, Active: true}, nil
}

func ensureSessionActivityHelper(_ options) error       { return nil }
func acquireActivityHelperMutex() (func(), bool, error) { return func() {}, false, nil }
func parentProcessExited(pid int) bool                  { return false }
