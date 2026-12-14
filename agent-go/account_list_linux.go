//go:build linux

package main

import (
	"os"
	"os/exec"
	"strconv"
	"strings"
)

func parseLinuxGroups() (map[string][]string, map[string]string) {
	memberships := make(map[string][]string)
	groupNamesByGID := make(map[string]string)
	data, err := os.ReadFile("/etc/group")
	if err != nil {
		return memberships, groupNamesByGID
	}
	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Split(line, ":")
		if len(fields) < 4 {
			continue
		}
		group := fields[0]
		groupNamesByGID[strings.TrimSpace(fields[2])] = group
		for _, member := range strings.Split(fields[3], ",") {
			member = strings.TrimSpace(member)
			if member != "" {
				memberships[member] = append(memberships[member], group)
			}
		}
	}
	return memberships, groupNamesByGID
}

func linuxLastLogin(name string) string {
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

func linuxAdmin(groups []string, uid int) bool {
	if uid == 0 {
		return true
	}
	for _, group := range groups {
		switch strings.ToLower(strings.TrimSpace(group)) {
		case "sudo", "wheel", "admin", "root":
			return true
		}
	}
	return false
}

func collectPlatformAccountList() ([]accountListItem, error) {
	data, err := os.ReadFile("/etc/passwd")
	if err != nil {
		return nil, err
	}
	hostname, _ := os.Hostname()
	memberships, groupNamesByGID := parseLinuxGroups()
	accounts := make([]accountListItem, 0, 32)
	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Split(line, ":")
		if len(fields) < 7 {
			continue
		}
		name := strings.TrimSpace(fields[0])
		uid, parseErr := strconv.Atoi(fields[2])
		if name == "" || parseErr != nil || (uid < 1000 && name != "root") {
			continue
		}
		displayName := strings.TrimSpace(strings.Split(fields[4], ",")[0])
		if displayName == "" {
			displayName = name
		}
		groups := make([]string, 0, len(memberships[name])+1)
		groupSeen := make(map[string]bool)
		if primaryGroup := groupNamesByGID[strings.TrimSpace(fields[3])]; primaryGroup != "" {
			groups = append(groups, primaryGroup)
			groupSeen[strings.ToLower(primaryGroup)] = true
		}
		for _, group := range memberships[name] {
			if group == "" || groupSeen[strings.ToLower(group)] {
				continue
			}
			groupSeen[strings.ToLower(group)] = true
			groups = append(groups, group)
		}
		shell := strings.TrimSpace(fields[6])
		accounts = append(accounts, accountListItem{
			Name: name, DisplayName: displayName, AccountType: "local",
			Enabled:       shell != "/usr/sbin/nologin" && shell != "/sbin/nologin" && shell != "/bin/false",
			Administrator: linuxAdmin(groups, uid), Domain: hostname, Computer: hostname,
			Groups: groups, LastLogin: linuxLastLogin(name), Source: "Linux 本地账户",
		})
	}
	return accounts, nil
}
