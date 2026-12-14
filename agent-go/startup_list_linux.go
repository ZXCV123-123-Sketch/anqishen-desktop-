//go:build linux

package main

import (
	"bufio"
	"os"
	"path/filepath"
	"strings"
)

func currentLinuxUser() string {
	if user := strings.TrimSpace(os.Getenv("USER")); user != "" {
		return user
	}
	return "当前用户"
}

func parseLinuxDesktopEntry(path string) map[string]string {
	values := make(map[string]string)
	file, err := os.Open(path)
	if err != nil {
		return values
	}
	defer file.Close()
	inDesktopEntry := false
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			inDesktopEntry = line == "[Desktop Entry]"
			continue
		}
		if !inDesktopEntry {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		values[strings.TrimSpace(key)] = strings.TrimSpace(value)
	}
	return values
}

func collectLinuxStartupDirectory(directory, scope, user string, items *[]startupListItem) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.EqualFold(filepath.Ext(entry.Name()), ".desktop") {
			continue
		}
		path := filepath.Join(directory, entry.Name())
		values := parseLinuxDesktopEntry(path)
		name := strings.TrimSpace(values["Name"])
		if name == "" {
			name = strings.TrimSuffix(entry.Name(), filepath.Ext(entry.Name()))
		}
		enabled := !strings.EqualFold(values["Hidden"], "true") && !strings.EqualFold(values["X-GNOME-Autostart-enabled"], "false")
		*items = append(*items, startupListItem{
			Name: name, Command: strings.TrimSpace(values["Exec"]), Location: path, Source: "XDG 自启动", Scope: scope, User: user, Enabled: enabled,
		})
	}
}

func collectPlatformStartupItems() ([]startupListItem, error) {
	items := make([]startupListItem, 0, 32)
	home, _ := os.UserHomeDir()
	currentUser := currentLinuxUser()
	collectLinuxStartupDirectory(filepath.Join(home, ".config", "autostart"), "user", currentUser, &items)
	collectLinuxStartupDirectory("/etc/xdg/autostart", "machine", "所有用户", &items)
	return items, nil
}
