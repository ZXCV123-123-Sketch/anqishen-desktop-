package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type usbDriveInfo struct {
	Letter string `json:"letter"`
	Label  string `json:"label"`
	Serial string `json:"serial"`
}

type policyEventPayload struct {
	PolicyID  string         `json:"policyId,omitempty"`
	RuleType  string         `json:"ruleType"`
	EventType string         `json:"eventType"`
	Action    string         `json:"action,omitempty"`
	Target    string         `json:"target,omitempty"`
	Detail    map[string]any `json:"detail,omitempty"`
}

func effectiveUSBMode(payload map[string]any) string {
	policies, _ := payload["policies"].([]any)
	for _, rawPolicy := range policies {
		policy, _ := rawPolicy.(map[string]any)
		rules, _ := policy["rules"].(map[string]any)
		mode, _ := rules["usbMode"].(string)
		mode = strings.ToLower(strings.TrimSpace(mode))
		if mode == "readonly" || mode == "blocked" {
			return mode
		}
	}
	return "off"
}

func currentUSBMode(dataDir string) (string, error) {
	path := filepath.Join(dataDir, "policies", "effective-policies.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return "off", nil
		}
		return "off", err
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return "off", err
	}
	return effectiveUSBMode(payload), nil
}

func usbEnforcementEnabled() bool {
	value := strings.ToLower(strings.TrimSpace(os.Getenv("AGENT_USB_ENFORCEMENT")))
	return value != "0" && value != "false" && value != "disabled"
}

func applyUSBPolicy(mode string) error {
	if !usbEnforcementEnabled() {
		return nil
	}
	switch mode {
	case "off", "readonly", "blocked":
		return applyPlatformUSBStoragePolicy(mode)
	default:
		return fmt.Errorf("不支持的 U 盘策略模式: %s", mode)
	}
}

func collectUSBDrives() ([]usbDriveInfo, error) {
	if simulated := strings.TrimSpace(os.Getenv("AGENT_USB_TEST_DRIVES_JSON")); simulated != "" {
		var drives []usbDriveInfo
		if err := json.Unmarshal([]byte(simulated), &drives); err != nil {
			return nil, fmt.Errorf("解析模拟 U 盘失败: %w", err)
		}
		return drives, nil
	}
	return collectPlatformUSBDrives()
}

func sendPolicyEvents(ctx context.Context, client *apiClient, id *identity, events []policyEventPayload) error {
	const batchSize = 50
	for start := 0; start < len(events); start += batchSize {
		end := start + batchSize
		if end > len(events) {
			end = len(events)
		}
		if err := client.post(ctx, "/api/agent/policy-events", map[string]any{"deviceId": id.DeviceID, "events": events[start:end]}, id.AgentToken, nil); err != nil {
			return err
		}
	}
	return nil
}
