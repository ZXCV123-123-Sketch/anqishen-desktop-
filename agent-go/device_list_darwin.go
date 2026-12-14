//go:build darwin

package main

import (
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

func firstDeviceString(values ...any) string {
	for _, value := range values {
		if text, ok := value.(string); ok && strings.TrimSpace(text) != "" {
			return strings.TrimSpace(text)
		}
	}
	return ""
}

func collectDarwinDeviceNode(node any, category string, items *[]deviceListItem) {
	switch value := node.(type) {
	case []any:
		for _, child := range value {
			collectDarwinDeviceNode(child, category, items)
		}
	case map[string]any:
		name := firstDeviceString(value["_name"], value["name"], value["device_name"])
		if name != "" {
			connectionType := category
			lowerCategory := strings.ToLower(category)
			if strings.Contains(lowerCategory, "usb") {
				connectionType = "USB"
			} else if strings.Contains(lowerCategory, "serial") || strings.Contains(lowerCategory, "sata") {
				connectionType = "SATA"
			} else if strings.Contains(lowerCategory, "bluetooth") {
				connectionType = "Bluetooth"
			}
			deviceID := firstDeviceString(value["serial_num"], value["location_id"], value["spbundleidentifier"], name)
			*items = append(*items, deviceListItem{
				Name: name, Category: category, Manufacturer: firstDeviceString(value["manufacturer"], value["vendor"]),
				Status: firstDeviceString(value["status"], "已连接"), ConnectionType: connectionType,
				DeviceID: deviceID, Driver: firstDeviceString(value["driver"]),
				DriverVersion: firstDeviceString(value["version"]), Location: firstDeviceString(value["location_id"]),
				Source: "macOS 系统信息", Present: true,
			})
		}
		for _, child := range value {
			collectDarwinDeviceNode(child, category, items)
		}
	}
}

func collectPlatformDeviceList() ([]deviceListItem, error) {
	output, err := exec.Command("system_profiler", "-json", "SPUSBDataType", "SPSerialATADataType", "SPCameraDataType", "SPAudioDataType", "SPBluetoothDataType", "SPDisplaysDataType").Output()
	if err != nil {
		return nil, fmt.Errorf("读取 macOS 设备列表失败: %w", err)
	}
	var report map[string]any
	if err := json.Unmarshal(output, &report); err != nil {
		return nil, fmt.Errorf("解析 macOS 设备列表失败: %w", err)
	}
	items := make([]deviceListItem, 0)
	for category, node := range report {
		collectDarwinDeviceNode(node, category, &items)
	}
	return items, nil
}
