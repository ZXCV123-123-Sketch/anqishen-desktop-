package main

import (
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	gnet "github.com/shirou/gopsutil/v4/net"
	gprocess "github.com/shirou/gopsutil/v4/process"
)

type communicationListItem struct {
	ProcessName   string `json:"processName"`
	ProcessPath   string `json:"processPath"`
	PID           int32  `json:"pid"`
	Protocol      string `json:"protocol"`
	Family        string `json:"family"`
	LocalAddress  string `json:"localAddress"`
	LocalPort     uint32 `json:"localPort"`
	RemoteAddress string `json:"remoteAddress"`
	RemotePort    uint32 `json:"remotePort"`
	Status        string `json:"status"`
}

type communicationListSnapshot struct {
	CapturedAt  string                  `json:"capturedAt"`
	Platform    string                  `json:"platform"`
	Connections []communicationListItem `json:"connections"`
	TotalCount  int                     `json:"totalCount"`
	Truncated   bool                    `json:"truncated"`
}

func communicationProtocol(connectionType uint32) string {
	switch connectionType {
	case 1:
		return "TCP"
	case 2:
		return "UDP"
	default:
		return "OTHER"
	}
}

func communicationFamily(local, remote string) string {
	if strings.Contains(local, ":") || strings.Contains(remote, ":") {
		return "IPv6"
	}
	return "IPv4"
}

func normalizeCommunicationItems(items []communicationListItem) ([]communicationListItem, int, bool) {
	normalized := make([]communicationListItem, 0, len(items))
	seen := make(map[string]bool, len(items))
	for _, item := range items {
		item.ProcessName = strings.TrimSpace(item.ProcessName)
		item.ProcessPath = strings.TrimSpace(item.ProcessPath)
		item.Protocol = strings.ToUpper(strings.TrimSpace(item.Protocol))
		item.Family = strings.TrimSpace(item.Family)
		item.LocalAddress = strings.TrimSpace(item.LocalAddress)
		item.RemoteAddress = strings.TrimSpace(item.RemoteAddress)
		item.Status = strings.ToUpper(strings.TrimSpace(item.Status))
		if item.ProcessName == "" {
			item.ProcessName = "系统进程"
		}
		key := strings.Join([]string{
			item.Protocol, item.LocalAddress, strconv.FormatUint(uint64(item.LocalPort), 10),
			item.RemoteAddress, strconv.FormatUint(uint64(item.RemotePort), 10), strconv.FormatInt(int64(item.PID), 10), item.Status,
		}, "\x00")
		if seen[key] {
			continue
		}
		seen[key] = true
		normalized = append(normalized, item)
	}
	sort.SliceStable(normalized, func(left, right int) bool {
		leftActive := normalized[left].Status == "ESTABLISHED"
		rightActive := normalized[right].Status == "ESTABLISHED"
		if leftActive != rightActive {
			return leftActive
		}
		if normalized[left].PID != normalized[right].PID {
			return normalized[left].PID < normalized[right].PID
		}
		leftProcess := strings.ToLower(normalized[left].ProcessName)
		rightProcess := strings.ToLower(normalized[right].ProcessName)
		if leftProcess != rightProcess {
			return leftProcess < rightProcess
		}
		return strings.ToLower(normalized[left].RemoteAddress) < strings.ToLower(normalized[right].RemoteAddress)
	})
	total := len(normalized)
	truncated := total > 1000
	if truncated {
		normalized = normalized[:1000]
	}
	return normalized, total, truncated
}

func collectCommunicationListSnapshot() (communicationListSnapshot, error) {
	connections, err := gnet.Connections("all")
	if err != nil {
		return communicationListSnapshot{}, err
	}
	processCache := make(map[int32]struct {
		name string
		path string
	})
	items := make([]communicationListItem, 0, len(connections))
	for _, connection := range connections {
		processInfo, cached := processCache[connection.Pid]
		if !cached && connection.Pid > 0 {
			name := ""
			path := ""
			if process, processErr := gprocess.NewProcess(connection.Pid); processErr == nil {
				name, _ = process.Name()
				path, _ = process.Exe()
			}
			processInfo = struct {
				name string
				path string
			}{name: strings.TrimSpace(name), path: strings.TrimSpace(path)}
			processCache[connection.Pid] = processInfo
		}
		localAddress := strings.TrimSpace(connection.Laddr.IP)
		remoteAddress := strings.TrimSpace(connection.Raddr.IP)
		items = append(items, communicationListItem{
			ProcessName: processInfo.name, ProcessPath: processInfo.path, PID: connection.Pid,
			Protocol: communicationProtocol(connection.Type), Family: communicationFamily(localAddress, remoteAddress),
			LocalAddress: localAddress, LocalPort: connection.Laddr.Port,
			RemoteAddress: remoteAddress, RemotePort: connection.Raddr.Port, Status: connection.Status,
		})
	}
	items, total, truncated := normalizeCommunicationItems(items)
	return communicationListSnapshot{
		CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: runtime.GOOS,
		Connections: items, TotalCount: total, Truncated: truncated,
	}, nil
}
