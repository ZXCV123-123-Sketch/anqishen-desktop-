package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type softwareListItem struct {
	Name            string `json:"name"`
	Version         string `json:"version"`
	Publisher       string `json:"publisher"`
	Architecture    string `json:"architecture"`
	Source          string `json:"source"`
	InstallLocation string `json:"installLocation"`
	InstallDate     string `json:"installDate"`
	UninstallString string `json:"uninstallString"`
	SystemComponent bool   `json:"systemComponent"`
}

type softwareListSnapshot struct {
	CapturedAt string             `json:"capturedAt"`
	Platform   string             `json:"platform"`
	Software   []softwareListItem `json:"software"`
	TotalCount int                `json:"totalCount"`
	Truncated  bool               `json:"truncated"`
}

func normalizeSoftwareListItems(items []softwareListItem) ([]softwareListItem, int, bool) {
	normalized := make([]softwareListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.Version = strings.TrimSpace(item.Version)
		item.Publisher = strings.TrimSpace(item.Publisher)
		item.Architecture = strings.TrimSpace(item.Architecture)
		item.Source = strings.TrimSpace(item.Source)
		item.InstallLocation = strings.TrimSpace(item.InstallLocation)
		item.InstallDate = strings.TrimSpace(item.InstallDate)
		item.UninstallString = strings.TrimSpace(item.UninstallString)
		if item.Name == "" {
			continue
		}
		key := strings.ToLower(strings.Join([]string{item.Name, item.Version, item.Source, item.Architecture}, "\x00"))
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		leftName := strings.ToLower(normalized[left].Name)
		rightName := strings.ToLower(normalized[right].Name)
		if leftName != rightName {
			return leftName < rightName
		}
		return strings.ToLower(normalized[left].Version) < strings.ToLower(normalized[right].Version)
	})
	total := len(normalized)
	truncated := total > 1000
	if truncated {
		normalized = normalized[:1000]
	}
	return normalized, total, truncated
}

func collectSoftwareListSnapshot() (softwareListSnapshot, error) {
	software, err := collectPlatformSoftwareList()
	if err != nil {
		return softwareListSnapshot{}, err
	}
	software, total, truncated := normalizeSoftwareListItems(software)
	return softwareListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Software:   software,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
