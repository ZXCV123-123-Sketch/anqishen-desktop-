package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type accountListItem struct {
	Name          string   `json:"name"`
	DisplayName   string   `json:"displayName"`
	AccountType   string   `json:"accountType"`
	Enabled       bool     `json:"enabled"`
	Administrator bool     `json:"administrator"`
	Domain        string   `json:"domain"`
	Computer      string   `json:"computer"`
	Groups        []string `json:"groups"`
	LastLogin     string   `json:"lastLogin"`
	Source        string   `json:"source"`
	Description   string   `json:"description"`
}

type accountListSnapshot struct {
	CapturedAt string            `json:"capturedAt"`
	Platform   string            `json:"platform"`
	Accounts   []accountListItem `json:"accounts"`
	TotalCount int               `json:"totalCount"`
	Truncated  bool              `json:"truncated"`
}

func normalizeAccountListItems(items []accountListItem) ([]accountListItem, int, bool) {
	normalized := make([]accountListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.DisplayName = strings.TrimSpace(item.DisplayName)
		item.AccountType = strings.TrimSpace(item.AccountType)
		item.Domain = strings.TrimSpace(item.Domain)
		item.Computer = strings.TrimSpace(item.Computer)
		item.LastLogin = strings.TrimSpace(item.LastLogin)
		item.Source = strings.TrimSpace(item.Source)
		item.Description = strings.TrimSpace(item.Description)
		if item.Name == "" {
			continue
		}
		if item.DisplayName == "" {
			item.DisplayName = item.Name
		}
		groups := make([]string, 0, len(item.Groups))
		groupSeen := make(map[string]bool, len(item.Groups))
		for _, group := range item.Groups {
			group = strings.TrimSpace(group)
			key := strings.ToLower(group)
			if group == "" || groupSeen[key] {
				continue
			}
			groupSeen[key] = true
			groups = append(groups, group)
		}
		item.Groups = groups
		key := strings.ToLower(strings.Join([]string{item.Domain, item.Name}, `\`))
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		if normalized[left].Administrator != normalized[right].Administrator {
			return normalized[left].Administrator
		}
		if normalized[left].Enabled != normalized[right].Enabled {
			return normalized[left].Enabled
		}
		leftName := strings.ToLower(normalized[left].Name)
		rightName := strings.ToLower(normalized[right].Name)
		if leftName != rightName {
			return leftName < rightName
		}
		return strings.ToLower(normalized[left].Domain) < strings.ToLower(normalized[right].Domain)
	})
	total := len(normalized)
	truncated := total > 500
	if truncated {
		normalized = normalized[:500]
	}
	return normalized, total, truncated
}

func collectAccountListSnapshot() (accountListSnapshot, error) {
	accounts, err := collectPlatformAccountList()
	if err != nil {
		return accountListSnapshot{}, err
	}
	accounts, total, truncated := normalizeAccountListItems(accounts)
	return accountListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Accounts:   accounts,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
