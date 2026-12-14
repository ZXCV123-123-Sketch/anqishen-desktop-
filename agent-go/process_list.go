package main

import (
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"
)

type processListItem struct {
	PID         int32  `json:"pid"`
	ParentPID   int32  `json:"parentPid"`
	Name        string `json:"name"`
	Executable  string `json:"executable"`
	CommandLine string `json:"commandLine"`
	Username    string `json:"username"`
	Status      string `json:"status"`
	MemoryBytes uint64 `json:"memoryBytes"`
	CreatedAt   string `json:"createdAt"`
}

type processListSnapshot struct {
	CapturedAt        string            `json:"capturedAt"`
	Platform          string            `json:"platform"`
	Processes         []processListItem `json:"processes"`
	TotalProcessCount int               `json:"totalProcessCount"`
	Truncated         bool              `json:"truncated"`
}

func collectProcessListSnapshot() (processListSnapshot, error) {
	processes, err := process.Processes()
	if err != nil {
		return processListSnapshot{}, err
	}
	items := make([]processListItem, 0, len(processes))
	userCounts := map[string]int{}
	for _, proc := range processes {
		name, _ := proc.Name()
		executable, _ := proc.Exe()
		commandLine, _ := proc.Cmdline()
		username, _ := proc.Username()
		statuses, _ := proc.Status()
		parentPID, _ := proc.Ppid()
		createdAt := ""
		if createTime, createErr := proc.CreateTime(); createErr == nil && createTime > 0 {
			createdAt = time.UnixMilli(createTime).UTC().Format(time.RFC3339)
		}
		var memoryBytes uint64
		if memoryInfo, memoryErr := proc.MemoryInfo(); memoryErr == nil && memoryInfo != nil {
			memoryBytes = memoryInfo.RSS
		}
		if strings.TrimSpace(name) == "" && strings.TrimSpace(executable) == "" {
			continue
		}
		if strings.TrimSpace(username) == "" {
			username = "未知用户"
		}
		userCounts[username]++
		items = append(items, processListItem{
			PID: proc.Pid, ParentPID: parentPID, Name: strings.TrimSpace(name), Executable: strings.TrimSpace(executable),
			CommandLine: strings.TrimSpace(commandLine), Username: username, Status: strings.Join(statuses, ","),
			MemoryBytes: memoryBytes, CreatedAt: createdAt,
		})
	}
	sort.SliceStable(items, func(left, right int) bool {
		if items[left].MemoryBytes != items[right].MemoryBytes {
			return items[left].MemoryBytes > items[right].MemoryBytes
		}
		return items[left].PID < items[right].PID
	})
	total := len(items)
	truncated := total > 1000
	if truncated {
		items = items[:1000]
	}
	return processListSnapshot{CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: runtime.GOOS, Processes: items, TotalProcessCount: total, Truncated: truncated}, nil
}
