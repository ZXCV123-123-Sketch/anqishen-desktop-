//go:build linux

package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image/jpeg"
	"os"
	"os/exec"
)

func collectLinuxScreenFile(path string) error {
	commands := [][]string{
		{"gnome-screenshot", "-f", path},
		{"import", "-window", "root", path},
		{"grim", path},
		{"scrot", "-o", path},
	}
	var lastErr error
	for _, command := range commands {
		if _, err := exec.LookPath(command[0]); err != nil {
			lastErr = err
			continue
		}
		_ = os.Remove(path)
		if err := exec.Command(command[0], command[1:]...).Run(); err == nil {
			if info, statErr := os.Stat(path); statErr == nil && info.Size() > 0 {
				return nil
			}
		}
		lastErr = fmt.Errorf("%s 截图失败", command[0])
	}
	return fmt.Errorf("当前 Linux 桌面无法截图: %v", lastErr)
}

func collectPlatformScreenCapture() (screenCaptureSnapshot, error) {
	file, err := os.CreateTemp("", "anqishen-screen-*.jpg")
	if err != nil {
		return screenCaptureSnapshot{}, err
	}
	path := file.Name()
	file.Close()
	defer os.Remove(path)
	if err := collectLinuxScreenFile(path); err != nil {
		return screenCaptureSnapshot{}, err
	}
	content, err := os.ReadFile(path)
	if err != nil || len(content) == 0 {
		return screenCaptureSnapshot{}, fmt.Errorf("读取 Linux 屏幕截图失败")
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(content))
	if err != nil {
		return screenCaptureSnapshot{}, fmt.Errorf("解析 Linux 屏幕截图失败: %w", err)
	}
	return screenCaptureSnapshot{
		Format: "jpeg", Width: config.Width, Height: config.Height, SourceWidth: config.Width, SourceHeight: config.Height,
		ImageBase64: base64.StdEncoding.EncodeToString(content),
	}, nil
}
