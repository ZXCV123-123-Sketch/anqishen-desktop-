//go:build darwin

package main

import (
	"bufio"
	"bytes"
	"os"
	"os/exec"
	"strconv"
	"strings"
)

func collectDarwinAdminMembers() map[string]bool {
	members := make(map[string]bool)
	output, err := exec.Command("dscl", ".", "-read", "/Groups/admin", "GroupMembership").Output()
	if err != nil {
		return members
	}
	for _, line := range strings.Split(string(output), "\n") {
		if !strings.HasPrefix(strings.TrimSpace(line), "GroupMembership:") {
			continue
		}
		_, value, _ := strings.Cut(line, ":")
		for _, name := range strings.Fields(value) {
			members[strings.ToLower(name)] = true
		}
	}
	return members
}

func darwinAccountDetail(name string) (displayName, shell string) {
	output, err := exec.Command("dscl", ".", "-read", "/Users/"+name).Output()
	if err != nil {
		return name, ""
	}
	scanner := bufio.NewScanner(bytes.NewReader(output))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if strings.HasPrefix(line, "RealName:") {
			_, value, _ := strings.Cut(line, ":")
			if strings.TrimSpace(value) != "" {
				displayName = strings.TrimSpace(value)
			}
		}
		if strings.HasPrefix(line, "UserShell:") {
			_, value, _ := strings.Cut(line, ":")
			shell = strings.TrimSpace(value)
		}
	}
	if displayName == "" {
		displayName = name
	}
	return displayName, shell
}

func darwinLastLogin(name string) string {
	output, err := exec.Command("last", "-1", name).Output()
	if err != nil {
		return ""
	}
	line := strings.TrimSpace(strings.SplitN(string(output), "\n", 2)[0])
	if strings.Contains(line, "wtmp begins") || strings.Contains(line, "No such user") {
		return ""
	}
	return line
}

func collectPlatformAccountList() ([]accountListItem, error) {
	output, err := exec.Command("dscl", ".", "-list", "/Users", "UniqueID").Output()
	if err != nil {
		return nil, err
	}
	hostname, _ := os.Hostname()
	admins := collectDarwinAdminMembers()
	accounts := make([]accountListItem, 0, 32)
	scanner := bufio.NewScanner(bytes.NewReader(output))
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 2 {
			continue
		}
		name := fields[0]
		uid, parseErr := strconv.Atoi(fields[1])
		if parseErr != nil || (uid < 500 && name != "root") {
			continue
		}
		displayName, shell := darwinAccountDetail(name)
		groups := make([]string, 0)
		if groupOutput, groupErr := exec.Command("id", "-Gn", name).Output(); groupErr == nil {
			groups = strings.Fields(string(groupOutput))
		}
		accounts = append(accounts, accountListItem{
			Name: name, DisplayName: displayName, AccountType: "local", Enabled: shell != "/usr/bin/false" && shell != "/usr/sbin/nologin",
			Administrator: admins[strings.ToLower(name)] || containsStringFold(groups, "admin"),
			Domain:        hostname, Computer: hostname, Groups: groups, LastLogin: darwinLastLogin(name),
			Source: "macOS 本地账户",
		})
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	return accounts, nil
}

func containsStringFold(items []string, target string) bool {
	for _, item := range items {
		if strings.EqualFold(strings.TrimSpace(item), target) {
			return true
		}
	}
	return false
}
