package main

import (
	"context"
	"io/fs"
	"log"
	"path/filepath"
	"strings"
	"time"
)

type usbFileAuditState struct {
	Snapshots map[string]map[string]fileSnapshotEntry
}

func usbSnapshotKey(drive usbDriveInfo) string {
	serial := strings.TrimSpace(drive.Serial)
	if serial == "" {
		serial = strings.TrimSpace(drive.Letter)
	}
	return serial + "|" + strings.TrimSpace(drive.Label)
}

func collectUSBFileSnapshot(drives []usbDriveInfo) map[string]map[string]fileSnapshotEntry {
	snapshots := make(map[string]map[string]fileSnapshotEntry, len(drives))
	for _, drive := range drives {
		root := strings.TrimSpace(drive.Letter)
		if root == "" {
			continue
		}
		if !strings.HasSuffix(root, string(filepath.Separator)) {
			root += string(filepath.Separator)
		}
		files := map[string]fileSnapshotEntry{}
		_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
			if err != nil || len(files) >= 5000 {
				if entry != nil && entry.IsDir() && path != root {
					return filepath.SkipDir
				}
				return nil
			}
			if entry.IsDir() {
				relative, relErr := filepath.Rel(root, path)
				if relErr == nil && relative != "." && strings.Count(relative, string(filepath.Separator)) >= 8 {
					return filepath.SkipDir
				}
				return nil
			}
			info, infoErr := entry.Info()
			if infoErr != nil || !info.Mode().IsRegular() {
				return nil
			}
			files[path] = fileSnapshotEntry{Size: info.Size(), ModifiedAt: info.ModTime()}
			return nil
		})
		snapshots[usbSnapshotKey(drive)] = files
	}
	return snapshots
}

func enforceUSBFileAudit(ctx context.Context, client *apiClient, id *identity, dataDir string, state *usbFileAuditState) error {
	rule, err := currentFileAuditRule(dataDir)
	if err != nil {
		state.Snapshots = nil
		return err
	}
	if !rule.Enabled {
		state.Snapshots = nil
		return nil
	}
	drives, err := collectUSBDrives()
	if err != nil {
		return err
	}
	current := collectUSBFileSnapshot(drives)
	if state.Snapshots == nil {
		state.Snapshots = map[string]map[string]fileSnapshotEntry{}
	}
	events := make([]policyEventPayload, 0)
	driveByKey := map[string]usbDriveInfo{}
	for _, drive := range drives {
		driveByKey[usbSnapshotKey(drive)] = drive
	}
	for key, currentFiles := range current {
		drive := driveByKey[key]
		previous, exists := state.Snapshots[key]
		if !exists {
			state.Snapshots[key] = currentFiles
			log.Printf("USB file audit initialized: drive=%s label=%s files=%d", drive.Letter, drive.Label, len(currentFiles))
			continue
		}
		for path, entry := range currentFiles {
			old, existed := previous[path]
			changeType := ""
			if !existed {
				changeType = "created"
			} else if old.Size != entry.Size || !old.ModifiedAt.Equal(entry.ModifiedAt) {
				changeType = "modified"
			}
			if changeType == "" {
				continue
			}
			events = append(events, usbFileEvent(rule.PolicyID, drive, path, changeType, entry))
		}
		for path, entry := range previous {
			if _, exists := currentFiles[path]; !exists {
				events = append(events, usbFileEvent(rule.PolicyID, drive, path, "deleted", entry))
			}
		}
		state.Snapshots[key] = currentFiles
	}
	for key := range state.Snapshots {
		if _, exists := current[key]; !exists {
			delete(state.Snapshots, key)
		}
	}
	if len(events) > 0 {
		log.Printf("USB file audit detected %d changed files", len(events))
	}
	return sendPolicyEvents(ctx, client, id, events)
}

func usbFileEvent(policyID string, drive usbDriveInfo, path, changeType string, entry fileSnapshotEntry) policyEventPayload {
	return policyEventPayload{
		PolicyID: policyID, RuleType: "file", EventType: "detected", Action: "audit", Target: path,
		Detail: map[string]any{
			"changeType":  changeType,
			"direction":   "usb",
			"size":        entry.Size,
			"modifiedAt":  entry.ModifiedAt.UTC().Format(time.RFC3339),
			"driveLetter": drive.Letter,
			"volumeLabel": drive.Label,
			"serial":      drive.Serial,
		},
	}
}
