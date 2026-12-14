package main

import "testing"

func TestEffectiveAppRuleUsesFirstBlocklist(t *testing.T) {
	payload := map[string]any{"policies": []any{
		map[string]any{"id": "p1", "rules": map[string]any{"appMode": "off"}},
		map[string]any{"id": "p2", "rules": map[string]any{"appMode": "blocklist", "appList": "Steam.exe\r\nC:\\Games\\Demo.exe"}},
	}}
	rule := effectiveAppRule(payload)
	if rule.PolicyID != "p2" || rule.Mode != "blocklist" || len(rule.Patterns) != 2 {
		t.Fatalf("unexpected rule: %#v", rule)
	}
}

func TestAppProcessMatchesNameAndPath(t *testing.T) {
	process := appProcessInfo{PID: 10, Name: "Steam.exe", Exe: `C:\Games\Steam\Steam.exe`}
	if match := appProcessMatches(process, []string{"steam.exe"}); match == "" {
		t.Fatal("process name should match case-insensitively")
	}
	if match := appProcessMatches(process, []string{`C:\Games\Steam\Steam.exe`}); match == "" {
		t.Fatal("full path should match")
	}
}
