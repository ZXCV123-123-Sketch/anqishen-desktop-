package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type startupListItem struct {
	Name     string `json:"name"`
	Command  string `json:"command"`
	Location string `json:"location"`
	Source   string `json:"source"`
	Scope    string `json:"scope"`
	User     string `json:"user"`
	Enabled  bool   `json:"enabled"`
}

type startupListSnapshot struct {
	CapturedAt string            `json:"capturedAt"`
	Platform   string            `json:"platform"`
	Items      []startupListItem `json:"items"`
	TotalCount int               `json:"totalCount"`
	Truncated  bool              `json:"truncated"`
}

func normalizeStartupListItems(items []startupListItem) ([]startupListItem, int, bool) {
	normalized := make([]startupListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.Command = strings.TrimSpace(item.Command)
		item.Location = strings.TrimSpace(item.Location)
		item.Source = strings.TrimSpace(item.Source)
		item.Scope = strings.TrimSpace(item.Scope)
		item.User = strings.TrimSpace(item.User)
		if item.Name == "" {
			continue
		}
		key := strings.Join([]string{item.Name, item.Command, item.Location, item.Scope, item.User}, "\x00")
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		if normalized[left].Enabled != normalized[right].Enabled {
			return normalized[left].Enabled
		}
		leftName := strings.ToLower(normalized[left].Name)
		rightName := strings.ToLower(normalized[right].Name)
		if leftName != rightName {
			return leftName < rightName
		}
		return strings.ToLower(normalized[left].Location) < strings.ToLower(normalized[right].Location)
	})
	total := len(normalized)
	truncated := total > 500
	if truncated {
		normalized = normalized[:500]
	}
	return normalized, total, truncated
}

func collectStartupListSnapshot() (startupListSnapshot, error) {
	items, err := collectPlatformStartupItems()
	if err != nil {
		return startupListSnapshot{}, err
	}
	items, total, truncated := normalizeStartupListItems(items)
	return startupListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Items:      items,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
