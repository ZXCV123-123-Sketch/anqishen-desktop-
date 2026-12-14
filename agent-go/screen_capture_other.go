//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformScreenCapture() (screenCaptureSnapshot, error) {
	return screenCaptureSnapshot{}, errors.New("当前系统暂不支持实时屏幕截图")
}