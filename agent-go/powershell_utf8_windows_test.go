//go:build windows

package main

import (
	"os/exec"
	"strings"
	"testing"
)

func TestPowerShellUTF8ChineseRoundTrip(t *testing.T) {
	script := powershellUTF8Prefix + `[pscustomobject]@{ name = '腾讯会议'; publisher = '深圳市腾讯计算机系统有限公司' } | ConvertTo-Json -Compress`
	output, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script).Output()
	if err != nil {
		t.Fatalf("PowerShell output failed: %v", err)
	}
	text := string(output)
	if !strings.Contains(text, "腾讯会议") || !strings.Contains(text, "深圳市腾讯计算机系统有限公司") {
		t.Fatalf("PowerShell UTF-8 output was corrupted: %q", text)
	}
}
