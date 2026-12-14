package main

import "testing"

func TestNormalizeCommunicationItems(t *testing.T) {
	items := []communicationListItem{
		{ProcessName: "svc", PID: 1, Protocol: "tcp", LocalAddress: "0.0.0.0", LocalPort: 135, Status: "LISTEN"},
		{ProcessName: "browser", PID: 2, Protocol: "tcp", LocalAddress: "192.168.1.2", LocalPort: 5000, RemoteAddress: "8.8.8.8", RemotePort: 443, Status: "ESTABLISHED"},
		{ProcessName: "browser", PID: 2, Protocol: "tcp", LocalAddress: "192.168.1.2", LocalPort: 5000, RemoteAddress: "8.8.8.8", RemotePort: 443, Status: "ESTABLISHED"},
		{ProcessName: "dns", PID: 3, Protocol: "udp", LocalAddress: "0.0.0.0", LocalPort: 53, Status: "NONE"},
	}
	normalized, total, truncated := normalizeCommunicationItems(items)
	if truncated || total != 3 || len(normalized) != 3 {
		t.Fatalf("unexpected communication normalization: total=%d normalized=%d truncated=%v", total, len(normalized), truncated)
	}
	if normalized[0].Status != "ESTABLISHED" || normalized[0].Protocol != "TCP" {
		t.Fatalf("established TCP connection should be first: %#v", normalized)
	}
}

func TestCollectCommunicationListSnapshot(t *testing.T) {
	snapshot, err := collectCommunicationListSnapshot()
	if err != nil {
		t.Fatalf("collectCommunicationListSnapshot failed: %v", err)
	}
	t.Logf("collected %d communication connections", snapshot.TotalCount)
}
