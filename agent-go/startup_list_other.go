//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformStartupItems() ([]startupListItem, error) {
	return nil, errors.New("当前系统暂不支持启动项采集")
}
