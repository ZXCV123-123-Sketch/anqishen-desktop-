package main

import (
	"context"
	"encoding/json"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type fileAuditRule struct {
	PolicyID string
	Enabled  bool
}

type fileSnapshotEntry struct {
	Size       int64
	ModifiedAt time.Time
}

type fileAuditState struct {
	Initialized bool
	Snapshot    map[string]fileSnapshotEntry
}

func effectiveFileAuditRule(payload map[string]any) fileAuditRule {
	policies, _ := payload["policies"].([]any)
	for _, rawPolicy := range policies {
		policy, _ := rawPolicy.(map[string]any)
		rules, _ := policy["rules"].(map[string]any)
		enabled, _ := rules["fileAudit"].(bool)
		if enabled {
			policyID, _ := policy["id"].(string)
			return fileAuditRule{PolicyID: policyID, Enabled: true}
		}
	}
	return fileAuditRule{}
}

func currentFileAuditRule(dataDir string) (fileAuditRule, error) {
	path := filepath.Join(dataDir, "policies", "effective-policies.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return fileAuditRule{}, nil
		}
		return fileAuditRule{}, err
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return fileAuditRule{}, err
	}
	return effectiveFileAuditRule(payload), nil
}

func fileAuditInterval() time.Duration {
	if raw := strings.TrimSpace(os.Getenv("AGENT_FILE_AUDIT_INTERVAL_MS")); raw != "" {
		if milliseconds, err := strconv.Atoi(raw); err == nil && milliseconds >= 200 {
			return time.Duration(milliseconds) * time.Millisecond
		}
	}
	return 15 * time.Second
}

func addExistingFileAuditRoots(roots *[]string, seen map[string]struct{}, base string) {
	for _, name := range []string{"Desktop", "Documents", "Downloads", "桌面", "文档", "下载"} {
		candidate := filepath.Join(base, name)
		info, err := os.Stat(candidate)
		if err != nil || !info.IsDir() {
			continue
		}
		key := strings.ToLower(filepath.Clean(candidate))
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		*roots = append(*roots, candidate)
	}
}

func fileAuditUsersRoot() string {
	systemDrive := strings.TrimSpace(os.Getenv("SystemDrive"))
	if systemDrive == "" {
		systemDrive = "C:"
	}
	return filepath.Join(systemDrive+string(os.PathSeparator), "Users")
}

func fileAuditDirectories() []string {
	if configured := strings.TrimSpace(os.Getenv("AGENT_FILE_AUDIT_DIRS")); configured != "" {
		return strings.Split(configured, string(os.PathListSeparator))
	}

	roots := make([]string, 0, 12)
	seen := map[string]struct{}{}

	// Windows 服务通常以 LocalSystem 运行，os.UserHomeDir 会指向系统账户目录。
	// 同时枚举本机用户目录，才能采集实际登录员工的桌面、文档和下载目录。
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		addExistingFileAuditRoots(&roots, seen, home)
	}
	usersRoot := fileAuditUsersRoot()
	entries, err := os.ReadDir(usersRoot)
	if err == nil {
		ignored := map[string]struct{}{"public": {}, "default": {}, "default user": {}, "all users": {}, "wsiaccount": {}}
		for _, entry := range entries {
			if !entry.IsDir() {
				continue
			}
			if _, skip := ignored[strings.ToLower(entry.Name())]; skip {
				continue
			}
			addExistingFileAuditRoots(&roots, seen, filepath.Join(usersRoot, entry.Name()))
		}
	}
	if len(roots) == 0 {
		home, _ := os.UserHomeDir()
		return []string{filepath.Join(home, "Desktop"), filepath.Join(home, "Documents"), filepath.Join(home, "Downloads")}
	}
	return roots
}

func collectFileSnapshot(directories []string) map[string]fileSnapshotEntry {
	snapshot := map[string]fileSnapshotEntry{}
	const maxFiles = 5000
	for _, root := range directories {
		root = strings.TrimSpace(root)
		if root == "" {
			continue
		}
		_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
			if err != nil || len(snapshot) >= maxFiles {
				if entry != nil && entry.IsDir() && path != root {
					return filepath.SkipDir
				}
				return nil
			}
			if entry.IsDir() {
				relative, relErr := filepath.Rel(root, path)
				if relErr == nil && relative != "." && strings.Count(relative, string(os.PathSeparator)) >= 4 {
					return filepath.SkipDir
				}
				return nil
			}
			info, infoErr := entry.Info()
			if infoErr != nil || !info.Mode().IsRegular() {
				return nil
			}
			snapshot[path] = fileSnapshotEntry{Size: info.Size(), ModifiedAt: info.ModTime()}
			return nil
		})
	}
	return snapshot
}

func fileTransferDirection(path string, directories []string) string {
	for _, root := range directories {
		relative, err := filepath.Rel(root, path)
		if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(os.PathSeparator)) {
			continue
		}
		name := strings.ToLower(filepath.Base(root))
		if name == "downloads" || name == "下载" {
			return "download"
		}
		return "local"
	}
	return "local"
}

func fileAuditEventDetail(changeType string, entry fileSnapshotEntry, path string, directories []string, aiContext aiActivityContext) map[string]any {
	detail := map[string]any{
		"changeType": changeType,
		"direction":  fileTransferDirection(path, directories),
		"size":       entry.Size,
		"modifiedAt": entry.ModifiedAt.UTC().Format(time.RFC3339),
	}
	if aiContext.Tool != "" {
		detail["aiTool"] = aiContext.Tool
		detail["aiActivity"] = aiContext.Activity
		detail["attribution"] = "active-window"
		detail["aiObservedAt"] = aiContext.ObservedAt.UTC().Format(time.RFC3339)
	}
	return detail
}

func diffFileSnapshots(previous, current map[string]fileSnapshotEntry, policyID string, directories []string, aiContext aiActivityContext) []policyEventPayload {
	events := make([]policyEventPayload, 0)
	for path, entry := range current {
		old, exists := previous[path]
		changeType := ""
		if !exists {
			changeType = "created"
		} else if old.Size != entry.Size || !old.ModifiedAt.Equal(entry.ModifiedAt) {
			changeType = "modified"
		}
		if changeType == "" {
			continue
		}
		events = append(events, policyEventPayload{PolicyID: policyID, RuleType: "file", EventType: "detected", Action: "audit", Target: path, Detail: fileAuditEventDetail(changeType, entry, path, directories, aiContext)})
	}
	for path, entry := range previous {
		if _, exists := current[path]; !exists {
			events = append(events, policyEventPayload{PolicyID: policyID, RuleType: "file", EventType: "detected", Action: "audit", Target: path, Detail: fileAuditEventDetail("deleted", entry, path, directories, aiContext)})
		}
	}
	return events
}

func enforceFileAudit(ctx context.Context, client *apiClient, id *identity, dataDir string, state *fileAuditState) error {
	rule, err := currentFileAuditRule(dataDir)
	if err != nil || !rule.Enabled {
		state.Initialized = false
		state.Snapshot = nil
		return err
	}
	directories := fileAuditDirectories()
	current := collectFileSnapshot(directories)
	if !state.Initialized {
		state.Initialized = true
		state.Snapshot = current
		log.Printf("file audit initialized: directories=%d files=%d paths=%v", len(directories), len(current), directories)
		return nil
	}
	events := diffFileSnapshots(state.Snapshot, current, rule.PolicyID, directories, currentAIContext(dataDir))
	state.Snapshot = current
	if len(events) > 0 {
		log.Printf("file audit detected %d changed files", len(events))
	}
	return sendPolicyEvents(ctx, client, id, events)
}
