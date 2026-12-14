//go:build windows

package main

import "testing"

func TestCollectWindowListSnapshot(t *testing.T) {
	snapshot, err := collectWindowListSnapshot()
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.CapturedAt == "" {
		t.Fatal("missing capture time")
	}
	if len(snapshot.Windows) == 0 {
		t.Skip("no visible titled windows in test session")
	}
	seen := map[string]bool{}
	for _, window := range snapshot.Windows {
		if window.Handle == "" || window.Title == "" || window.ProcessID == 0 {
			t.Fatalf("invalid window: %#v", window)
		}
		if seen[window.Handle] {
			t.Fatalf("duplicate window handle: %s", window.Handle)
		}
		seen[window.Handle] = true
	}
}
