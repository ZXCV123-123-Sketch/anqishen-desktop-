package main

import (
	"testing"
	"time"
)

func TestUSBFileEvent(t *testing.T) {
	drive := usbDriveInfo{Letter: "E:", Label: "测试U盘", Serial: "USB-001"}
	event := usbFileEvent("p1", drive, "E:\\demo.txt", "created", fileSnapshotEntry{Size: 12, ModifiedAt: time.Unix(1, 0)})
	if event.RuleType != "file" || event.Detail["direction"] != "usb" || event.Detail["volumeLabel"] != "测试U盘" || event.Detail["driveLetter"] != "E:" {
		t.Fatalf("unexpected USB file event: %#v", event)
	}
}

func TestUSBSnapshotKey(t *testing.T) {
	if key := usbSnapshotKey(usbDriveInfo{Letter: "E:", Label: "测试U盘", Serial: "USB-001"}); key != "USB-001|测试U盘" {
		t.Fatalf("unexpected snapshot key: %s", key)
	}
}
