package main

import (
	"runtime"
	"sort"
	"strings"
	"time"
)

type deviceListItem struct {
	Name           string `json:"name"`
	Category       string `json:"category"`
	Manufacturer   string `json:"manufacturer"`
	Status         string `json:"status"`
	ConnectionType string `json:"connectionType"`
	DeviceID       string `json:"deviceId"`
	Driver         string `json:"driver"`
	DriverVersion  string `json:"driverVersion"`
	Location       string `json:"location"`
	Source         string `json:"source"`
	Present        bool   `json:"present"`
}

type deviceListSnapshot struct {
	CapturedAt string           `json:"capturedAt"`
	Platform   string           `json:"platform"`
	Devices    []deviceListItem `json:"devices"`
	TotalCount int              `json:"totalCount"`
	Truncated  bool             `json:"truncated"`
}

func normalizeDeviceListItems(items []deviceListItem) ([]deviceListItem, int, bool) {
	normalized := make([]deviceListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.Name = strings.TrimSpace(item.Name)
		item.Category = strings.TrimSpace(item.Category)
		item.Manufacturer = strings.TrimSpace(item.Manufacturer)
		item.Status = strings.TrimSpace(item.Status)
		item.ConnectionType = strings.TrimSpace(item.ConnectionType)
		item.DeviceID = strings.TrimSpace(item.DeviceID)
		item.Driver = strings.TrimSpace(item.Driver)
		item.DriverVersion = strings.TrimSpace(item.DriverVersion)
		item.Location = strings.TrimSpace(item.Location)
		item.Source = strings.TrimSpace(item.Source)
		if item.Name == "" {
			continue
		}
		key := strings.ToLower(strings.Join([]string{item.DeviceID, item.Name, item.Source}, "\x00"))
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		if normalized[left].Present != normalized[right].Present {
			return normalized[left].Present
		}
		leftAbnormal := !isDeviceStatusNormal(normalized[left].Status)
		rightAbnormal := !isDeviceStatusNormal(normalized[right].Status)
		if leftAbnormal != rightAbnormal {
			return !leftAbnormal
		}
		leftName := strings.ToLower(normalized[left].Name)
		rightName := strings.ToLower(normalized[right].Name)
		if leftName != rightName {
			return leftName < rightName
		}
		return strings.ToLower(normalized[left].Category) < strings.ToLower(normalized[right].Category)
	})
	total := len(normalized)
	truncated := total > 1000
	if truncated {
		normalized = normalized[:1000]
	}
	return normalized, total, truncated
}

func isDeviceStatusNormal(status string) bool {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "", "ok", "normal", "connected", "online", "已连接", "正常":
		return true
	default:
		return false
	}
}

func collectDeviceListSnapshot() (deviceListSnapshot, error) {
	devices, err := collectPlatformDeviceList()
	if err != nil {
		return deviceListSnapshot{}, err
	}
	devices, total, truncated := normalizeDeviceListItems(devices)
	return deviceListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Platform:   runtime.GOOS,
		Devices:    devices,
		TotalCount: total,
		Truncated:  truncated,
	}, nil
}
