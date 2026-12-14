//go:build !windows && !darwin && !linux

package main

import "errors"

func collectPlatformScheduledTasks() ([]scheduledTaskItem, error) {
	return nil, errors.New("当前系统暂不支持计划任务采集")
}
