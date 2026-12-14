//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformAccountList() ([]accountListItem, error) {
	return nil, errors.New("当前系统暂不支持账户列表采集")
}
