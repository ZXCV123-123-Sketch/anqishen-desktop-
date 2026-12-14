//go:build darwin

package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

type darwinStartupPlist struct {
	Label            string   `json:"Label"`
	Program          string   `json:"Program"`
	ProgramArguments []string `json:"ProgramArguments"`
	Disabled         bool     `json:"Disabled"`
}

func currentDarwinUser() string {
	if user := strings.TrimSpace(os.Getenv("USER")); user != "" {
		return user
	}
	return "当前用户"
}

func collectDarwinStartupDirectory(directory, scope, source, user string, items *[]startupListItem) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.EqualFold(filepath.Ext(entry.Name()), ".plist") {
			continue
		}
		path := filepath.Join(directory, entry.Name())
		var plist darwinStartupPlist
		if output, outputErr := exec.Command("plutil", "-convert", "json", "-o", "-", path).Output(); outputErr == nil {
			_ = json.Unmarshal(output, &plist)
		}
		name := strings.TrimSpace(plist.Label)
		if name == "" {
			name = strings.TrimSuffix(entry.Name(), filepath.Ext(entry.Name()))
		}
		command := strings.TrimSpace(plist.Program)
		if len(plist.ProgramArguments) > 0 {
			command = strings.Join(plist.ProgramArguments, " ")
		}
		if command == "" {
			command = path
		}
		*items = append(*items, startupListItem{
			Name: name, Command: command, Location: path, Source: source, Scope: scope, User: user, Enabled: !plist.Disabled,
		})
	}
}

func collectPlatformStartupItems() ([]startupListItem, error) {
	items := make([]startupListItem, 0, 32)
	currentUser := currentDarwinUser()
	home, _ := os.UserHomeDir()
	directories := []struct {
		Path   string
		Scope  string
		Source string
		User   string
	}{
		{Path: filepath.Join(home, "Library", "LaunchAgents"), Scope: "user", Source: "Launch Agent", User: currentUser},
		{Path: "/Library/LaunchAgents", Scope: "machine", Source: "Launch Agent", User: "所有用户"},
		{Path: "/Library/LaunchDaemons", Scope: "machine", Source: "Launch Daemon", User: "所有用户"},
	}
	for _, directory := range directories {
		collectDarwinStartupDirectory(directory.Path, directory.Scope, directory.Source, directory.User, &items)
	}
	return items, nil
}
