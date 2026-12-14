//go:build !windows && !darwin

package main

import "errors"

func collectActivitySample() (activitySample, error) {
	return activitySample{}, errors.New("前台活动采集当前仅支持 Windows")
}

func ensureSessionActivityHelper(_ options) error {
	return nil
}

func acquireActivityHelperMutex() (func(), bool, error) {
	return func() {}, false, nil
}

func parentProcessExited(pid int) bool {
	return false
}
