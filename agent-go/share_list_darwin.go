//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func darwinShareValue(output, key string) string {
	for _, line := range strings.Split(output, "\n") {
		line = strings.TrimSpace(line)
		if !strings.Contains(line, key) {
			continue
		}
		if index := strings.LastIndex(line, ":"); index >= 0 {
			return strings.TrimSpace(line[index+1:])
		}
	}
	return ""
}

func collectPlatformShareList() ([]shareListItem, error) {
	namesOutput, err := exec.Command("dscl", ".", "-list", "/SharePoints").Output()
	if err != nil {
		return nil, fmt.Errorf("读取 macOS 共享列表失败: %w", err)
	}
	items := make([]shareListItem, 0)
	for _, line := range strings.Split(string(namesOutput), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		name := fields[0]
		detailOutput, detailErr := exec.Command("dscl", ".", "-read", "/SharePoints/"+name).Output()
		if detailErr != nil {
			continue
		}
		detail := string(detailOutput)
		path := darwinShareValue(detail, "directory_path")
		displayName := darwinShareValue(detail, "smb_name")
		if displayName == "" {
			displayName = darwinShareValue(detail, "RecordName")
		}
		if displayName == "" {
			displayName = name
		}
		items = append(items, shareListItem{
			Name: displayName, Path: path, Description: "macOS 文件共享", ShareType: "文件夹共享",
			Permissions: "系统共享设置", Status: "可用", Scope: "本机", Enabled: true, Source: "macOS 文件共享",
		})
	}
	return items, nil
}
