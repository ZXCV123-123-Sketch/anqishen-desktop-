package main

import "testing"

func TestNormalizeAccountListItems(t *testing.T) {
	items := []accountListItem{
		{Name: "standard", DisplayName: "标准用户", Enabled: true, Domain: "PC-01"},
		{Name: "admin", DisplayName: "管理员", Enabled: true, Administrator: true, Domain: "PC-01", Groups: []string{"Users", "Administrators", "users"}},
		{Name: "admin", DisplayName: "重复账户", Enabled: true, Administrator: true, Domain: "PC-01"},
		{Name: "disabled", Enabled: false, Domain: "PC-01"},
	}
	normalized, total, truncated := normalizeAccountListItems(items)
	if truncated {
		t.Fatal("unexpected truncation")
	}
	if total != 3 || len(normalized) != 3 {
		t.Fatalf("unexpected account count: total=%d normalized=%d", total, len(normalized))
	}
	if normalized[0].Name != "admin" || normalized[1].Name != "standard" || normalized[2].Name != "disabled" {
		t.Fatalf("unexpected order: %#v", normalized)
	}
	if len(normalized[0].Groups) != 2 || normalized[0].Groups[0] != "Users" || normalized[0].Groups[1] != "Administrators" {
		t.Fatalf("unexpected groups: %#v", normalized[0].Groups)
	}
}
