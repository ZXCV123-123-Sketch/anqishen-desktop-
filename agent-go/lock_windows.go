package main

import (
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const invalidSessionID = ^uint32(0)

var lockWorkStationProc = windows.NewLazySystemDLL("user32.dll").NewProc("LockWorkStation")

func lockInteractiveWorkstation() (uint32, error) {
	return launchProcessInActiveUserSession([]string{"lock-session"}, true, "lock helper")
}

func launchProcessInActiveUserSession(arguments []string, wait bool, label string) (uint32, error) {
	if err := enableSessionLaunchPrivileges(); err != nil {
		return 0, fmt.Errorf("启用会话启动所需系统权限失败: %w", err)
	}
	sessionID, userToken, err := activeUserToken()
	if err != nil {
		return 0, err
	}
	defer userToken.Close()

	executable, err := os.Executable()
	if err != nil {
		return sessionID, fmt.Errorf("获取 Agent 程序路径失败: %w", err)
	}
	application, _ := windows.UTF16PtrFromString(executable)
	commandParts := []string{syscall.EscapeArg(executable)}
	for _, argument := range arguments {
		commandParts = append(commandParts, syscall.EscapeArg(argument))
	}
	commandLine, _ := windows.UTF16PtrFromString(strings.Join(commandParts, " "))
	desktop, _ := windows.UTF16PtrFromString(`winsta0\default`)
	startup := windows.StartupInfo{
		Cb:         uint32(unsafe.Sizeof(windows.StartupInfo{})),
		Desktop:    desktop,
		Flags:      windows.STARTF_USESHOWWINDOW,
		ShowWindow: windows.SW_HIDE,
	}
	var process windows.ProcessInformation
	err = windows.CreateProcessAsUser(
		userToken,
		application,
		commandLine,
		nil,
		nil,
		false,
		windows.CREATE_UNICODE_ENVIRONMENT|windows.CREATE_NO_WINDOW,
		nil,
		nil,
		&startup,
		&process,
	)
	if err != nil {
		return sessionID, fmt.Errorf("在活动用户会话中启动%s失败: %w", label, err)
	}
	defer windows.CloseHandle(process.Thread)
	defer windows.CloseHandle(process.Process)

	var processSessionID uint32
	if err := windows.ProcessIdToSessionId(process.ProcessId, &processSessionID); err != nil {
		return sessionID, fmt.Errorf("校验%s会话失败: %w", label, err)
	}
	if processSessionID != sessionID {
		return sessionID, fmt.Errorf("%s启动在错误会话: got %d, want %d", label, processSessionID, sessionID)
	}
	log.Printf("%s started: pid=%d session=%d", label, process.ProcessId, processSessionID)
	if !wait {
		return sessionID, nil
	}

	event, err := windows.WaitForSingleObject(process.Process, 5000)
	if err != nil {
		return sessionID, fmt.Errorf("等待%s失败: %w", label, err)
	}
	if event != windows.WAIT_OBJECT_0 {
		return sessionID, fmt.Errorf("%s未在 5 秒内完成", label)
	}
	var exitCode uint32
	if err := windows.GetExitCodeProcess(process.Process, &exitCode); err != nil {
		return sessionID, fmt.Errorf("读取%s结果失败: %w", label, err)
	}
	if exitCode != 0 {
		return sessionID, fmt.Errorf("%s返回错误码 %d", label, exitCode)
	}
	return sessionID, nil
}

func launchProcessInActiveUserSessionCapture(arguments []string, timeout time.Duration) ([]byte, error) {
	if err := enableSessionLaunchPrivileges(); err != nil {
		return nil, fmt.Errorf("启用会话启动所需系统权限失败: %w", err)
	}
	sessionID, userToken, err := activeUserToken()
	if err != nil {
		return nil, err
	}
	defer userToken.Close()

	executable, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("获取 Agent 程序路径失败: %w", err)
	}
	application, _ := windows.UTF16PtrFromString(executable)
	commandParts := []string{syscall.EscapeArg(executable)}
	for _, argument := range arguments {
		commandParts = append(commandParts, syscall.EscapeArg(argument))
	}
	commandLine, _ := windows.UTF16PtrFromString(strings.Join(commandParts, " "))

	outputFile, err := os.CreateTemp("", "anqishen-session-output-*")
	if err != nil {
		return nil, fmt.Errorf("创建会话输出文件失败: %w", err)
	}
	outputPath := outputFile.Name()
	defer os.Remove(outputPath)
	defer outputFile.Close()
	outputHandle := windows.Handle(outputFile.Fd())
	if err := windows.SetHandleInformation(outputHandle, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); err != nil {
		return nil, fmt.Errorf("设置会话输出句柄失败: %w", err)
	}

	desktop, _ := windows.UTF16PtrFromString(`winsta0\default`)
	startup := windows.StartupInfo{
		Cb:         uint32(unsafe.Sizeof(windows.StartupInfo{})),
		Desktop:    desktop,
		Flags:      windows.STARTF_USESHOWWINDOW | windows.STARTF_USESTDHANDLES,
		ShowWindow: windows.SW_HIDE,
		StdOutput:  outputHandle,
		StdErr:     outputHandle,
	}
	var process windows.ProcessInformation
	err = windows.CreateProcessAsUser(
		userToken,
		application,
		commandLine,
		nil,
		nil,
		true,
		windows.CREATE_UNICODE_ENVIRONMENT|windows.CREATE_NO_WINDOW,
		nil,
		nil,
		&startup,
		&process,
	)
	if err != nil {
		return nil, fmt.Errorf("在活动用户会话中启动采集失败: %w", err)
	}
	defer windows.CloseHandle(process.Thread)
	defer windows.CloseHandle(process.Process)
	event, err := windows.WaitForSingleObject(process.Process, uint32(timeout.Milliseconds()))
	if err != nil {
		return nil, fmt.Errorf("等待会话采集失败: %w", err)
	}
	if event != windows.WAIT_OBJECT_0 {
		_ = windows.TerminateProcess(process.Process, 1)
		return nil, fmt.Errorf("会话采集未在%s内完成", timeout)
	}
	var exitCode uint32
	if err := windows.GetExitCodeProcess(process.Process, &exitCode); err != nil {
		return nil, fmt.Errorf("读取会话采集结果失败: %w", err)
	}
	if _, err := outputFile.Seek(0, 0); err != nil {
		return nil, err
	}
	output, readErr := io.ReadAll(outputFile)
	if readErr != nil {
		return nil, fmt.Errorf("读取会话采集输出失败: %w", readErr)
	}
	if exitCode != 0 {
		return output, fmt.Errorf("会话采集返回错误码 %d", exitCode)
	}
	log.Printf("interactive capture completed: pid=%d session=%d bytes=%d", process.ProcessId, sessionID, len(output))
	return output, nil
}

