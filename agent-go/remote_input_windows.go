//go:build windows

package main

import (
	"fmt"
	"os/exec"
	"strings"

	"golang.org/x/sys/windows"
)

var (
	remoteUser32         = windows.NewLazySystemDLL("user32.dll")
	procRemoteSetCursor  = remoteUser32.NewProc("SetCursorPos")
	procRemoteMouseEvent = remoteUser32.NewProc("mouse_event")
	procRemoteKeybdEvent = remoteUser32.NewProc("keybd_event")
	procRemoteGetMetrics = remoteUser32.NewProc("GetSystemMetrics")
)

const (
	remoteSMXVirtualScreen  = 76
	remoteSMYVirtualScreen  = 77
	remoteSMCXVirtualScreen = 78
	remoteSMCYVirtualScreen = 79
	remoteMouseLeftDown     = 0x0002
	remoteMouseLeftUp       = 0x0004
	remoteMouseRightDown    = 0x0008
	remoteMouseRightUp      = 0x0010
	remoteKeyUp             = 0x0002
)

func remoteScreenMetric(index int) int {
	value, _, _ := procRemoteGetMetrics.Call(uintptr(index))
	return int(int32(value))
}

func remoteClick(event remoteInputEvent) error {
	left := remoteScreenMetric(remoteSMXVirtualScreen)
	top := remoteScreenMetric(remoteSMYVirtualScreen)
	width := remoteScreenMetric(remoteSMCXVirtualScreen)
	height := remoteScreenMetric(remoteSMCYVirtualScreen)
	if width <= 0 || height <= 0 { return fmt.Errorf("无法获取远程屏幕尺寸") }
	xRatio := event.X
	yRatio := event.Y
	if xRatio < 0 { xRatio = 0 }
	if xRatio > 1 { xRatio = 1 }
	if yRatio < 0 { yRatio = 0 }
	if yRatio > 1 { yRatio = 1 }
	x := left + int(xRatio*float64(width-1))
	y := top + int(yRatio*float64(height-1))
	result, _, callErr := procRemoteSetCursor.Call(uintptr(x), uintptr(y))
	if result == 0 { return fmt.Errorf("移动远程鼠标失败: %v", callErr) }
	down, up := uintptr(remoteMouseLeftDown), uintptr(remoteMouseLeftUp)
	if strings.EqualFold(strings.TrimSpace(event.Button), "right") {
		down, up = remoteMouseRightDown, remoteMouseRightUp
	}
	procRemoteMouseEvent.Call(down, 0, 0, 0, 0)
	procRemoteMouseEvent.Call(up, 0, 0, 0, 0)
	return nil
}

func remoteKeyVirtualCode(key string) (byte, bool) {
	switch strings.ToLower(strings.TrimSpace(key)) {
	case "enter", "return": return 0x0D, true
	case "backspace": return 0x08, true
	case "tab": return 0x09, true
	case "escape", "esc": return 0x1B, true
	case "delete", "del": return 0x2E, true
	case "up": return 0x26, true
	case "down": return 0x28, true
	case "left": return 0x25, true
	case "right": return 0x27, true
	case "home": return 0x24, true
	case "end": return 0x23, true
	default: return 0, false
	}
}

func remotePressKey(key string) error {
	code, ok := remoteKeyVirtualCode(key)
	if !ok { return fmt.Errorf("不支持的按键: %s", key) }
	procRemoteKeybdEvent.Call(uintptr(code), 0, 0, 0)
	procRemoteKeybdEvent.Call(uintptr(code), 0, uintptr(remoteKeyUp), 0)
	return nil
}

func remotePasteText(text string) error {
	command := exec.Command("cmd.exe", "/c", "clip")
	command.Stdin = strings.NewReader(text)
	if err := command.Run(); err != nil { return fmt.Errorf("写入远程剪贴板失败: %w", err) }
	const control = 0x11
	const vKey = 0x56
	procRemoteKeybdEvent.Call(control, 0, 0, 0)
	procRemoteKeybdEvent.Call(vKey, 0, 0, 0)
	procRemoteKeybdEvent.Call(vKey, 0, uintptr(remoteKeyUp), 0)
	procRemoteKeybdEvent.Call(control, 0, uintptr(remoteKeyUp), 0)
	return nil
}

func performRemoteInput(event remoteInputEvent) error {
	switch strings.ToLower(strings.TrimSpace(event.Kind)) {
	case "click": return remoteClick(event)
	case "key": return remotePressKey(event.Key)
	case "text":
		if event.Text == "" { return nil }
		return remotePasteText(event.Text)
	default:
		return fmt.Errorf("不支持的远程输入类型")
	}
}