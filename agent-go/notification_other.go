//go:build !windows && !darwin

package main

import "errors"

func notifyInteractiveSession(title, message, priority string) (uint32, error) {
	return 0, errors.New("当前系统不支持交互提醒")
}

func showInteractiveNotification(title, message, priority string) error {
	return errors.New("当前系统不支持交互提醒")
}
