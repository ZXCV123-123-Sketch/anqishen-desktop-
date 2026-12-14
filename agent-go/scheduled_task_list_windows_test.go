//go:build windows

package main

import "testing"

func TestCollectWindowsScheduledTasks(t *testing.T) {
	items, err := collectPlatformScheduledTasks()
	if err != nil {
		t.Fatalf("collectPlatformScheduledTasks failed: %v", err)
	}
	t.Logf("collected %d scheduled tasks", len(items))
}
