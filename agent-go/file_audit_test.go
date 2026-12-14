package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestEffectiveFileAuditRule(t *testing.T) {
	payload := map[string]any{"policies": []any{
		map[string]any{"id": "p1", "rules": map[string]any{"fileAudit": false}},
		map[string]any{"id": "p2", "rules": map[string]any{"fileAudit": true}},
	}}
	rule := effectiveFileAuditRule(payload)
	if !rule.Enabled || rule.PolicyID != "p2" {
		t.Fatalf("unexpected rule: %#v", rule)
	}
}

func TestDiffFileSnapshots(t *testing.T) {
	previous := map[string]fileSnapshotEntry{"same": {Size: 1}, "changed": {Size: 1}, "deleted": {Size: 1}}
	current := map[string]fileSnapshotEntry{"same": {Size: 1}, "changed": {Size: 2}, "created": {Size: 3}}
	events := diffFileSnapshots(previous, current, "p1", []string{filepath.Join("home", "Desktop"), filepath.Join("home", "Downloads")}, aiActivityContext{Tool: "ChatGPT", Activity: "ChatGPT - Google Chrome"})
	if len(events) != 3 {
		t.Fatalf("expected 3 events, got %#v", events)
	}
	for _, event := range events {
		if event.Detail["aiTool"] != "ChatGPT" {
			t.Fatalf("expected AI context on file event, got %#v", event.Detail)
		}
	}
}

func TestFileTransferDirection(t *testing.T) {
	root := filepath.Join("home", "Downloads")
	if direction := fileTransferDirection(filepath.Join(root, "report.pdf"), []string{root}); direction != "download" {
		t.Fatalf("expected download, got %s", direction)
	}
	desktop := filepath.Join("home", "Desktop")
	if direction := fileTransferDirection(filepath.Join(desktop, "notes.txt"), []string{desktop}); direction != "local" {
		t.Fatalf("expected local, got %s", direction)
	}
}

func TestAddExistingFileAuditRoots(t *testing.T) {
	base := t.TempDir()
	desktop := filepath.Join(base, "Desktop")
	if err := os.MkdirAll(desktop, 0o755); err != nil {
		t.Fatal(err)
	}
	roots := make([]string, 0)
	seen := map[string]struct{}{}
	addExistingFileAuditRoots(&roots, seen, base)
	addExistingFileAuditRoots(&roots, seen, base)
	if len(roots) != 1 || roots[0] != desktop {
		t.Fatalf("unexpected file audit roots: %#v", roots)
	}
}

func TestFileAuditUsersRoot(t *testing.T) {
	t.Setenv("SystemDrive", "C:")
	got := filepath.Clean(fileAuditUsersRoot())
	want := filepath.Clean(`C:\Users`)
	if got != want {
		t.Fatalf("unexpected users root: got %q want %q", got, want)
	}
}
