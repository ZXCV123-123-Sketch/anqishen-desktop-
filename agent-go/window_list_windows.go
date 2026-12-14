//go:build windows

package main

import (
	"fmt"
	"sort"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/shirou/gopsutil/v4/process"
	"golang.org/x/sys/windows"
)

var (
	procEnumWindows     = user32.NewProc("EnumWindows")
	procIsWindowVisible = user32.NewProc("IsWindowVisible")
	procGetWindowRect   = user32.NewProc("GetWindowRect")
)

type windowRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

func collectWindowListSnapshot() (windowListSnapshot, error) {
	windowsList := make([]desktopWindowInfo, 0, 64)
	foreground, _, _ := procGetForegroundWindow.Call()
	order := 0
	callback := syscall.NewCallback(func(hwnd uintptr, _ uintptr) uintptr {
		order++
		visible, _, _ := procIsWindowVisible.Call(hwnd)
		if visible == 0 {
			return 1
		}
		titleBuffer := make([]uint16, 2048)
		_, _, _ = procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&titleBuffer[0])), uintptr(len(titleBuffer)))
		title := strings.TrimSpace(windows.UTF16ToString(titleBuffer))
		if title == "" {
			return 1
		}
		var pid uint32
		_, _, _ = procGetWindowThreadPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
		processName := "Unknown"
		if pid > 0 {
			if proc, err := process.NewProcess(int32(pid)); err == nil {
				if name, nameErr := proc.Name(); nameErr == nil && name != "" {
					processName = strings.TrimSuffix(name, ".exe")
				}
			}
		}
		var rect windowRect
		_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&rect)))
		width := rect.Right - rect.Left
		height := rect.Bottom - rect.Top
		if width < 0 {
			width = 0
		}
		if height < 0 {
			height = 0
		}
		windowsList = append(windowsList, desktopWindowInfo{
			Handle: fmt.Sprintf("0x%X", hwnd), Title: title, ProcessName: processName, ProcessID: pid,
			Foreground: hwnd == foreground, Visible: true, X: rect.Left, Y: rect.Top,
			Width: width, Height: height, Order: order,
		})
		return 1
	})
	result, _, callErr := procEnumWindows.Call(callback, 0)
	if result == 0 && callErr != nil && callErr != syscall.Errno(0) {
		return windowListSnapshot{}, fmt.Errorf("枚举窗口失败: %w", callErr)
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
	var sessionID uint32
	_ = windows.ProcessIdToSessionId(windows.GetCurrentProcessId(), &sessionID)
	return windowListSnapshot{CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: "windows", SessionLabel: fmt.Sprintf("Windows 会话 %d", sessionID), SessionID: sessionID, Windows: windowsList, Truncated: truncated}, nil
}
