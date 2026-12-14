package main

import (
	"os"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/disk"
)

type diskListItem struct {
	Name        string  `json:"name"`
	Device      string  `json:"device"`
	MountPoint  string  `json:"mountPoint"`
	FileSystem  string  `json:"fileSystem"`
	DiskType    string  `json:"diskType"`
	TotalBytes  uint64  `json:"totalBytes"`
	FreeBytes   uint64  `json:"freeBytes"`
	UsedBytes   uint64  `json:"usedBytes"`
	UsedPercent float64 `json:"usedPercent"`
	ReadOnly    bool    `json:"readOnly"`
	Source      string  `json:"source"`
}

type diskListSnapshot struct {
	CapturedAt string         `json:"capturedAt"`
	Platform   string         `json:"platform"`
	Disks      []diskListItem `json:"disks"`
	TotalCount int            `json:"totalCount"`
	Truncated  bool           `json:"truncated"`
}

func shouldSkipDiskPartition(partition disk.PartitionStat) bool {
	fileSystem := strings.ToLower(strings.TrimSpace(partition.Fstype))
	mountPoint := strings.ToLower(strings.TrimSpace(partition.Mountpoint))
	switch fileSystem {
	case "tmpfs", "devtmpfs", "devfs", "proc", "sysfs", "cgroup", "cgroup2", "overlay", "squashfs", "ramfs", "autofs", "debugfs", "tracefs", "securityfs", "pstore", "efivarfs":
		return true
	}
	return mountPoint == "" || strings.HasPrefix(mountPoint, "/dev/") && runtime.GOOS != "windows"
}

func diskTypeFor(partition disk.PartitionStat) string {
	fileSystem := strings.ToLower(partition.Fstype)
	options := strings.ToLower(strings.Join(partition.Opts, ","))
	device := strings.ToLower(partition.Device)
	if strings.Contains(fileSystem, "cifs") || strings.Contains(fileSystem, "nfs") || strings.Contains(fileSystem, "smb") || strings.Contains(options, "network") {
		return "网络磁盘"
	}
	if strings.Contains(options, "removable") || strings.Contains(device, "cdrom") {
		return "可移动磁盘"
	}
	if runtime.GOOS == "windows" && osSystemDrive() != "" && strings.EqualFold(strings.TrimRight(partition.Mountpoint, `\`), strings.TrimRight(osSystemDrive(), `\`)) {
		return "系统盘"
	}
	if runtime.GOOS != "windows" && partition.Mountpoint == "/" {
		return "系统盘"
	}
	return "本地磁盘"
}

func osSystemDrive() string {
	if runtime.GOOS != "windows" {
		return ""
	}
	return strings.TrimSpace(os.Getenv("SystemDrive"))
}

func collectDiskListSnapshot() (diskListSnapshot, error) {
	partitions, err := disk.Partitions(false)
	if err != nil {
		return diskListSnapshot{}, err
	}
	items := make([]diskListItem, 0, len(partitions))
	seen := make(map[string]bool)
	for _, partition := range partitions {
		if shouldSkipDiskPartition(partition) {
			continue
		}
		key := strings.ToLower(partition.Device + "\x00" + partition.Mountpoint)
		if seen[key] {
			continue
		}
		seen[key] = true
		usage, usageErr := disk.Usage(partition.Mountpoint)
		if usageErr != nil {
			usage = &disk.UsageStat{}
		}
		name := strings.TrimSpace(partition.Device)
		if label, labelErr := disk.Label(partition.Device); labelErr == nil && strings.TrimSpace(label) != "" {
			name = strings.TrimSpace(label) + " (" + partition.Device + ")"
		}
		items = append(items, diskListItem{
			Name: name, Device: partition.Device, MountPoint: partition.Mountpoint, FileSystem: partition.Fstype,
			DiskType: diskTypeFor(partition), TotalBytes: usage.Total, FreeBytes: usage.Free, UsedBytes: usage.Used,
			UsedPercent: usage.UsedPercent, ReadOnly: strings.Contains(strings.ToLower(strings.Join(partition.Opts, ",")), "ro"), Source: "系统分区",
		})
	}
	items, total, truncated := normalizeDiskListItems(items)
	return diskListSnapshot{CapturedAt: time.Now().UTC().Format(time.RFC3339), Platform: runtime.GOOS, Disks: items, TotalCount: total, Truncated: truncated}, nil
}

func normalizeDiskListItems(items []diskListItem) ([]diskListItem, int, bool) {
	sort.SliceStable(items, func(left, right int) bool {
		if items[left].DiskType != items[right].DiskType {
			return items[left].DiskType == "系统盘"
		}
		return strings.ToLower(items[left].MountPoint) < strings.ToLower(items[right].MountPoint)
	})
	total := len(items)
	truncated := total > 200
	if truncated {
		items = items[:200]
	}
	return items, total, truncated
}
