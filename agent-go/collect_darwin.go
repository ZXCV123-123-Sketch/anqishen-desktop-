//go:build darwin

package main

import (
	"fmt"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
)

func darwinCommandValue(name string, args ...string) string {
	output, err := exec.Command(name, args...).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(output))
}

func darwinDiskSummary() string {
	partitions, err := disk.Partitions(false)
	if err != nil {
		return ""
	}
	values := make([]string, 0)
	for _, partition := range partitions {
		if strings.HasPrefix(partition.Device, "/dev/") || partition.Mountpoint == "/" {
			usage, usageErr := disk.Usage(partition.Mountpoint)
			if usageErr == nil {
				values = append(values, fmt.Sprintf("%s %s", partition.Device, darwinFormatBytes(usage.Total)))
			}
		}
	}
	return strings.Join(values, " / ")
}

func darwinFormatBytes(bytes uint64) string {
	const unit = 1024
	if bytes < unit {
		return fmt.Sprintf("%d B", bytes)
	}
	div, exp := uint64(unit), 0
	for n := bytes / unit; n >= unit; n /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(bytes)/float64(div), "KMGTPE"[exp])
}

func collectInventory(deviceID string) (inventoryPayload, error) {
	hostInfo, _ := host.Info()
	cpuInfo, _ := cpu.Info()
	memory, _ := mem.VirtualMemory()
	physicalCores, _ := cpu.Counts(false)
	logicalProcessors, _ := cpu.Counts(true)
	processorName := ""
	if len(cpuInfo) > 0 {
		processorName = strings.TrimSpace(cpuInfo[0].ModelName)
	}
	model := darwinCommandValue("sysctl", "-n", "hw.model")
	productName := darwinCommandValue("sw_vers", "-productName")
	productVersion := darwinCommandValue("sw_vers", "-productVersion")
	buildVersion := darwinCommandValue("sw_vers", "-buildVersion")
	osName := strings.TrimSpace(productName + " " + productVersion)
	if osName == "" && hostInfo != nil {
		osName = strings.TrimSpace(hostInfo.Platform + " " + hostInfo.PlatformVersion)
	}
	if buildVersion != "" {
		osName += " (" + buildVersion + ")"
	}
	hostname := ""
	lastBootAt := ""
	if hostInfo != nil {
		hostname = hostInfo.Hostname
		if hostInfo.BootTime > 0 {
			lastBootAt = time.Unix(int64(hostInfo.BootTime), 0).UTC().Format(time.RFC3339)
		}
	}
	memoryBytes := uint64(0)
	if memory != nil {
		memoryBytes = memory.Total
	}
	ip, mac := networkIdentity()
	return inventoryPayload{
		DeviceID: deviceID, Hostname: hostname, OS: strings.TrimSpace(osName) + " (" + runtime.GOARCH + ")",
		IP: ip, MAC: mac, Processor: processorName, ProcessorCores: []string{processorName},
		ProcessorPhysicalCores: physicalCores, ProcessorLogicalProcessors: logicalProcessors,
		Memory: darwinFormatBytes(memoryBytes), Storage: darwinDiskSummary(), Model: model,
		Manufacturer: "Apple", Motherboard: darwinCommandValue("sysctl", "-n", "hw.model"),
		NetworkType: "macOS Network", Architecture: runtime.GOARCH, LastBootAt: lastBootAt, AgentVersion: agentVersion,
	}, nil
}
