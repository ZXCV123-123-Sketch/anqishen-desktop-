//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"time"
)

const macWindowListScript = `
tell application "System Events"
  set outputText to ""
  repeat with appProcess in (application processes whose background only is false)
    set processName to name of appProcess
    set processId to unix id of appProcess
    set isFrontmost to frontmost of appProcess
    repeat with appWindow in windows of appProcess
      set windowTitle to ""
      try
        set windowTitle to name of appWindow
      end try
      set positionValue to position of appWindow
      set sizeValue to size of appWindow
      set outputText to outputText & processName & tab & processId & tab & isFrontmost & tab & windowTitle & tab & (item 1 of positionValue) & tab & (item 2 of positionValue) & tab & (item 1 of sizeValue) & tab & (item 2 of sizeValue) & linefeed
    end repeat
  end repeat
  return outputText
end tell
`

func collectWindowListSnapshot() (windowListSnapshot, error) {
	output, err := exec.Command("osascript", "-e", macWindowListScript).Output()
	if err != nil {
		if exitError, ok := err.(*exec.ExitError); ok {
			return windowListSnapshot{}, fmt.Errorf("读取 macOS 窗口失败: %s", strings.TrimSpace(string(exitError.Stderr)))
		}
		return windowListSnapshot{}, fmt.Errorf("读取 macOS 窗口失败: %w", err)
	}
	windowsList := make([]desktopWindowInfo, 0, 64)
	frontAssigned := false
	order := 0
	for _, line := range strings.Split(strings.ReplaceAll(string(output), "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\t")
		if len(parts) < 8 {
			continue
		}
		pidValue, _ := strconv.Atoi(strings.TrimSpace(parts[1]))
		xValue, _ := strconv.Atoi(strings.TrimSpace(parts[4]))
		yValue, _ := strconv.Atoi(strings.TrimSpace(parts[5]))
		widthValue, _ := strconv.Atoi(strings.TrimSpace(parts[6]))
		heightValue, _ := strconv.Atoi(strings.TrimSpace(parts[7]))
		foreground := strings.TrimSpace(parts[2]) == "true" && !frontAssigned
		if foreground {
			frontAssigned = true
		}
		order++
		windowsList = append(windowsList, desktopWindowInfo{
			Handle: fmt.Sprintf("mac-%d-%d", pidValue, order), Title: strings.TrimSpace(parts[3]),
			ProcessName: strings.TrimSpace(parts[0]), ProcessID: uint32(pidValue), Foreground: foreground,
			Visible: true, X: int32(xValue), Y: int32(yValue), Width: int32(widthValue), Height: int32(heightValue), Order: order,
		})
	}
	sort.SliceStable(windowsList, func(left, right int) bool {
		if windowsList[left].Foreground != windowsList[right].Foreground {
			return windowsList[left].Foreground
		}
		return windowsList[left].Order < windowsList[right].Order
	})
	truncated := false
	if len(windowsList) > 500 {
		windowsList = windowsList[:500]
		truncated = true
	}
	return windowListSnapshot{CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: "macos", SessionLabel: "macOS 桌面", Windows: windowsList, Truncated: truncated}, nil
}
