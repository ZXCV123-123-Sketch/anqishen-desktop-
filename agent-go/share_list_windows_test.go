//go:build windows

package main

import "testing"

func TestCollectWindowsShareList(t *testing.T) {
	items, err := collectPlatformShareList()
	if err != nil {
		t.Fatalf("collectPlatformShareList failed: %v", err)
	}
	t.Logf("collected %d Windows shares", len(items))
}
