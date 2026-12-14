//go:build linux

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func performRemoteInput(event remoteInputEvent) error {
	if _, err := exec.LookPath("xdotool"); err != nil { return fmt.Errorf("Linux 远程协助需要安装 xdotool") }
	switch strings.ToLower(strings.TrimSpace(event.Kind)) {
	case "click":
		if event.X < 0 { event.X = 0 }
		if event.X > 1 { event.X = 1 }
		if event.Y < 0 { event.Y = 0 }
		if event.Y > 1 { event.Y = 1 }
		return exec.Command("xdotool", "mousemove", fmt.Sprintf("%d%%", int(event.X*100)), fmt.Sprintf("%d%%", int(event.Y*100)), "click", "1").Run()
	case "key": return exec.Command("xdotool", "key", event.Key).Run()
	case "text": return exec.Command("xdotool", "type", "--clearmodifiers", event.Text).Run()
	default: return fmt.Errorf("不支持的远程输入类型")
	}
}