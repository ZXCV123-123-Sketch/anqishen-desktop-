package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	messageBoxProc       = windows.NewLazySystemDLL("user32.dll").NewProc("MessageBoxW")
	findWindowProc       = windows.NewLazySystemDLL("user32.dll").NewProc("FindWindowW")
	setForegroundProc    = windows.NewLazySystemDLL("user32.dll").NewProc("SetForegroundWindow")
	showWindowProc       = windows.NewLazySystemDLL("user32.dll").NewProc("ShowWindow")
	setWindowPosProc     = windows.NewLazySystemDLL("user32.dll").NewProc("SetWindowPos")
	kernel32Notification = windows.NewLazySystemDLL("kernel32.dll")
	createActCtxProc     = kernel32Notification.NewProc("CreateActCtxW")
	activateActCtxProc   = kernel32Notification.NewProc("ActivateActCtx")
	deactivateActCtxProc = kernel32Notification.NewProc("DeactivateActCtx")
	releaseActCtxProc    = kernel32Notification.NewProc("ReleaseActCtx")
)

type activationContext struct {
	Size                  uint32
	Flags                 uint32
	Source                *uint16
	ProcessorArchitecture uint16
	LanguageID            uint16
	AssemblyDirectory     *uint16
	ResourceName          *uint16
	ApplicationName       *uint16
	Module                windows.Handle
}

const taskDialogManifest = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
    </dependentAssembly>
  </dependency>
</assembly>`

func notifyInteractiveSession(title, message, priority string) (uint32, error) {
	title = strings.TrimSpace(title)
	message = strings.TrimSpace(message)
	if message == "" {
		return 0, fmt.Errorf("提醒消息内容不能为空")
	}
	if title == "" {
		title = "安企神管理端提醒"
	}
	titleRunes := []rune(title)
	if len(titleRunes) > 100 {
		title = string(titleRunes[:100])
	}
	messageRunes := []rune(message)
	if len(messageRunes) > 2000 {
		message = string(messageRunes[:2000])
	}
	return launchProcessInActiveUserSession([]string{"notify-session", "--title", title, "--message", message, "--priority", priority}, false, "notification helper")
}

func showInteractiveNotification(title, message, priority string) error {
	title = strings.TrimSpace(title)
	message = strings.TrimSpace(message)
	if message == "" {
		return fmt.Errorf("提醒消息内容不能为空")
	}
	if title == "" {
		title = "安企神管理端提醒"
	}
	if err := showWpfNotification(title, message, priority); err == nil {
		return nil
	}
	go bringNotificationToFront(title)
	if err := showTaskDialog(title, message); err == nil {
		return nil
	}
	go bringNotificationToFront(title)
	return showMessageBox(title, message)
}

func bringNotificationToFront(title string) {
	titlePointer, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return
	}
	const (
		swShow        = 5
		hwndTopmost   = ^uintptr(0)
		swpNoSize     = 0x0001
		swpNoMove     = 0x0002
		swpShowWindow = 0x0040
	)
	for attempt := 0; attempt < 50; attempt++ {
		windowHandle, _, _ := findWindowProc.Call(0, uintptr(unsafe.Pointer(titlePointer)))
		if windowHandle != 0 {
			showWindowProc.Call(windowHandle, swShow)
			setForegroundProc.Call(windowHandle)
			setWindowPosProc.Call(windowHandle, hwndTopmost, 0, 0, 0, 0, swpNoSize|swpNoMove|swpShowWindow)
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func showTaskDialog(title, message string) error {
	manifestPath := filepath.Join(os.TempDir(), fmt.Sprintf("anqishen-taskdialog-%d.manifest", os.Getpid()))
	if err := os.WriteFile(manifestPath, []byte(taskDialogManifest), 0o600); err != nil {
		return err
	}
	defer os.Remove(manifestPath)

	sourcePointer, err := windows.UTF16PtrFromString(manifestPath)
	if err != nil {
		return err
	}
	context := activationContext{
		Size:   uint32(unsafe.Sizeof(activationContext{})),
		Source: sourcePointer,
	}
	contextHandle, _, callErr := createActCtxProc.Call(uintptr(unsafe.Pointer(&context)))
	if contextHandle == 0 || windows.Handle(contextHandle) == windows.InvalidHandle {
		return fmt.Errorf("创建 TaskDialog 激活上下文失败: %w", callErr)
	}
	defer releaseActCtxProc.Call(contextHandle)

	var cookie uintptr
	activated, _, callErr := activateActCtxProc.Call(contextHandle, uintptr(unsafe.Pointer(&cookie)))
	if activated == 0 {
		return fmt.Errorf("激活 TaskDialog 上下文失败: %w", callErr)
	}
	defer deactivateActCtxProc.Call(0, cookie)

	module, err := windows.LoadLibrary("comctl32.dll")
	if err != nil {
		return err
	}
	address, err := windows.GetProcAddress(module, "TaskDialog")
	if err != nil {
		return err
	}

	titlePointer, _ := windows.UTF16PtrFromString(title)
	messagePointer, _ := windows.UTF16PtrFromString(message)
	var selectedButton int32
	const okButton = 1
	informationIcon := uintptr(0)
	result, _, callErr := syscall.SyscallN(
		address,
		0,
		0,
		uintptr(unsafe.Pointer(titlePointer)),
		uintptr(unsafe.Pointer(messagePointer)),
		0,
		okButton,
		informationIcon,
		uintptr(unsafe.Pointer(&selectedButton)),
	)
	if int32(result) < 0 {
		return fmt.Errorf("TaskDialog 返回失败: %w", callErr)
	}
	return nil
}

func showMessageBox(title, message string) error {
	titlePointer, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return err
	}
	messagePointer, err := windows.UTF16PtrFromString(message)
	if err != nil {
		return err
	}
	const flags = 0x00000040 | 0x00040000 | 0x00010000
	result, _, callErr := messageBoxProc.Call(0, uintptr(unsafe.Pointer(messagePointer)), uintptr(unsafe.Pointer(titlePointer)), flags)
	if result != 0 {
		return nil
	}
	if callErr == nil {
		return fmt.Errorf("显示提醒消息失败")
	}
	return fmt.Errorf("显示提醒消息失败: %w", callErr)
}
