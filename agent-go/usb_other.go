//go:build !windows

package main

func collectPlatformUSBDrives() ([]usbDriveInfo, error) {
	return []usbDriveInfo{}, nil
}

func applyPlatformUSBStoragePolicy(mode string) error {
	return nil
}
