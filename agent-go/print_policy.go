package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type printRule struct {
	PolicyID string
	Mode     string
}

type printJobInfo struct {
	JobID      int    `json:"jobId"`
	Document   string `json:"document"`
	Owner      string `json:"owner"`
	Printer    string `json:"printer"`
	Status     string `json:"status"`
	TotalPages int    `json:"totalPages"`
}

func effectivePrintRule(payload map[string]any) printRule {
	policies, _ := payload["policies"].([]any)
	for _, rawPolicy := range policies {
		policy, _ := rawPolicy.(map[string]any)
		rules, _ := policy["rules"].(map[string]any)
		mode, _ := rules["printMode"].(string)
		mode = strings.ToLower(strings.TrimSpace(mode))
		if mode == "audit" || mode == "blocked" {
			policyID, _ := policy["id"].(string)
			return printRule{PolicyID: policyID, Mode: mode}
		}
	}
	return printRule{Mode: "allow"}
}

func currentPrintRule(dataDir string) (printRule, error) {
	path := filepath.Join(dataDir, "policies", "effective-policies.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return printRule{Mode: "allow"}, nil
		}
		return printRule{Mode: "allow"}, err
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return printRule{Mode: "allow"}, err
	}
	return effectivePrintRule(payload), nil
}

func printEnforcementEnabled() bool {
	value := strings.ToLower(strings.TrimSpace(os.Getenv("AGENT_PRINT_ENFORCEMENT")))
	return value != "0" && value != "false" && value != "disabled"
}

func collectPrintJobs(ctx context.Context) ([]printJobInfo, error) {
	if simulated := strings.TrimSpace(os.Getenv("AGENT_PRINT_TEST_JOBS_JSON")); simulated != "" {
		var jobs []printJobInfo
		if err := json.Unmarshal([]byte(simulated), &jobs); err != nil {
			return nil, fmt.Errorf("解析模拟打印任务失败: %w", err)
		}
		return jobs, nil
	}
	if runtime.GOOS != "windows" {
		return []printJobInfo{}, nil
	}
	script := `$ErrorActionPreference = 'SilentlyContinue'; $items = Get-CimInstance Win32_PrintJob | Select-Object @{n='jobId';e={[int]$_.JobId}},@{n='document';e={$_.Document}},@{n='owner';e={$_.Owner}},@{n='printer';e={$_.Name}},@{n='status';e={$_.Status}},@{n='totalPages';e={[int]$_.TotalPages}}; if ($items) { $items | ConvertTo-Json -Compress }`
	output, err := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", powershellUTF8Prefix+script).Output()
	if err != nil {
		return nil, err
	}
	trimmed := strings.TrimSpace(string(output))
	if trimmed == "" || trimmed == "null" {
		return []printJobInfo{}, nil
	}
	if strings.HasPrefix(trimmed, "{") {
		var single printJobInfo
		if err := json.Unmarshal([]byte(trimmed), &single); err != nil {
			return nil, err
		}
		return []printJobInfo{single}, nil
	}
	var jobs []printJobInfo
	if err := json.Unmarshal([]byte(trimmed), &jobs); err != nil {
		return nil, err
	}
	return jobs, nil
}

func cancelPrintJobs(ctx context.Context, jobs []printJobInfo) error {
	if len(jobs) == 0 || !printEnforcementEnabled() {
		return nil
	}
	if strings.TrimSpace(os.Getenv("AGENT_PRINT_TEST_JOBS_JSON")) != "" || runtime.GOOS != "windows" {
		return nil
	}
	ids := make([]string, 0, len(jobs))
	for _, job := range jobs {
		if job.JobID > 0 {
			ids = append(ids, strconv.Itoa(job.JobID))
		}
	}
	if len(ids) == 0 {
		return nil
	}
	script := "$ids = @(" + strings.Join(ids, ",") + "); Get-CimInstance Win32_PrintJob | Where-Object { $ids -contains [int]$_.JobId } | Remove-CimInstance -ErrorAction Stop"
	output, err := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", powershellUTF8Prefix+script).CombinedOutput()
	if err != nil {
		return fmt.Errorf("取消打印任务失败: %v %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}

func enforcePrintPolicy(ctx context.Context, client *apiClient, id *identity, dataDir string, cooldowns map[string]time.Time) error {
	rule, err := currentPrintRule(dataDir)
	if err != nil || rule.Mode == "allow" {
		return err
	}
	jobs, err := collectPrintJobs(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	for key, last := range cooldowns {
		if now.Sub(last) > 10*time.Minute {
			delete(cooldowns, key)
		}
	}
	newJobs := make([]printJobInfo, 0)
	for _, job := range jobs {
		key := fmt.Sprintf("%d|%s|%s", job.JobID, strings.ToLower(job.Document), strings.ToLower(job.Printer))
		if last, exists := cooldowns[key]; exists && now.Sub(last) < 10*time.Minute {
			continue
		}
		cooldowns[key] = now
		newJobs = append(newJobs, job)
	}
	if len(newJobs) == 0 {
		return nil
	}
	events := make([]policyEventPayload, 0, len(newJobs))
	if rule.Mode == "blocked" {
		cancelErr := cancelPrintJobs(ctx, newJobs)
		for _, job := range newJobs {
			eventType := "blocked"
			errorMessage := ""
			if cancelErr != nil {
				eventType = "failed"
				errorMessage = cancelErr.Error()
			}
			events = append(events, policyEventPayload{PolicyID: rule.PolicyID, RuleType: "print", EventType: eventType, Action: "blocked", Target: job.Document, Detail: map[string]any{"jobId": job.JobID, "owner": job.Owner, "printer": job.Printer, "status": job.Status, "totalPages": job.TotalPages, "error": errorMessage, "simulated": !printEnforcementEnabled()}})
		}
	} else {
		for _, job := range newJobs {
			events = append(events, policyEventPayload{PolicyID: rule.PolicyID, RuleType: "print", EventType: "detected", Action: "audit", Target: job.Document, Detail: map[string]any{"jobId": job.JobID, "owner": job.Owner, "printer": job.Printer, "status": job.Status, "totalPages": job.TotalPages}})
		}
	}
	return sendPolicyEvents(ctx, client, id, events)
}
