package main

import (
	"strings"
	"testing"
)

func TestParseWebsiteDomains(t *testing.T) {
	domains := parseWebsiteDomains("https://Example.com/path\nwww.example.org, bad domain")
	if len(domains) != 2 || domains[0] != "example.com" || domains[1] != "www.example.org" {
		t.Fatalf("unexpected domains: %#v", domains)
	}
}

func TestBuildHostsContentPreservesUserEntriesAndReplacesManagedBlock(t *testing.T) {
	existing := "127.0.0.1 localhost\r\n\r\n" + hostsBlockBegin + "\r\n0.0.0.0 old.example\r\n" + hostsBlockEnd + "\r\n"
	content := buildHostsContent(existing, websiteRule{PolicyID: "p1", Mode: "blocklist", Domains: []string{"example.com", "example.com"}})
	if !strings.Contains(content, "127.0.0.1 localhost") || !strings.Contains(content, "0.0.0.0 example.com") || !strings.Contains(content, "0.0.0.0 www.example.com") {
		t.Fatalf("unexpected hosts content: %s", content)
	}
	if strings.Contains(content, "old.example") {
		t.Fatal("old managed hosts block was not removed")
	}
	cleared := buildHostsContent(content, websiteRule{Mode: "off"})
	if strings.Contains(cleared, hostsBlockBegin) || !strings.Contains(cleared, "127.0.0.1 localhost") {
		t.Fatalf("managed block was not cleared correctly: %s", cleared)
	}
}
