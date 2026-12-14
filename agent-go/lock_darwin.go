//go:build darwin

package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"time"
)

func lockInteractiveWorkstation() (uint32, error) {
	if err := lockCurrentWorkstation(); err != nil {
		return 0, err
	}
	return 0, nil
}

func lockCurrentWorkstation() error {
	candidates := []string{
		"/System/Library/CoreServices/Menu Extras/User.menu/Contents/Resources/CGSession",
	}
	for _, candidate := range candidates {
		if _, err := os.Stat(candidate); err == nil {
			if err := exec.Command(candidate, "-suspend").Run(); err == nil {
				return nil
			}
		}
	}
	if err := exec.Command("osascript", "-e", "tell application \"System Events\" to key code 12 using {control down, command down}").Run(); err != nil {
		return fmt.Errorf("macOS 锁屏失败: %w", err)
	}
	return nil
}

func launchProcessInActiveUserSessionCapture(arguments []string, timeout time.Duration) ([]byte, error) {
	executable, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("获取 Agent 程序路径失败: %w", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	command := exec.CommandContext(ctx, executable, arguments...)
	output, commandErr := command.CombinedOutput()
	if ctx.Err() == context.DeadlineExceeded {
		return output, fmt.Errorf("macOS 会话采集超时")
	}
	if commandErr != nil {
		return output, fmt.Errorf("macOS 会话采集失败: %w %s", commandErr, string(output))
	}
	return output, nil
}
