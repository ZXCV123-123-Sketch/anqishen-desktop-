package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type scheduledTaskItem struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	State   string `json:"state"`
	Trigger string `json:"trigger"`
	Command string `json:"command"`
	User    string `json:"user"`
	LastRun string `json:"lastRun"`
	NextRun string `json:"nextRun"`
	Source  string `json:"source"`
	Enabled bool   `json:"enabled"`
}

type scheduledTaskListSnapshot struct {
	CapturedAt string              `json:"capturedAt"`
	Platform   string              `json:"platform"`
	Tasks      []scheduledTaskItem `json:"tasks"`
	TotalCount int                 `json:"totalCount"`
	Truncated  bool                `json:"truncated"`
}

func normalizeScheduledTaskItems(items []scheduledTaskItem) ([]scheduledTaskItem, int, bool) {
	normalized := make([]scheduledTaskItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.Path = strings.TrimSpace(item.Path)
		item.State = strings.TrimSpace(item.State)
		item.Trigger = strings.TrimSpace(item.Trigger)
		item.Command = strings.TrimSpace(item.Command)
		item.User = strings.TrimSpace(item.User)
		item.LastRun = strings.TrimSpace(item.LastRun)
		item.NextRun = strings.TrimSpace(item.NextRun)
		item.Source = strings.TrimSpace(item.Source)
		if item.Name == "" {
			continue
		}
		key := strings.Join([]string{item.Name, item.Path, item.Command, item.User, item.Source}, "\x00")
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
		return strings.ToLower(normalized[left].Path) < strings.ToLower(normalized[right].Path)
	})
	total := len(normalized)
	truncated := total > 1000
	if truncated {
		normalized = normalized[:1000]
	}
	return normalized, total, truncated
}

func collectScheduledTaskListSnapshot() (scheduledTaskListSnapshot, error) {
	items, err := collectPlatformScheduledTasks()
	if err != nil {
		return scheduledTaskListSnapshot{}, err
	}
	items, total, truncated := normalizeScheduledTaskItems(items)
	return scheduledTaskListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Tasks:      items,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
