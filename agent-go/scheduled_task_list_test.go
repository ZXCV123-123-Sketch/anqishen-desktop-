package main

import "testing"

func TestNormalizeScheduledTaskItems(t *testing.T) {
	items := []scheduledTaskItem{
		{Name: "Disabled", Enabled: false, Path: "B"},
		{Name: "Enabled", Enabled: true, Path: "A"},
		{Name: "Enabled", Enabled: true, Path: "A"},
	}
	normalized, total, truncated := normalizeScheduledTaskItems(items)
	if truncated {
		t.Fatal("unexpected truncation")
	}
	if total != 2 || len(normalized) != 2 {
		t.Fatalf("unexpected item count: total=%d normalized=%d", total, len(normalized))
	}
	if normalized[0].Name != "Enabled" || normalized[1].Name != "Disabled" {
		t.Fatalf("unexpected order: %#v", normalized)
	}
}
