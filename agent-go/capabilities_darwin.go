//go:build darwin

package main

func platformCapabilities() []string {
	return []string{
		"activity", "inventory", "window-list", "process-list", "service-list", "startup-list", "scheduled-task-list", "account-list", "software-list", "device-list", "share-list", "disk-list", "traffic-list", "communication-list", "screen-capture", "file-transfer", "notify", "lock", "shutdown", "restart",
		"app-policy", "website-policy", "file-audit", "policy-sync",
	}
}
