//go:build linux

package main

import (
	"os"
	"strings"
)

func linuxSambaPermission(values map[string]string) string {
	parts := make([]string, 0, 3)
	if strings.EqualFold(strings.TrimSpace(values["read only"]), "no") {
		parts = append(parts, "读写")
	} else {
		parts = append(parts, "只读")
	}
	if strings.EqualFold(strings.TrimSpace(values["guest ok"]), "yes") || strings.EqualFold(strings.TrimSpace(values["public"]), "yes") {
		parts = append(parts, "允许来宾")
	}
	if users := strings.TrimSpace(values["valid users"]); users != "" {
		parts = append(parts, "用户: "+users)
	}
	return strings.Join(parts, "；")
}

func collectSambaShares() []shareListItem {
	data, err := os.ReadFile("/etc/samba/smb.conf")
	if err != nil {
		return nil
	}
	items := make([]shareListItem, 0)
	section := ""
	values := make(map[string]string)
	flush := func() {
		if section == "" || strings.EqualFold(section, "global") {
			return
		}
		path := strings.TrimSpace(values["path"])
		if path == "" && !strings.EqualFold(section, "homes") && !strings.EqualFold(section, "printers") {
			return
		}
		special := strings.EqualFold(section, "homes") || strings.EqualFold(section, "printers")
		items = append(items, shareListItem{
			Name: section, Path: path, Description: strings.TrimSpace(values["comment"]), ShareType: "Samba 共享",
			Permissions: linuxSambaPermission(values), Status: "可用", Scope: "Samba", Special: special,
			Enabled: true, Source: "Samba",
		})
	}
	for _, rawLine := range strings.Split(string(data), "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, ";") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			flush()
			section = strings.TrimSpace(line[1 : len(line)-1])
			values = make(map[string]string)
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if ok && section != "" {
			values[strings.ToLower(strings.TrimSpace(key))] = strings.TrimSpace(value)
		}
	}
	flush()
	return items
}

func collectNFSExports() []shareListItem {
	data, err := os.ReadFile("/etc/exports")
	if err != nil {
		return nil
	}
	items := make([]shareListItem, 0)
	for _, rawLine := range strings.Split(string(data), "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		items = append(items, shareListItem{
			Name: fields[0], Path: fields[0], Description: "NFS 导出目录", ShareType: "NFS 共享",
			Permissions: strings.Join(fields[1:], " "), Status: "可用", Scope: "NFS", Enabled: true,
			Source: "NFS",
		})
	}
	return items
}

func collectPlatformShareList() ([]shareListItem, error) {
	items := append(collectSambaShares(), collectNFSExports()...)
	return items, nil
}
