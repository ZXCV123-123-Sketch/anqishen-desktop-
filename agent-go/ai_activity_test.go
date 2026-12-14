package main

import "testing"

func TestAIToolFromActivity(t *testing.T) {
	if tool := aiToolFromActivity("Google Chrome", "chrome.exe", "ChatGPT - Google Chrome"); tool != "ChatGPT" {
		t.Fatalf("expected ChatGPT, got %s", tool)
	}
	if tool := aiToolFromActivity("Google Chrome", "chrome.exe", "系统设置 - Google Chrome"); tool != "" {
		t.Fatalf("expected no AI tool, got %s", tool)
	}
}
