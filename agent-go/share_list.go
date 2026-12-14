package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type shareListItem struct {
	Name            string `json:"name"`
	Path            string `json:"path"`
	Description     string `json:"description"`
	ShareType       string `json:"shareType"`
	Permissions     string `json:"permissions"`
	Status          string `json:"status"`
	ConnectionCount int    `json:"connectionCount"`
	Scope           string `json:"scope"`
	Special         bool   `json:"special"`
	Enabled         bool   `json:"enabled"`
	Source          string `json:"source"`
}

type shareListSnapshot struct {
	CapturedAt string          `json:"capturedAt"`
	Platform   string          `json:"platform"`
	Shares     []shareListItem `json:"shares"`
	TotalCount int             `json:"totalCount"`
	Truncated  bool            `json:"truncated"`
}

func normalizeShareListItems(items []shareListItem) ([]shareListItem, int, bool) {
	normalized := make([]shareListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.Path = strings.TrimSpace(item.Path)
		item.Description = strings.TrimSpace(item.Description)
		item.ShareType = strings.TrimSpace(item.ShareType)
		item.Permissions = strings.TrimSpace(item.Permissions)
		item.Status = strings.TrimSpace(item.Status)
		item.Scope = strings.TrimSpace(item.Scope)
		item.Source = strings.TrimSpace(item.Source)
		if item.Name == "" && item.Path == "" {
			continue
		}
		if item.Name == "" {
			item.Name = item.Path
		}
		key := strings.ToLower(strings.Join([]string{item.Name, item.Path, item.Source}, "\x00"))
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		if normalized[left].Special != normalized[right].Special {
			return !normalized[left].Special
		}
		leftName := strings.ToLower(normalized[left].Name)
		rightName := strings.ToLower(normalized[right].Name)
		if leftName != rightName {
			return leftName < rightName
		}
		return strings.ToLower(normalized[left].Path) < strings.ToLower(normalized[right].Path)
	})
	total := len(normalized)
	truncated := total > 500
	if truncated {
		normalized = normalized[:500]
	}
	return normalized, total, truncated
}

func collectShareListSnapshot() (shareListSnapshot, error) {
	shares, err := collectPlatformShareList()
	if err != nil {
		return shareListSnapshot{}, err
	}
	shares, total, truncated := normalizeShareListItems(shares)
	return shareListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Shares:     shares,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
