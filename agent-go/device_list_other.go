//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformDeviceList() ([]deviceListItem, error) {
	return nil, errors.New("当前系统暂不支持设备列表采集")
}
