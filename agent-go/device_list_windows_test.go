//go:build windows

package main

import "testing"

func TestCollectWindowsDeviceList(t *testing.T) {
	items, err := collectPlatformDeviceList()
	if err != nil {
		t.Fatalf("collectPlatformDeviceList failed: %v", err)
	}
	if len(items) == 0 {
		t.Fatal("expected at least one present Windows device")
	}
	t.Logf("collected %d present Windows devices", len(items))
}