func lockCurrentWorkstation() error {
	result, _, callErr := lockWorkStationProc.Call()
	if result != 0 {
		return nil
	}
	if callErr == nil {
		return fmt.Errorf("LockWorkStation 调用失败")
	}
	return fmt.Errorf("LockWorkStation 调用失败: %w", callErr)
}
func activeUserToken() (uint32, windows.Token, error) {
	var sessionIDs []uint32
	if console := windows.WTSGetActiveConsoleSessionId(); console != invalidSessionID {
		sessionIDs = appendUniqueSession(sessionIDs, console)
	}

	var sessions *windows.WTS_SESSION_INFO
	var count uint32
	if err := windows.WTSEnumerateSessions(windows.Handle(0), 0, 1, &sessions, &count); err == nil && sessions != nil {
		defer windows.WTSFreeMemory(uintptr(unsafe.Pointer(sessions)))
		for _, session := range unsafe.Slice(sessions, int(count)) {
			if session.State == windows.WTSActive {
				sessionIDs = appendUniqueSession(sessionIDs, session.SessionID)
			}
		}
	}

	var lastErr error
	for _, sessionID := range sessionIDs {
		var token windows.Token
		if err := windows.WTSQueryUserToken(sessionID, &token); err == nil {
			return sessionID, token, nil
		} else {
			lastErr = err
		}
	}
	if lastErr != nil {
		return 0, 0, fmt.Errorf("获取当前登录用户令牌失败: %w", lastErr)
	}
	return 0, 0, fmt.Errorf("没有找到已登录的活动 Windows 用户会话")
}

func appendUniqueSession(sessionIDs []uint32, sessionID uint32) []uint32 {
	for _, existing := range sessionIDs {
		if existing == sessionID {
			return sessionIDs
		}
	}
	return append(sessionIDs, sessionID)
}

func enableSessionLaunchPrivileges() error {
	var token windows.Token
	if err := windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ADJUST_PRIVILEGES|windows.TOKEN_QUERY, &token); err != nil {
		return err
	}
	defer token.Close()

	for _, name := range []string{"SeTcbPrivilege", "SeAssignPrimaryTokenPrivilege", "SeIncreaseQuotaPrivilege"} {
		privilegeName, err := windows.UTF16PtrFromString(name)
		if err != nil {
			return err
		}
		var luid windows.LUID
		if err := windows.LookupPrivilegeValue(nil, privilegeName, &luid); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		state := windows.Tokenprivileges{
			PrivilegeCount: 1,
			Privileges: [1]windows.LUIDAndAttributes{{
				Luid:       luid,
				Attributes: windows.SE_PRIVILEGE_ENABLED,
			}},
		}
		if err := windows.AdjustTokenPrivileges(token, false, &state, 0, nil, nil); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
	}
	return nil
}
