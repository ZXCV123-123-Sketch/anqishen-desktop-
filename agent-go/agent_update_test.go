package main

import (
	"strings"
	"testing"
)

func TestBuildAgentUpdateScriptUsesRealNewlines(t *testing.T) {
	script := buildAgentUpdateScript(`C:\Updates\anqishen-agent.exe`, `C:\Program Files\AnQiShenAgent\anqishen-agent.exe`, `C:\Updates\apply-update.ps1`)
	if strings.Contains(script, "`r`n") {
		t.Fatal("update script contains literal PowerShell newline markers")
	}
	if !strings.Contains(script, "\r\n") || !strings.Contains(script, "Copy-Item -LiteralPath") {
		t.Fatalf("unexpected update script: %q", script)
	}
}
