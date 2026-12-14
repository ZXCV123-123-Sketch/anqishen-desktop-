//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func executePlatformCommand(command agentCommand) (commandResult, bool) {
	switch command.Type {
	case "lock":
		if err := lockCurrentWorkstation(); err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}, true
		}
		return commandResult{Status: "success", Result: map[string]any{"locked": true, "method": "macOS-user-session"}}, true
	case "shutdown":
		if err := exec.Command("osascript", "-e", "tell application \"System Events\" to shut down").Run(); err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("macOS 关机失败: %v", err)}, true
		}
		return commandResult{Status: "success", Result: map[string]any{"scheduled": true}}, true
	case "restart":
		if err := exec.Command("osascript", "-e", "tell application \"System Events\" to restart").Run(); err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("macOS 重启失败: %v", err)}, true
		}
		return commandResult{Status: "success", Result: map[string]any{"scheduled": true}}, true
	case "notify":
		title := strings.TrimSpace(fmt.Sprint(command.Payload["title"]))
		message := strings.TrimSpace(fmt.Sprint(command.Payload["message"]))
		priority := strings.TrimSpace(fmt.Sprint(command.Payload["priority"]))
		if priority == "" || priority == "<nil>" {
			priority = "normal"
		}
		if message == "" {
			return commandResult{Status: "failed", ErrorMessage: "提醒消息内容不能为空"}, true
		}
		if title == "" {
			title = "安企神管理端提醒"
		}
		if _, err := notifyInteractiveSession(title, message, priority); err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}, true
		}
		return commandResult{Status: "success", Result: map[string]any{"notified": true, "title": title, "message": message}}, true
	default:
		return commandResult{}, false
	}
}
