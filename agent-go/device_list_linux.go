//go:build linux

package main

import (
	"fmt"
	"os/exec"
	"strings"
)

func collectLspciDevices() ([]deviceListItem, error) {
	output, err := exec.Command("lspci", "-nn").Output()
	if err != nil {
		return nil, err
	}
	items := make([]deviceListItem, 0)
	for _, line := range strings.Split(string(output), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, " ", 2)
		if len(parts) < 2 {
			continue
		}
		description := parts[1]
		category := "PCI 设备"
		if index := strings.Index(description, ": "); index >= 0 {
			category = strings.TrimSpace(description[:index])
			description = strings.TrimSpace(description[index+2:])
		}
		items = append(items, deviceListItem{
			Name: description, Category: category, Status: "已连接", ConnectionType: "PCI",
			DeviceID: parts[0], Source: "lspci", Present: true,
		})
	}
	return items, nil
}

func collectLsusbDevices() ([]deviceListItem, error) {
	output, err := exec.Command("lsusb").Output()
	if err != nil {
		return nil, err
	}
	items := make([]deviceListItem, 0)
	for _, line := range strings.Split(string(output), "\n") {
		index := strings.Index(line, "ID ")
		if index < 0 {
			continue
		}
		fields := strings.Fields(line[index+3:])
		if len(fields) < 2 {
			continue
		}
		items = append(items, deviceListItem{
			Name: strings.Join(fields[1:], " "), Category: "USB 设备", Status: "已连接",
			ConnectionType: "USB", DeviceID: fields[0], Source: "lsusb", Present: true,
		})
	}
	return items, nil
}

func collectPlatformDeviceList() ([]deviceListItem, error) {
	items := make([]deviceListItem, 0)
	lspciItems, lspciErr := collectLspciDevices()
	if lspciErr == nil {
		items = append(items, lspciItems...)
	}
	usbItems, usbErr := collectLsusbDevices()
	if usbErr == nil {
		items = append(items, usbItems...)
	}
	if lspciErr != nil && usbErr != nil {
		return nil, fmt.Errorf("当前 Linux 系统未找到可用的硬件设备查询命令: lspci=%v, lsusb=%v", lspciErr, usbErr)
	}
	return items, nil
}
