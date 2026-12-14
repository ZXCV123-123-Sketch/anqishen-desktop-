//go:build linux

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func collectDpkgSoftware() ([]softwareListItem, error) {
	output, err := exec.Command("dpkg-query", "-W", "-f=${Package}\t${Version}\t${Architecture}\t${Maintainer}\t${Status}\n").Output()
	if err != nil {
		return nil, err
	}
	items := make([]softwareListItem, 0)
	for _, line := range strings.Split(string(output), "\n") {
		fields := strings.Split(line, "\t")
		if len(fields) < 5 || !strings.Contains(fields[4], "installed") {
			continue
		}
		items = append(items, softwareListItem{
			Name: fields[0], Version: fields[1], Architecture: fields[2], Publisher: fields[3],
			Source: "dpkg", SystemComponent: strings.HasPrefix(fields[0], "lib"),
		})
	}
	return items, nil
}

func collectRPMSoftware() ([]softwareListItem, error) {
	output, err := exec.Command("rpm", "-qa", "--qf", "%{NAME}\t%{VERSION}-%{RELEASE}\t%{ARCH}\t%{VENDOR}\n").Output()
	if err != nil {
		return nil, err
	}
	items := make([]softwareListItem, 0)
	for _, line := range strings.Split(string(output), "\n") {
		fields := strings.Split(line, "\t")
		if len(fields) < 4 || strings.TrimSpace(fields[0]) == "" {
			continue
		}
		items = append(items, softwareListItem{
			Name: fields[0], Version: fields[1], Architecture: fields[2], Publisher: fields[3],
			Source: "rpm", SystemComponent: strings.HasPrefix(fields[0], "lib"),
		})
	}
	return items, nil
}

func collectPlatformSoftwareList() ([]softwareListItem, error) {
	if items, err := collectDpkgSoftware(); err == nil {
		return items, nil
	}
	items, err := collectRPMSoftware()
	if err != nil {
		return nil, fmt.Errorf("当前 Linux 系统未找到可用的软件包管理器: %w", err)
	}
	return items, nil
}
