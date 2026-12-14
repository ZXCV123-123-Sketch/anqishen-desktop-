package main

import (
	"runtime"
	"time"
)

type screenCaptureSnapshot struct {
	CapturedAt   string `json:"capturedAt"`
	Platform     string `json:"platform"`
	Format       string `json:"format"`
	Width        int    `json:"width"`
	Height       int    `json:"height"`
	SourceWidth  int    `json:"sourceWidth"`
	SourceHeight int    `json:"sourceHeight"`
	ImageBase64  string `json:"imageBase64"`
}

func collectScreenCaptureSnapshot() (screenCaptureSnapshot, error) {
	snapshot, err := collectPlatformScreenCapture()
	if err != nil {
		return screenCaptureSnapshot{}, err
	}
	snapshot.CapturedAt = time.Now().UTC().Format(time.RFC3339)
	snapshot.Platform = runtime.GOOS
	if snapshot.Format == "" {
		snapshot.Format = "jpeg"
	}
	if snapshot.SourceWidth <= 0 {
		snapshot.SourceWidth = snapshot.Width
	}
	if snapshot.SourceHeight <= 0 {
		snapshot.SourceHeight = snapshot.Height
	}
	return snapshot, nil
}
