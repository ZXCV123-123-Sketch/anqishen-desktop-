//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformSoftwareList() ([]softwareListItem, error) {
	return nil, errors.New("当前系统暂不支持软件列表采集")
}
