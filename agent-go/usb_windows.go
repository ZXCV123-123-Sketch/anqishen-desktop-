//go:build windows

package main

import (
	"fmt"
	"strings"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

func collectPlatformUSBDrives() ([]usbDriveInfo, error) {
	mask, err := windows.GetLogicalDrives()
	if err != nil {
		return nil, err
	}
	drives := make([]usbDriveInfo, 0)
	for index := 0; index < 26; index++ {
		if mask&(1<<uint(index)) == 0 {
			continue
		}
		letter := string(rune('A'+index)) + ":"
		root := letter + `\`
		rootPtr, err := windows.UTF16PtrFromString(root)
		if err != nil || windows.GetDriveType(rootPtr) != windows.DRIVE_REMOVABLE {
			continue
		}
		var volumeName [261]uint16
		var serial uint32
		var maximumComponentLength uint32
		var fileSystemFlags uint32
		_ = windows.GetVolumeInformation(rootPtr, &volumeName[0], uint32(len(volumeName)), &serial, &maximumComponentLength, &fileSystemFlags, nil, 0)
		label := strings.TrimSpace(windows.UTF16ToString(volumeName[:]))
		if label == "" {
			label = "可移动磁盘 " + letter
		}
		drives = append(drives, usbDriveInfo{Letter: letter, Label: label, Serial: fmt.Sprintf("%08X", serial)})
	}
	return drives, nil
}

func applyPlatformUSBStoragePolicy(mode string) error {
	usbStor, _, err := registry.CreateKey(registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Services\USBSTOR`, registry.WRITE)
	if err != nil {
		return fmt.Errorf("打开 USB 存储策略失败: %w", err)
	}
	defer usbStor.Close()

	writeProtect, _, err := registry.CreateKey(registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Control\StorageDevicePolicies`, registry.WRITE)
	if err != nil {
		return fmt.Errorf("打开 U 盘只读策略失败: %w", err)
	}
	defer writeProtect.Close()

	switch mode {
	case "blocked":
		if err := usbStor.SetDWordValue("Start", 4); err != nil {
			return err
		}
		return writeProtect.SetDWordValue("WriteProtect", 1)
	case "readonly":
		if err := usbStor.SetDWordValue("Start", 3); err != nil {
			return err
		}
		return writeProtect.SetDWordValue("WriteProtect", 1)
	default:
		if err := usbStor.SetDWordValue("Start", 3); err != nil {
			return err
		}
		return writeProtect.SetDWordValue("WriteProtect", 0)
	}
}
