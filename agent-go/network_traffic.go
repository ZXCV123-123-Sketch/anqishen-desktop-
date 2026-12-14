package main

import (
	"runtime"
	"sort"
	"strings"
	"time"

	gnet "github.com/shirou/gopsutil/v4/net"
)

type trafficInterfaceItem struct {
	Name                   string   `json:"name"`
	Status                 string   `json:"status"`
	Addresses              []string `json:"addresses"`
	MAC                    string   `json:"mac"`
	MTU                    int      `json:"mtu"`
	UploadBytesPerSecond   float64  `json:"uploadBytesPerSecond"`
	DownloadBytesPerSecond float64  `json:"downloadBytesPerSecond"`
	TotalUploadBytes       uint64   `json:"totalUploadBytes"`
	TotalDownloadBytes     uint64   `json:"totalDownloadBytes"`
	PacketsSent            uint64   `json:"packetsSent"`
	PacketsReceived        uint64   `json:"packetsReceived"`
	Errors                 uint64   `json:"errors"`
	Dropped                uint64   `json:"dropped"`
	Loopback               bool     `json:"loopback"`
}

type networkTrafficSnapshot struct {
	CapturedAt    string                 `json:"capturedAt"`
	Platform      string                 `json:"platform"`
	SampleSeconds float64                `json:"sampleSeconds"`
	Interfaces    []trafficInterfaceItem `json:"interfaces"`
	TotalCount    int                    `json:"totalCount"`
	Truncated     bool                   `json:"truncated"`
}

func counterDelta(after, before uint64) uint64 {
	if after < before {
		return 0
	}
	return after - before
}

func normalizeTrafficItems(items []trafficInterfaceItem) ([]trafficInterfaceItem, int, bool) {
	for index := range items {
		items[index].Name = strings.TrimSpace(items[index].Name)
		items[index].Status = strings.TrimSpace(items[index].Status)
		items[index].MAC = strings.TrimSpace(items[index].MAC)
	}
	sort.SliceStable(items, func(left, right int) bool {
		leftUp := items[left].Status == "up"
		rightUp := items[right].Status == "up"
		if leftUp != rightUp {
			return leftUp
		}
		if items[left].Loopback != items[right].Loopback {
			return !items[left].Loopback
		}
		leftRate := items[left].UploadBytesPerSecond + items[left].DownloadBytesPerSecond
		rightRate := items[right].UploadBytesPerSecond + items[right].DownloadBytesPerSecond
		if leftRate != rightRate {
			return leftRate > rightRate
		}
		return strings.ToLower(items[left].Name) < strings.ToLower(items[right].Name)
	})
	total := len(items)
	truncated := total > 200
	if truncated {
		items = items[:200]
	}
	return items, total, truncated
}

func collectNetworkTrafficSnapshot() (networkTrafficSnapshot, error) {
	before, err := gnet.IOCounters(true)
	if err != nil {
		return networkTrafficSnapshot{}, err
	}
	startedAt := time.Now()
	time.Sleep(1200 * time.Millisecond)
	after, err := gnet.IOCounters(true)
	if err != nil {
		return networkTrafficSnapshot{}, err
	}
	elapsed := time.Since(startedAt).Seconds()
	if elapsed <= 0 {
		elapsed = 1
	}
	interfaces, _ := gnet.Interfaces()
	interfaceByName := make(map[string]gnet.InterfaceStat, len(interfaces))
	for _, item := range interfaces {
		interfaceByName[item.Name] = item
	}
	beforeByName := make(map[string]gnet.IOCountersStat, len(before))
	for _, item := range before {
		beforeByName[item.Name] = item
	}
	items := make([]trafficInterfaceItem, 0, len(after))
	for _, current := range after {
		previous, ok := beforeByName[current.Name]
		if !ok {
			continue
		}
		info := interfaceByName[current.Name]
		addresses := make([]string, 0, len(info.Addrs))
		for _, address := range info.Addrs {
			addresses = append(addresses, strings.TrimSpace(address.Addr))
		}
		status := "down"
		loopback := false
		for _, flag := range info.Flags {
			switch strings.ToLower(flag) {
			case "up":
				status = "up"
			case "loopback":
				loopback = true
			}
		}
		items = append(items, trafficInterfaceItem{
			Name: current.Name, Status: status, Addresses: addresses, MAC: info.HardwareAddr, MTU: info.MTU,
			UploadBytesPerSecond:   float64(counterDelta(current.BytesSent, previous.BytesSent)) / elapsed,
			DownloadBytesPerSecond: float64(counterDelta(current.BytesRecv, previous.BytesRecv)) / elapsed,
			TotalUploadBytes:       current.BytesSent, TotalDownloadBytes: current.BytesRecv,
			PacketsSent: current.PacketsSent, PacketsReceived: current.PacketsRecv,
			Errors: current.Errin + current.Errout, Dropped: current.Dropin + current.Dropout, Loopback: loopback,
		})
	}
	items, total, truncated := normalizeTrafficItems(items)
	return networkTrafficSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: runtime.GOOS, SampleSeconds: elapsed,
		Interfaces: items, TotalCount: total, Truncated: truncated,
	}, nil
}
