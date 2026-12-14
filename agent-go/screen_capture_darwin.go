//go:build darwin

package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image/jpeg"
	"os"
	"os/exec"
)

func collectPlatformScreenCapture() (screenCaptureSnapshot, error) {
	file, err := os.CreateTemp("", "anqishen-screen-*.jpg")
	if err != nil {
		return screenCaptureSnapshot{}, err
	}
	path := file.Name()
	file.Close()
	defer os.Remove(path)
	if err := exec.Command("screencapture", "-x", "-t", "jpg", path).Run(); err != nil {
		return screenCaptureSnapshot{}, fmt.Errorf("截取 macOS 屏幕失败: %w", err)
	}
	content, err := os.ReadFile(path)
	if err != nil || len(content) == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("读取 macOS 屏幕截图失败")
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(content))
	if err != nil {
		return screenCaptureSnapshot{}, fmt.Errorf("解析 macOS 屏幕截图失败: %w", err)
	}
	return screenCaptureSnapshot{
		Format: "jpeg", Width: config.Width, Height: config.Height, SourceWidth: config.Width, SourceHeight: config.Height,
		ImageBase64: base64.StdEncoding.EncodeToString(content),
	}, nil
}
