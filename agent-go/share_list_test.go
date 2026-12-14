package main

import "testing"

func TestNormalizeShareListItems(t *testing.T) {
	items := []shareListItem{
		{Name: "ADMIN$", Path: "C:\\Windows", Special: true, Source: "SMB"},
		{Name: "Public", Path: "D:\\Public", Source: "SMB"},
		{Name: "Public", Path: "D:\\Public", Source: "SMB"},
		{Name: "", Path: "", Source: "SMB"},
	}
	normalized, total, truncated := normalizeShareListItems(items)
	if truncated {
		t.Fatal("unexpected truncation")
	}
	if total != 2 || len(normalized) != 2 {
		t.Fatalf("unexpected share count: total=%d normalized=%d", total, len(normalized))
	}
	if normalized[0].Name != "Public" || normalized[1].Name != "ADMIN$" {
		t.Fatalf("unexpected order: %#v", normalized)
	}
}
