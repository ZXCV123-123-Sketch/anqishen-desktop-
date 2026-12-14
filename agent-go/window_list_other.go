//go:build !windows && !darwin

package main

import "errors"

func collectWindowListSnapshot() (windowListSnapshot, error) {
	return windowListSnapshot{}, errors.New("当前系统不支持窗口列表采集")
}
