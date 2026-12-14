//go:build darwin

package main

import "errors"

func performRemoteInput(event remoteInputEvent) error {
	return errors.New("macOS 远程鼠标键盘控制需要在员工电脑授予辅助功能权限")
}