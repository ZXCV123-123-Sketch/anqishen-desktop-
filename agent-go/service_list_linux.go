//go:build !windows && !darwin

package main

import (
	"os/exec"
	"sort"
	"strings"
)

func collectPlatformServices() ([]serviceListItem, error) {
	output, err := exec.Command("systemctl", "list-units", "--type=service", "--all", "--no-pager", "--no-legend", "--plain").Output()
	if err != nil {
		return nil, err
	}
	items := make([]serviceListItem, 0)
	for _, line := range strings.Split(string(output), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		description := ""
		if len(fields) > 4 {
			description = strings.Join(fields[4:], " ")
		}
		status := fields[2]
		if fields[3] != "" {
			status += "/" + fields[3]
		}
		items = append(items, serviceListItem{Name: fields[0], DisplayName: fields[0], Status: status, StartType: fields[1], Description: description})
	}
	sort.SliceStable(items, func(left, right int) bool {
		return strings.ToLower(items[left].DisplayName) < strings.ToLower(items[right].DisplayName)
	})
	return items, nil
}
