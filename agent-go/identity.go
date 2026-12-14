package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

func loadIdentity(dataDir string) (*identity, error) {
	data, err := os.ReadFile(filepath.Join(dataDir, "identity.json"))
	if err != nil && os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var id identity
	if err := json.Unmarshal(data, &id); err != nil {
		return nil, fmt.Errorf("读取 Agent 身份失败: %w", err)
	}
	if id.DeviceID == "" || id.AgentToken == "" {
		return nil, fmt.Errorf("Agent 身份文件缺少 deviceId 或 agentToken")
	}
	return &id, nil
}

func saveIdentity(dataDir string, id *identity) error {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(id, "", "  ")
	if err != nil {
		return err
	}
	path := filepath.Join(dataDir, "identity.json")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		return err
	}
	_ = os.Chmod(path, 0o600)
	return nil
}

func randomDeviceKey() string {
	buffer := make([]byte, 16)
	if _, err := rand.Read(buffer); err != nil {
		return fmt.Sprintf("device-%d", os.Getpid())
	}
	return hex.EncodeToString(buffer)
}

func runtimeOSName() string {
	switch runtime.GOOS {
	case "windows":
		return "Windows"
	case "darwin":
		return "macOS"
	default:
		return strings.ToUpper(runtime.GOOS[:1]) + runtime.GOOS[1:]
	}
}
