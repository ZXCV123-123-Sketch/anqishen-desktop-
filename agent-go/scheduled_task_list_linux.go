//go:build linux

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func collectPlatformScheduledTasks() ([]scheduledTaskItem, error) {
	items := make([]scheduledTaskItem, 0, 32)
	user := currentLinuxUser()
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
