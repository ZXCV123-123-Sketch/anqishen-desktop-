//go:build linux

package main

func platformCapabilities() []string {
	return []string{"process-list", "service-list", "startup-list", "scheduled-task-list", "account-list", "software-list", "device-list", "share-list", "disk-list", "traffic-list", "communication-list", "screen-capture", "remote-control", "file-transfer", "policy-sync"}
}
