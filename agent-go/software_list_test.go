package main

import "testing"

func TestNormalizeSoftwareListItems(t *testing.T) {
	items := []softwareListItem{
		{Name: "Zulu", Version: "2.0", Source: "registry"},
		{Name: "Alpha", Version: "1.0", Source: "dpkg"},
		{Name: "Alpha", Version: "1.0", Source: "dpkg"},
		{Name: "  ", Version: "0"},
	}
	normalized, total, truncated := normalizeSoftwareListItems(items)
	if truncated {
		t.Fatal("unexpected truncation")
	}
	if total != 2 || len(normalized) != 2 {
		t.Fatalf("unexpected software count: total=%d normalized=%d", total, len(normalized))
	}
	if normalized[0].Name != "Alpha" || normalized[1].Name != "Zulu" {
		t.Fatalf("unexpected order: %#v", normalized)
	}
}
