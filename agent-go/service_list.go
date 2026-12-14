package main

import (
	"runtime"
	"time"
)

type serviceListItem struct {
	Name        string `json:"name"`
	DisplayName string `json:"displayName"`
	Status      string `json:"status"`
	StartType   string `json:"startType"`
	ProcessID   uint32 `json:"processId"`
	Account     string `json:"account"`
	Description string `json:"description"`
}

type serviceListSnapshot struct {
	CapturedAt string            `json:"capturedAt"`
	Platform   string            `json:"platform"`
	Services   []serviceListItem `json:"services"`
	TotalCount int               `json:"totalCount"`
	Truncated  bool              `json:"truncated"`
}

func collectServiceListSnapshot() (serviceListSnapshot, error) {
	services, err := collectPlatformServices()
	if err != nil {
		return serviceListSnapshot{}, err
	}
	total := len(services)
	truncated := total > 1000
	if truncated {
		services = services[:1000]
	}
	return serviceListSnapshot{CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: runtime.GOOS, Services: services, TotalCount: total, Truncated: truncated}, nil
}
