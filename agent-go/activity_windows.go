//go:build windows

package main

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"unsafe"

	"github.com/shirou/gopsutil/v4/process"
	"golang.org/x/sys/windows"
)

var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	kernel32                = windows.NewLazySystemDLL("kernel32.dll")
	procGetForegroundWindow = user32.NewProc("GetForegroundWindow")
	procGetWindowTextW      = user32.NewProc("GetWindowTextW")
	procGetWindowThreadPID  = user32.NewProc("GetWindowThreadProcessId")
	procGetLastInputInfo    = user32.NewProc("GetLastInputInfo")
	procGetTickCount        = kernel32.NewProc("GetTickCount")
)

type lastInputInfo struct {
	Size uint32
	Time uint32
}

func collectActivitySample() (activitySample, error) {
	hwnd, _, _ := procGetForegroundWindow.Call()
	titleBuffer := make([]uint16, 2048)
	if hwnd != 0 {
		_, _, _ = procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&titleBuffer[0])), uintptr(len(titleBuffer)))
	}
	var pid uint32
	if hwnd != 0 {
		_, _, _ = procGetWindowThreadPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	}
	processName := "Unknown"
	if pid > 0 {
		if proc, err := process.NewProcess(int32(pid)); err == nil {
			if name, nameErr := proc.Name(); nameErr == nil && name != "" {
				processName = strings.TrimSuffix(name, ".exe")
			}
		}
	}
	idleSeconds := uint32(0)
	info := lastInputInfo{Size: uint32(unsafe.Sizeof(lastInputInfo{}))}
	if ok, _, _ := procGetLastInputInfo.Call(uintptr(unsafe.Pointer(&info))); ok != 0 {
		tick, _, _ := procGetTickCount.Call()
		idleMillis := uint32(tick) - info.Time
		idleSeconds = idleMillis / 1000
	}
	windowTitle := windows.UTF16ToString(titleBuffer)
	return activitySample{
		AppName: processName, ProcessName: processName, WindowTitle: windowTitle,
		IdleSeconds: int(idleSeconds), Active: idleSeconds < 120,
	}, nil
}

func ensureSessionActivityHelper(opts options) error {
	_, err := launchProcessInActiveUserSession([]string{
		"activity-helper",
		"--server", opts.server,
		"--data-dir", opts.dataDir,
		"--parent-pid", strconv.Itoa(os.Getpid()),
	}, false, "activity helper")
	return err
}

func acquireActivityHelperMutex() (func(), bool, error) {
	var sessionID uint32
	if err := windows.ProcessIdToSessionId(windows.GetCurrentProcessId(), &sessionID); err != nil {
		return nil, false, err
	}
	name, err := windows.UTF16PtrFromString(fmt.Sprintf(`Local\AnQiShenAgentActivityHelper-%d`, sessionID))
	if err != nil {
		return nil, false, err
	}
	handle, err := windows.CreateMutex(nil, false, name)
	if err != nil {
		if handle != 0 {
			_ = windows.CloseHandle(handle)
		}
		if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
			return func() {}, true, nil
		}
		return nil, false, err
	}
	return func() { _ = windows.CloseHandle(handle) }, false, nil
}

func parentProcessExited(pid int) bool {
	if pid <= 0 {
		return false
	}
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return true
	}
	defer windows.CloseHandle(snapshot)
	entry := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	if err := windows.Process32First(snapshot, &entry); err != nil {
		return true
	}
	for {
		if entry.ProcessID == uint32(pid) {
			return false
		}
		if err := windows.Process32Next(snapshot, &entry); err != nil {
			return true
		}
	}
}
