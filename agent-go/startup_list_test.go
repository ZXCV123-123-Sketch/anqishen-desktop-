package main

import "testing"

func TestNormalizeStartupListItems(t *testing.T) {
	items := []startupListItem{
		{Name: "Disabled", Enabled: false, Location: "B"},
		{Name: "Enabled", Enabled: true, Location: "A"},
		{Name: "Enabled", Enabled: true, Location: "A"},
	}
	normalized, total, truncated := normalizeStartupListItems(items)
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
