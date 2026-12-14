package main

import "testing"

func TestNormalizeDiskListItems(t *testing.T) {
	items := []diskListItem{
		{Name: "D:", Device: "D:", MountPoint: "D:\\", DiskType: "本地磁盘"},
		{Name: "C:", Device: "C:", MountPoint: "C:\\", DiskType: "系统盘"},
	}
	normalized, total, truncated := normalizeDiskListItems(items)
	if truncated || total != 2 || len(normalized) != 2 {
		t.Fatalf("unexpected disk normalization: total=%d normalized=%d truncated=%v", total, len(normalized), truncated)
	}
	if normalized[0].MountPoint != "C:\\" {
		t.Fatalf("system disk should be first: %#v", normalized)
	}
}

func TestCollectDiskListSnapshot(t *testing.T) {
	snapshot, err := collectDiskListSnapshot()
	if err != nil {
		t.Fatalf("collectDiskListSnapshot failed: %v", err)
	}
	if snapshot.TotalCount == 0 {
		t.Fatal("expected at least one disk partition")
	}
	t.Logf("collected %d disk partitions", snapshot.TotalCount)
}
