package main

import "testing"

func TestScreenFramePayloadIncludesImageAndSourceSize(t *testing.T) {
	snapshot := screenCaptureSnapshot{
		CapturedAt: "2026-12-05T04:00:00Z", Format: "jpeg",
		Width: 1440, Height: 900, SourceWidth: 2560, SourceHeight: 1600,
		ImageBase64: "frame-image-data",
	}
	payload := screenFramePayload("stream-1", snapshot)
	if payload["type"] != "screen-frame" || payload["streamId"] != "stream-1" {
		t.Fatalf("unexpected frame identity: %#v", payload)
	}
	if payload["imageBase64"] != "frame-image-data" {
		t.Fatalf("imageBase64 missing from screen frame: %#v", payload)
	}
	if payload["sourceWidth"] != 2560 || payload["sourceHeight"] != 1600 {
		t.Fatalf("source dimensions missing from screen frame: %#v", payload)
	}
	if payload["width"] != 1440 || payload["height"] != 900 {
		t.Fatalf("transfer dimensions missing from screen frame: %#v", payload)
	}
}
