//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformShareList() ([]shareListItem, error) {
	return nil, errors.New("当前系统暂不支持共享列表采集")
}
