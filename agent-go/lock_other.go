//go:build !windows && !darwin

package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"time"
)

func lockInteractiveWorkstation() (uint32, error) {
	return 0, errors.New("当前系统不支持 Windows 交互会话锁屏")
}

func lockCurrentWorkstation() error {
	return errors.New("当前系统不支持 Windows 锁屏")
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
		return output, fmt.Errorf("当前用户会话采集超时")
	}
	if commandErr != nil {
		return output, fmt.Errorf("当前用户会话采集失败: %w %s", commandErr, string(output))
	}
	return output, nil
}
