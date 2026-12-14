//go:build windows

package main

import (
	"sort"
	"strings"

	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

func serviceStateLabel(state svc.State) string {
	switch state {
	case svc.Running:
		return "running"
	case svc.Stopped:
		return "stopped"
	case svc.Paused:
		return "paused"
	case svc.StartPending:
		return "start_pending"
	case svc.StopPending:
		return "stop_pending"
	case svc.PausePending:
		return "pause_pending"
	case svc.ContinuePending:
		return "continue_pending"
	default:
		return "unknown"
	}
}

func serviceStartTypeLabel(value uint32) string {
	switch value {
	case mgr.StartAutomatic:
		return "automatic"
	case mgr.StartManual:
		return "manual"
	case mgr.StartDisabled:
		return "disabled"
	default:
		return "unknown"
	}
}

func collectPlatformServices() ([]serviceListItem, error) {
	manager, err := mgr.Connect()
	if err != nil {
		return nil, err
	}
	defer manager.Disconnect()
	names, err := manager.ListServices()
	if err != nil {
		return nil, err
	}
	items := make([]serviceListItem, 0, len(names))
	for _, name := range names {
		service, openErr := manager.OpenService(name)
		if openErr != nil {
			continue
		}
		item := serviceListItem{Name: name, DisplayName: name, Status: "unknown", StartType: "unknown"}
		if config, configErr := service.Config(); configErr == nil {
			if strings.TrimSpace(config.DisplayName) != "" {
				item.DisplayName = config.DisplayName
			}
			item.StartType = serviceStartTypeLabel(config.StartType)
			item.Account = config.ServiceStartName
			item.Description = config.Description
		}
		if status, statusErr := service.Query(); statusErr == nil {
			item.Status = serviceStateLabel(status.State)
			item.ProcessID = status.ProcessId
		}
		service.Close()
		items = append(items, item)
	}
	sort.SliceStable(items, func(left, right int) bool {
		leftRunning := items[left].Status == "running"
		rightRunning := items[right].Status == "running"
		if leftRunning != rightRunning {
			return leftRunning
		}
		return strings.ToLower(items[left].DisplayName) < strings.ToLower(items[right].DisplayName)
	})
	return items, nil
}
