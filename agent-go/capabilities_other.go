//go:build !windows && !darwin && !linux

package main

func platformCapabilities() []string {
	return []string{"file-transfer", "policy-sync"}
}
