//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func collectPlatformScheduledTasks() ([]scheduledTaskItem, error) {
	items := make([]scheduledTaskItem, 0, 32)
	user := currentDarwinUser()
	if output, err := exec.Command("launchctl", "list").Output(); err == nil {
		for index, line := range strings.Split(string(output), "\n") {
			fields := strings.Fields(line)
			if index == 0 || len(fields) < 3 {
				continue
			}
			enabled := fields[0] != "-"
			items = append(items, scheduledTaskItem{
				Name: fields[len(fields)-1], Path: "launchctl", State: map[bool]string{true: "running", false: "stopped"}[enabled],
				Enabled: enabled, Source: "launchd", User: user,
			})
		}
	}
	if output, err := exec.Command("crontab", "-l").Output(); err == nil {
		for index, line := range strings.Split(string(output), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			fields := strings.Fields(line)
			if len(fields) < 6 {
				continue
			}
			items = append(items, scheduledTaskItem{
				Name: fmt.Sprintf("cron-%d", index+1), Path: "crontab", State: "scheduled", Enabled: true,
				Trigger: strings.Join(fields[:5], " "), Command: strings.Join(fields[5:], " "), Source: "cron", User: user,
			})
		}
	}
	return items, nil
}
