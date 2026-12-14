//go:build !windows && !darwin

package main

import "errors"

func collectInventory(deviceID string) (inventoryPayload, error) {
	return inventoryPayload{}, errors.New("硬件采集当前仅支持 Windows")
}
