//go:build windows

package main

import "testing"

func TestCollectWindowsSoftwareList(t *testing.T) {
	items, err := collectPlatformSoftwareList()
	if err != nil {
		t.Fatalf("collectPlatformSoftwareList failed: %v", err)
	}
	if len(items) == 0 {
		t.Fatal("expected at least one installed Windows application")
	}
	t.Logf("collected %d installed Windows applications", len(items))
}
