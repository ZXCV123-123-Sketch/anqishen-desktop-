package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"
)

type appRule struct {
	PolicyID string
	Mode     string
	Patterns []string
}

type appProcessInfo struct {
	PID  int32  `json:"pid"`
	Name string `json:"name"`
	Exe  string `json:"exe"`
}

func parseAppPatterns(value any) []string {
	raw := ""
	switch typed := value.(type) {
	case string:
		raw = typed
	case []any:
		parts := make([]string, 0, len(typed))
		for _, item := range typed {
			parts = append(parts, fmt.Sprint(item))
		}
		raw = strings.Join(parts, "\n")
	}
	seen := map[string]bool{}
	patterns := make([]string, 0)
	for _, item := range strings.FieldsFunc(raw, func(char rune) bool { return char == '\n' || char == '\r' || char == ',' || char == ';' }) {
		pattern := strings.TrimSpace(item)
		if pattern == "" || seen[strings.ToLower(pattern)] {
			continue
		}
		seen[strings.ToLower(pattern)] = true
		patterns = append(patterns, pattern)
	}
	return patterns
}

func effectiveAppRule(payload map[string]any) appRule {
	policies, _ := payload["policies"].([]any)
	for _, rawPolicy := range policies {
		policy, _ := rawPolicy.(map[string]any)
		rules, _ := policy["rules"].(map[string]any)
		mode, _ := rules["appMode"].(string)
		mode = strings.ToLower(strings.TrimSpace(mode))
		if mode != "blocklist" && mode != "allowlist" {
			continue
		}
		policyID, _ := policy["id"].(string)
		return appRule{PolicyID: policyID, Mode: mode, Patterns: parseAppPatterns(rules["appList"])}
	}
	return appRule{Mode: "off"}
}

func currentAppRule(dataDir string) (appRule, error) {
	path := filepath.Join(dataDir, "policies", "effective-policies.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return appRule{Mode: "off"}, nil
		}
		return appRule{Mode: "off"}, err
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return appRule{Mode: "off"}, err
	}
	return effectiveAppRule(payload), nil
}

func appEnforcementEnabled() bool {
	value := strings.ToLower(strings.TrimSpace(os.Getenv("AGENT_APP_ENFORCEMENT")))
	return value != "0" && value != "false" && value != "disabled"
}

func normalizeAppPath(value string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(value), "/", `\`))
}

func appProcessMatches(proc appProcessInfo, patterns []string) string {
	name := strings.ToLower(strings.TrimSpace(proc.Name))
	exe := normalizeAppPath(proc.Exe)
	base := strings.ToLower(filepath.Base(strings.ReplaceAll(proc.Exe, `\`, "/")))
	if name == "" {
		name = base
	}
	for _, pattern := range patterns {
		normalized := normalizeAppPath(pattern)
		if strings.Contains(normalized, `\`) || strings.Contains(normalized, ":") {
			if exe != "" && (exe == normalized || strings.HasSuffix(exe, `\`+normalized)) {
				return pattern
			}
			continue
		}
		if strings.EqualFold(name, normalized) || strings.EqualFold(base, normalized) {
			return pattern
		}
	}
	return ""
}

func collectAppProcesses(ctx context.Context) ([]appProcessInfo, error) {
	if simulated := strings.TrimSpace(os.Getenv("AGENT_APP_TEST_PROCESSES_JSON")); simulated != "" {
		var items []appProcessInfo
		if err := json.Unmarshal([]byte(simulated), &items); err != nil {
			return nil, fmt.Errorf("解析模拟进程失败: %w", err)
		}
		return items, nil
	}
	processes, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return nil, err
	}
	items := make([]appProcessInfo, 0, len(processes))
	for _, item := range processes {
		name, _ := item.NameWithContext(ctx)
		exe, _ := item.ExeWithContext(ctx)
		if name != "" || exe != "" {
			items = append(items, appProcessInfo{PID: item.Pid, Name: name, Exe: exe})
		}
	}
	return items, nil
}

func enforceAppPolicy(ctx context.Context, client *apiClient, id *identity, dataDir string, cooldowns map[string]time.Time) error {
	rule, err := currentAppRule(dataDir)
	if err != nil || rule.Mode != "blocklist" || len(rule.Patterns) == 0 {
		return err
	}
	processes, err := collectAppProcesses(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	for key, last := range cooldowns {
		if now.Sub(last) > 5*time.Minute {
			delete(cooldowns, key)
		}
	}
	events := make([]policyEventPayload, 0)
	for _, proc := range processes {
		if proc.PID <= 4 || proc.PID == int32(os.Getpid()) {
			continue
		}
		pattern := appProcessMatches(proc, rule.Patterns)
		if pattern == "" {
			continue
		}
		key := fmt.Sprintf("%d|%s|%s", proc.PID, strings.ToLower(proc.Name), strings.ToLower(pattern))
		if last, exists := cooldowns[key]; exists && now.Sub(last) < 30*time.Second {
			continue
		}
		cooldowns[key] = now
		action := "blocked"
		eventType := "blocked"
		errorMessage := ""
		if appEnforcementEnabled() && proc.PID != 0 {
			target, findErr := process.NewProcess(proc.PID)
			if findErr == nil {
				if killErr := target.KillWithContext(ctx); killErr != nil {
					errorMessage = killErr.Error()
				}
			} else {
				errorMessage = findErr.Error()
			}
			if errorMessage != "" {
				eventType = "failed"
			}
		}
		events = append(events, policyEventPayload{
			PolicyID: rule.PolicyID, RuleType: "app", EventType: eventType, Action: action,
			Target: proc.Exe, Detail: map[string]any{"pid": proc.PID, "processName": proc.Name, "matched": pattern, "error": errorMessage, "simulated": !appEnforcementEnabled()},
		})
	}
	return sendPolicyEvents(ctx, client, id, events)
}
