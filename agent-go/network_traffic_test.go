package main

import "testing"

func TestNormalizeTrafficItems(t *testing.T) {
	items := []trafficInterfaceItem{
		{Name: "Ethernet", Status: "down"},
		{Name: "Wi-Fi", Status: "up", DownloadBytesPerSecond: 2048},
		{Name: "Loopback", Status: "up", Loopback: true, DownloadBytesPerSecond: 4096},
	}
	normalized, total, truncated := normalizeTrafficItems(items)
	if truncated || total != 3 || len(normalized) != 3 {
		t.Fatalf("unexpected traffic normalization: total=%d normalized=%d truncated=%v", total, len(normalized), truncated)
	}
	if normalized[0].Name != "Wi-Fi" || normalized[1].Name != "Loopback" || normalized[2].Name != "Ethernet" {
		t.Fatalf("unexpected traffic order: %#v", normalized)
	}
}

func TestCollectNetworkTrafficSnapshot(t *testing.T) {
	snapshot, err := collectNetworkTrafficSnapshot()
	if err != nil {
		t.Fatalf("collectNetworkTrafficSnapshot failed: %v", err)
	}
	if snapshot.TotalCount == 0 {
		t.Fatal("expected at least one network interface")
	}
	if snapshot.SampleSeconds <= 0 {
		t.Fatalf("invalid sample window: %v", snapshot.SampleSeconds)
	}
	t.Logf("collected %d network interfaces over %.2fs", snapshot.TotalCount, snapshot.SampleSeconds)
}
