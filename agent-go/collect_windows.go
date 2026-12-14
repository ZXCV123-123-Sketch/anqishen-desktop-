//go:build windows

package main

import (
	"fmt"
	"runtime"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/yusufpapurcu/wmi"
)

type win32ComputerSystem struct {
	Manufacturer        string
	Model               string
	TotalPhysicalMemory uint64
}

type win32Processor struct {
	Name                      string
	NumberOfCores             uint32
	NumberOfLogicalProcessors uint32
}

type win32OperatingSystem struct {
	Caption        string
	OSArchitecture string
}

type win32VideoController struct{ Name string }
type win32BaseBoard struct {
	Manufacturer string
	Product      string
}
type win32DiskDrive struct {
	Model string
	Size  uint64
}
type win32SoundDevice struct{ Name string }
type win32CDROMDrive struct{ Name string }

func collectInventory(deviceID string) (inventoryPayload, error) {
	hostInfo, _ := host.Info()
	cpuInfo, _ := cpu.Info()
	memory, _ := mem.VirtualMemory()
	ip, mac := networkIdentity()

	var systems []win32ComputerSystem
	var processors []win32Processor
	var operatingSystems []win32OperatingSystem
	var graphics []win32VideoController
	var boards []win32BaseBoard
	var drives []win32DiskDrive
	var sounds []win32SoundDevice
	var cdroms []win32CDROMDrive
	_ = wmi.Query("SELECT Manufacturer, Model, TotalPhysicalMemory FROM Win32_ComputerSystem", &systems, nil)
	_ = wmi.Query("SELECT Name, NumberOfCores, NumberOfLogicalProcessors FROM Win32_Processor", &processors, nil)
	_ = wmi.Query("SELECT Caption, OSArchitecture FROM Win32_OperatingSystem", &operatingSystems, nil)
	_ = wmi.Query("SELECT Name FROM Win32_VideoController WHERE Name IS NOT NULL", &graphics, nil)
	_ = wmi.Query("SELECT Manufacturer, Product FROM Win32_BaseBoard", &boards, nil)
	_ = wmi.Query("SELECT Model, Size FROM Win32_DiskDrive WHERE Model IS NOT NULL", &drives, nil)
	_ = wmi.Query("SELECT Name FROM Win32_SoundDevice WHERE Name IS NOT NULL", &sounds, nil)
	_ = wmi.Query("SELECT Name FROM Win32_CDROMDrive WHERE Name IS NOT NULL", &cdroms, nil)

	system := firstValue(systems, win32ComputerSystem{})
	processor := firstValue(processors, win32Processor{})
	osInfo := firstValue(operatingSystems, win32OperatingSystem{})
	board := firstValue(boards, win32BaseBoard{})

	processorName := strings.TrimSpace(processor.Name)
	if processorName == "" && len(cpuInfo) > 0 {
		processorName = strings.TrimSpace(cpuInfo[0].ModelName)
	}
	physicalCores := int(processor.NumberOfCores)
	logicalProcessors := int(processor.NumberOfLogicalProcessors)
	if physicalCores == 0 {
		physicalCores, _ = cpu.Counts(false)
	}
	if logicalProcessors == 0 {
		logicalProcessors, _ = cpu.Counts(true)
	}
	memoryBytes := system.TotalPhysicalMemory
	if memoryBytes == 0 && memory != nil {
		memoryBytes = memory.Total
	}
	hostname := ""
	lastBootAt := ""
	if hostInfo != nil {
		hostname = hostInfo.Hostname
		if hostInfo.BootTime > 0 {
			lastBootAt = time.Unix(int64(hostInfo.BootTime), 0).UTC().Format(time.RFC3339)
		}
	}
	osName := strings.TrimSpace(strings.TrimPrefix(osInfo.Caption, "Microsoft "))
	if osName == "" && hostInfo != nil {
		osName = strings.TrimSpace(hostInfo.Platform + " " + hostInfo.PlatformVersion)
	}
	architecture := strings.TrimSpace(osInfo.OSArchitecture)
	if architecture == "" {
		architecture = runtime.GOARCH
	}
	storage := formatDiskDrives(drives)
	if storage == "" {
		storage = fallbackDiskSummary()
	}
	return inventoryPayload{
		DeviceID: deviceID, Hostname: hostname, OS: osName + " (" + architecture + ")",
		IP: ip, MAC: mac, Processor: processorName,
		ProcessorCores:         uniqueStrings([]string{processorName}),
		ProcessorPhysicalCores: physicalCores, ProcessorLogicalProcessors: logicalProcessors,
		Memory: formatBytes(memoryBytes), Storage: storage,
		Model: strings.TrimSpace(system.Model), Manufacturer: strings.TrimSpace(system.Manufacturer),
		Motherboard: strings.TrimSpace(board.Manufacturer + " " + board.Product),
		Graphics:    videoNames(graphics), AudioDevices: soundNames(sounds), OpticalDrives: cdromNames(cdroms),
		NetworkType: "Windows Network", Architecture: architecture, LastBootAt: lastBootAt,
		AgentVersion: agentVersion,
	}, nil
}

func firstValue[T any](values []T, fallback T) T {
	if len(values) == 0 {
		return fallback
	}
	return values[0]
}

func uniqueStrings(values []string) []string {
	seen := map[string]bool{}
	result := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" && !seen[value] {
			seen[value] = true
			result = append(result, value)
		}
	}
	return result
}

func videoNames(values []win32VideoController) string {
	names := make([]string, 0, len(values))
	for _, value := range values {
		names = append(names, value.Name)
	}
	return strings.Join(uniqueStrings(names), " / ")
}
func soundNames(values []win32SoundDevice) []string {
	names := make([]string, 0, len(values))
	for _, value := range values {
		names = append(names, value.Name)
	}
	return uniqueStrings(names)
}
func cdromNames(values []win32CDROMDrive) []string {
	names := make([]string, 0, len(values))
	for _, value := range values {
		names = append(names, value.Name)
	}
	return uniqueStrings(names)
}

func formatDiskDrives(drives []win32DiskDrive) string {
	values := make([]string, 0, len(drives))
	for _, drive := range drives {
		model := strings.TrimSpace(drive.Model)
		if model == "" {
			continue
		}
		values = append(values, fmt.Sprintf("%s %s", model, formatBytes(drive.Size)))
	}
	return strings.Join(uniqueStrings(values), " / ")
}

func fallbackDiskSummary() string {
	partitions, _ := disk.Partitions(false)
	values := make([]string, 0, len(partitions))
	for _, partition := range partitions {
		usage, err := disk.Usage(partition.Mountpoint)
		if err == nil {
			values = append(values, fmt.Sprintf("%s %s", partition.Device, formatBytes(usage.Total)))
		}
	}
	return strings.Join(uniqueStrings(values), " / ")
}

func formatBytes(bytes uint64) string {
	if bytes == 0 {
		return ""
	}
	units := []string{"B", "KB", "MB", "GB", "TB"}
	value := float64(bytes)
	index := 0
	for value >= 1024 && index < len(units)-1 {
		value /= 1024
		index++
	}
	if index >= 3 {
		return fmt.Sprintf("%.1f %s", value, units[index])
	}
	return fmt.Sprintf("%.0f %s", value, units[index])
}
