//go:build windows

package main

import (
	"image"
	"testing"
)

func TestCollectWindowsScreenCapture(t *testing.T) {
	snapshot, err := collectPlatformScreenCapture()
	if err != nil {
		t.Fatalf("collectPlatformScreenCapture failed: %v", err)
	}
	if snapshot.Width <= 0 || snapshot.Height <= 0 || snapshot.SourceWidth <= 0 || snapshot.SourceHeight <= 0 || len(snapshot.ImageBase64) < 100 {
		t.Fatalf("invalid screen snapshot: width=%d height=%d base64=%d", snapshot.Width, snapshot.Height, len(snapshot.ImageBase64))
	}
	payload := screenFramePayload("real-frame", snapshot)
	if payload["imageBase64"] != snapshot.ImageBase64 {
		t.Fatal("real screen frame payload is missing imageBase64")
	}
	if payload["sourceWidth"] != snapshot.SourceWidth || payload["sourceHeight"] != snapshot.SourceHeight {
		t.Fatal("real screen frame payload is missing source dimensions")
	}
	t.Logf("captured screen source=%dx%d transfer=%dx%d (%d base64 bytes)", snapshot.SourceWidth, snapshot.SourceHeight, snapshot.Width, snapshot.Height, len(snapshot.ImageBase64))
}

func TestResizeScreenImageAdaptiveAspectRatios(t *testing.T) {
	cases := []struct {
		width  int
		height int
	}{
		{1920, 1080},
		{2560, 1600},
		{3440, 1440},
		{3840, 2160},
		{5120, 1440},
		{1280, 720},
		{2048, 1536},
	}
	for _, item := range cases {
		source := image.NewRGBA(image.Rect(0, 0, item.width, item.height))
		result := resizeScreenImage(source, 5_200_000, 3840, 2160)
		width := result.Bounds().Dx()
		height := result.Bounds().Dy()
		if width > 3840 || height > 2160 {
			t.Fatalf("resized frame exceeds side limits: %dx%d", width, height)
		}
		if width*height > 5_200_000 {
			t.Fatalf("resized frame exceeds pixel budget: %dx%d", width, height)
		}
		if item.width <= 3840 && item.height <= 2160 && item.width*item.height <= 5_200_000 {
			if width != item.width || height != item.height {
				t.Fatalf("expected original size %dx%d, got %dx%d", item.width, item.height, width, height)
			}
		}
	}
}
