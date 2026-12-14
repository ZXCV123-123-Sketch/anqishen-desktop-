package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

type remoteInputEvent struct {
	Kind   string  `json:"kind"`
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Button string  `json:"button"`
	Text   string  `json:"text"`
	Key    string  `json:"key"`
}

func validateRemoteInputEvent(event remoteInputEvent) error {
	switch strings.ToLower(strings.TrimSpace(event.Kind)) {
	case "click", "text", "key":
		return nil
	default:
		return errors.New("不支持的远程输入类型")
	}
}

func executeRemoteInputEvent(event remoteInputEvent) error {
	if err := validateRemoteInputEvent(event); err != nil { return err }
	payload, err := json.Marshal(event)
	if err != nil { return err }
	encoded := base64.StdEncoding.EncodeToString(payload)
	output, err := launchProcessInActiveUserSessionCapture([]string{"remote-input-session", encoded}, 8*time.Second)
	if err != nil { return fmt.Errorf("%w %s", err, strings.TrimSpace(string(output))) }
	return nil
}