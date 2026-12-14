//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func appleScriptQuoted(value string) string {
	value = strings.ReplaceAll(value, "\\", "\\\\")
	value = strings.ReplaceAll(value, "\"", "\\\"")
	return "\"" + value + "\""
}

func showInteractiveNotification(title, message, priority string) error {
	script := fmt.Sprintf("display notification %s with title %s", appleScriptQuoted(message), appleScriptQuoted(title))
	return exec.Command("osascript", "-e", script).Run()
}

func notifyInteractiveSession(title, message, priority string) (uint32, error) {
	if strings.TrimSpace(message) == "" {
		return 0, fmt.Errorf("提醒消息内容不能为空")
	}
	if strings.TrimSpace(title) == "" {
		title = "安企神管理端提醒"
	}
	if err := showInteractiveNotification(title, message, priority); err != nil {
		return 0, err
	}
	return 0, nil
}
