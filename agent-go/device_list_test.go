package main

import "testing"

func TestNormalizeDeviceListItems(t *testing.T) {
	items := []deviceListItem{
		{Name: "USB Camera", Category: "Camera", Status: "Error", DeviceID: "USB-1", Present: true},
		{Name: "Keyboard", Category: "Keyboard", Status: "OK", DeviceID: "USB-2", Present: true},
		{Name: "Keyboard", Category: "Keyboard", Status: "OK", DeviceID: "USB-2", Present: true},
		{Name: "", Category: "Unknown", Present: false},
	}
	normalized, total, truncated := normalizeDeviceListItems(items)
	if truncated {
		t.Fatal("unexpected truncation")
	}
	if total != 2 || len(normalized) != 2 {
		t.Fatalf("unexpected device count: total=%d normalized=%d", total, len(normalized))
	}
	if normalized[0].Name != "Keyboard" || normalized[1].Name != "USB Camera" {
		t.Fatalf("unexpected order: %#v", normalized)
	}
}
