//go:build darwin

package main

import (
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type darwinSoftwareReport struct {
	Applications []struct {
		Name         string `json:"_name"`
		Version      string `json:"version"`
		Info         string `json:"info"`
		Path         string `json:"path"`
		ObtainedFrom string `json:"obtained_from"`
		Architecture string `json:"arch_kind"`
		LastModified string `json:"lastModified"`
	} `json:"SPApplicationsDataType"`
}

func collectPlatformSoftwareList() ([]softwareListItem, error) {
	output, err := exec.Command("system_profiler", "SPApplicationsDataType", "-json").Output()
	if err != nil {
		return nil, fmt.Errorf("读取 macOS 软件列表失败: %w", err)
	}
	var report darwinSoftwareReport
	if err := json.Unmarshal(output, &report); err != nil {
		return nil, fmt.Errorf("解析 macOS 软件列表失败: %w", err)
	}
	items := make([]softwareListItem, 0, len(report.Applications))
	for _, application := range report.Applications {
		source := strings.TrimSpace(application.ObtainedFrom)
		if source == "" {
			source = "macOS 应用程序"
		}
		items = append(items, softwareListItem{
			Name: application.Name, Version: application.Version, Publisher: application.Info,
			Architecture: application.Architecture, Source: source, InstallLocation: application.Path,
			InstallDate: application.LastModified,
		})
	}
	return items, nil
}
