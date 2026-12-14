//go:build darwin

package main

import (
	"os/exec"
	"sort"
	"strconv"
	"strings"
)

func collectPlatformServices() ([]serviceListItem, error) {
	output, err := exec.Command("launchctl", "list").Output()
	if err != nil {
		return nil, err
	}
	items := make([]serviceListItem, 0)
	for index, line := range strings.Split(string(output), "\n") {
		if index == 0 || strings.TrimSpace(line) == "" {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		label := fields[len(fields)-1]
		status := "stopped"
		pid := uint32(0)
		if fields[0] != "-" {
			if parsed, parseErr := strconv.ParseUint(fields[0], 10, 32); parseErr == nil {
				pid = uint32(parsed)
				status = "running"
			}
		}
		items = append(items, serviceListItem{Name: label, DisplayName: label, Status: status, StartType: "launchd", ProcessID: pid})
	}
	sort.SliceStable(items, func(left, right int) bool {
		if (items[left].Status == "running") != (items[right].Status == "running") {
			return items[left].Status == "running"
		}
		return strings.ToLower(items[left].DisplayName) < strings.ToLower(items[right].DisplayName)
	})
	return items, nil
}
