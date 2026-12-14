//go:build windows

package main

import (
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

type startupRegistryView struct {
	Name     string
	Access   uint32
	Source   string
	Approved string
}

func currentWindowsUser() string {
	username := strings.TrimSpace(os.Getenv("USERNAME"))
	domain := strings.TrimSpace(os.Getenv("USERDOMAIN"))
	if username == "" {
		return "当前用户"
	}
	if domain == "" || strings.EqualFold(domain, username) {
		return username
	}
	return domain + `\` + username
}

func startupApprovedEnabled(root registry.Key, access uint32, approvedPath, valueName string) bool {
	key, err := registry.OpenKey(root, approvedPath, registry.READ|access)
	if err != nil {
		return true
	}
	defer key.Close()
	size, _, err := key.GetValue(valueName, nil)
	if err != nil || size <= 0 {
		return true
	}
	data := make([]byte, size)
	if _, _, err := key.GetValue(valueName, data); err != nil || len(data) == 0 {
		return true
	}
	return data[0]&1 == 0
}

func collectWindowsRegistryStartupItems() []startupListItem {
	items := make([]startupListItem, 0, 32)
	currentUser := currentWindowsUser()
	hives := []struct {
		Root  registry.Key
		Scope string
		User  string
	}{
		{Root: registry.CURRENT_USER, Scope: "user", User: currentUser},
		{Root: registry.LOCAL_MACHINE, Scope: "machine", User: "所有用户"},
	}
	runKeys := []struct {
		Path     string
		Source   string
		Approved string
	}{
		{Path: `Software\Microsoft\Windows\CurrentVersion\Run`, Source: "注册表 Run", Approved: `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`},
		{Path: `Software\Microsoft\Windows\CurrentVersion\RunOnce`, Source: "注册表 RunOnce", Approved: `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\RunOnce`},
	}
	views := []startupRegistryView{
		{Name: "64-bit", Access: registry.WOW64_64KEY, Source: "64 位"},
		{Name: "32-bit", Access: registry.WOW64_32KEY, Source: "32 位"},
	}
	for _, view := range views {
		for _, hive := range hives {
			for _, runKey := range runKeys {
				key, err := registry.OpenKey(hive.Root, runKey.Path, registry.READ|view.Access)
				if err != nil {
					continue
				}
				names, err := key.ReadValueNames(0)
				if err != nil {
					key.Close()
					continue
				}
				for _, name := range names {
					command, _, valueErr := key.GetStringValue(name)
					if valueErr != nil || strings.TrimSpace(name) == "" || strings.TrimSpace(command) == "" {
						continue
					}
					items = append(items, startupListItem{
						Name:     name,
						Command:  os.ExpandEnv(command),
						Location: `HKEY_CURRENT_USER\` + runKey.Path,
						Source:   runKey.Source + " / " + view.Source,
						Scope:    hive.Scope,
						User:     hive.User,
						Enabled:  startupApprovedEnabled(hive.Root, view.Access, runKey.Approved, name),
					})
					if hive.Scope == "machine" {
						items[len(items)-1].Location = `HKEY_LOCAL_MACHINE\` + runKey.Path
					}
				}
				key.Close()
			}
		}
	}
	return items
}

func joinWindowsPath(base, child string) string {
	if base == "" {
		return ""
	}
	return filepath.Join(base, child)
}

func collectWindowsStartupFolders() []startupListItem {
	items := make([]startupListItem, 0, 8)
	currentUser := currentWindowsUser()
	appData := strings.TrimSpace(os.Getenv("APPDATA"))
	programData := strings.TrimSpace(os.Getenv("ProgramData"))
	folders := []struct {
		Path   string
		Scope  string
		User   string
		Root   registry.Key
		Access uint32
	}{
		{Path: joinWindowsPath(appData, `Microsoft\Windows\Start Menu\Programs\Startup`), Scope: "user", User: currentUser, Root: registry.CURRENT_USER, Access: registry.WOW64_64KEY},
		{Path: joinWindowsPath(programData, `Microsoft\Windows\Start Menu\Programs\Startup`), Scope: "machine", User: "所有用户", Root: registry.LOCAL_MACHINE, Access: registry.WOW64_64KEY},
	}
	for _, folder := range folders {
		if strings.TrimSpace(folder.Path) == "" {
			continue
		}
		entries, err := os.ReadDir(folder.Path)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			name := strings.TrimSuffix(entry.Name(), filepath.Ext(entry.Name()))
			if strings.TrimSpace(name) == "" {
				continue
			}
			items = append(items, startupListItem{
				Name:     name,
				Command:  filepath.Join(folder.Path, entry.Name()),
				Location: folder.Path,
				Source:   "启动文件夹",
				Scope:    folder.Scope,
				User:     folder.User,
				Enabled:  startupApprovedEnabled(folder.Root, folder.Access, `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder`, entry.Name()),
			})
		}
	}
	return items
}

func collectPlatformStartupItems() ([]startupListItem, error) {
	items := collectWindowsRegistryStartupItems()
	items = append(items, collectWindowsStartupFolders()...)
	return items, nil
}
