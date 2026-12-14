//go:build !windows && !darwin && !linux

package main

import "errors"

func performRemoteInput(event remoteInputEvent) error {
	return errors.New("当前系统暂不支持远程鼠标键盘控制")
}