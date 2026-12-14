//go:build windows

package main

import "testing"

func TestCollectWindowsAccountList(t *testing.T) {
	accounts, err := collectPlatformAccountList()
	if err != nil {
		t.Fatalf("collectPlatformAccountList failed: %v", err)
	}
	if len(accounts) == 0 {
		t.Fatal("expected at least one local Windows account")
	}
	t.Logf("collected %d local Windows accounts", len(accounts))
}
