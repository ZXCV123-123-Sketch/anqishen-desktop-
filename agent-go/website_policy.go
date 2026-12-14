package main

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	hostsBlockBegin = "# BEGIN ANQISHEN WEBSITE POLICY"
	hostsBlockEnd   = "# END ANQISHEN WEBSITE POLICY"
)

type websiteRule struct {
	PolicyID string
	Mode     string
	Domains  []string
}

func normalizeWebsiteDomain(value string) string {
	value = strings.TrimSpace(strings.ToLower(value))
	if value == "" {
		return ""
	}
	if !strings.Contains(value, "://") {
		value = "http://" + value
	}
	parsed, err := url.Parse(value)
	if err != nil {
		return ""
	}
	domain := strings.TrimSuffix(strings.TrimSpace(parsed.Hostname()), ".")
	if domain == "" || !strings.Contains(domain, ".") || strings.ContainsAny(domain, ` /\\*`) {
		return ""
	}
	return domain
}

func parseWebsiteDomains(value any) []string {
	raw := ""
	switch typed := value.(type) {
	case string:
		raw = typed
	case []any:
		parts := make([]string, 0, len(typed))
		for _, item := range typed {
			parts = append(parts, fmt.Sprint(item))
		}
		raw = strings.Join(parts, "\n")
	}
	seen := map[string]bool{}
	domains := make([]string, 0)
	for _, item := range strings.FieldsFunc(raw, func(char rune) bool { return char == '\n' || char == '\r' || char == ',' || char == ';' }) {
		domain := normalizeWebsiteDomain(item)
		if domain == "" || seen[domain] {
			continue
		}
		seen[domain] = true
		domains = append(domains, domain)
	}
	return domains
}

func effectiveWebsiteRule(payload map[string]any) websiteRule {
	policies, _ := payload["policies"].([]any)
	for _, rawPolicy := range policies {
		policy, _ := rawPolicy.(map[string]any)
		rules, _ := policy["rules"].(map[string]any)
		mode, _ := rules["websiteMode"].(string)
		mode = strings.ToLower(strings.TrimSpace(mode))
		if mode != "blocklist" && mode != "allowlist" {
			continue
		}
		policyID, _ := policy["id"].(string)
		return websiteRule{PolicyID: policyID, Mode: mode, Domains: parseWebsiteDomains(rules["websiteList"])}
	}
	return websiteRule{Mode: "off"}
}

func currentWebsiteRule(dataDir string) (websiteRule, error) {
	path := filepath.Join(dataDir, "policies", "effective-policies.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return websiteRule{Mode: "off"}, nil
		}
		return websiteRule{Mode: "off"}, err
	}
	var payload map[string]any
	if err := json.Unmarshal(data, &payload); err != nil {
		return websiteRule{Mode: "off"}, err
	}
	return effectiveWebsiteRule(payload), nil
}

func websiteEnforcementEnabled() bool {
	value := strings.ToLower(strings.TrimSpace(os.Getenv("AGENT_WEBSITE_ENFORCEMENT")))
	return value != "0" && value != "false" && value != "disabled"
}

func websiteHostsPath() string {
	if configured := strings.TrimSpace(os.Getenv("AGENT_HOSTS_FILE")); configured != "" {
		return configured
	}
	if runtime.GOOS == "windows" {
		root := strings.TrimSpace(os.Getenv("SystemRoot"))
		if root == "" {
			root = `C:\Windows`
		}
		return filepath.Join(root, "System32", "drivers", "etc", "hosts")
	}
	return "/etc/hosts"
}

func stripManagedHostsBlock(content string) string {
	begin := strings.Index(content, hostsBlockBegin)
	if begin < 0 {
		return strings.TrimRight(content, "\r\n")
	}
	endRelative := strings.Index(content[begin:], hostsBlockEnd)
	if endRelative < 0 {
		return strings.TrimRight(content[:begin], "\r\n")
	}
	end := begin + endRelative + len(hostsBlockEnd)
	return strings.TrimRight(content[:begin]+content[end:], "\r\n")
}

func buildHostsContent(existing string, rule websiteRule) string {
	base := stripManagedHostsBlock(existing)
	if rule.Mode != "blocklist" || len(rule.Domains) == 0 {
		if base == "" {
			return ""
		}
		return base + "\r\n"
	}
	lines := []string{hostsBlockBegin, "# policy: " + rule.PolicyID}
	seen := map[string]bool{}
	appendDomain := func(domain string) {
		if domain == "" || seen[domain] {
			return
		}
		seen[domain] = true
		lines = append(lines, "0.0.0.0 "+domain, "::1 "+domain)
	}
	for _, domain := range rule.Domains {
		appendDomain(domain)
		if !strings.HasPrefix(domain, "www.") && !strings.Contains(strings.TrimPrefix(domain, "www."), ".") {
			continue
		}
		if !strings.HasPrefix(domain, "www.") {
			appendDomain("www." + domain)
		}
	}
	lines = append(lines, hostsBlockEnd)
	if base != "" {
		return base + "\r\n\r\n" + strings.Join(lines, "\r\n") + "\r\n"
	}
	return strings.Join(lines, "\r\n") + "\r\n"
}

func flushDNSResolver() {
	if runtime.GOOS != "windows" || strings.TrimSpace(os.Getenv("AGENT_SKIP_DNS_FLUSH")) == "1" {
		return
	}
	_ = exec.Command("ipconfig", "/flushdns").Run()
}

func applyWebsitePolicy(rule websiteRule) error {
	if !websiteEnforcementEnabled() {
		return nil
	}
	if rule.Mode != "off" && rule.Mode != "blocklist" {
		return fmt.Errorf("不支持的网站策略模式: %s", rule.Mode)
	}
	hostsPath := websiteHostsPath()
	existing, err := os.ReadFile(hostsPath)
	if err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("读取 hosts 文件失败: %w", err)
	}
	if rule.Mode != "blocklist" && !strings.Contains(string(existing), hostsBlockBegin) {
		return nil
	}
	content := buildHostsContent(string(existing), rule)
	if err := os.MkdirAll(filepath.Dir(hostsPath), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(hostsPath, []byte(content), 0o644); err != nil {
		return fmt.Errorf("写入 hosts 文件失败: %w", err)
	}
	flushDNSResolver()
	return nil
}

func applyCurrentWebsitePolicy(dataDir string) error {
	rule, err := currentWebsiteRule(dataDir)
	if err != nil {
		return err
	}
	return applyWebsitePolicy(rule)
}
