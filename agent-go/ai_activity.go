package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type activitySnapshot struct {
	AppName     string    `json:"appName"`
	ProcessName string    `json:"processName"`
	WindowTitle string    `json:"windowTitle"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type aiActivityContext struct {
	Tool       string
	Activity   string
	ObservedAt time.Time
}

var aiActivityPatterns = []struct {
	Tool    string
	Needles []string
}{
	{Tool: "ChatGPT", Needles: []string{"chatgpt", "chat.openai.com", "openai.com"}},
	{Tool: "Claude", Needles: []string{"claude", "anthropic"}},
	{Tool: "Gemini", Needles: []string{"gemini", "bard.google"}},
	{Tool: "DeepSeek", Needles: []string{"deepseek"}},
	{Tool: "豆包", Needles: []string{"豆包", "doubao.com"}},
	{Tool: "通义千问", Needles: []string{"通义千问", "千问", "qianwen", "tongyi.aliyun", "百炼", "bailian", "大模型服务平台", "model studio"}},
	{Tool: "Kimi", Needles: []string{"kimi.com", "moonshot", "kimi"}},
	{Tool: "文心一言", Needles: []string{"文心一言", "yiyan.baidu"}},
	{Tool: "腾讯元宝", Needles: []string{"腾讯元宝", "元宝网页版", "元宝-腾讯", "元宝—腾讯", "元宝–腾讯", "腾讯旗下全能AI助手", "yuanbao.tencent", "yuanbao"}},
	{Tool: "Mimo", Needles: []string{"mimo.com", "mimo.ai", "mimo"}},
	{Tool: "Microsoft Copilot", Needles: []string{"microsoft copilot", "copilot.microsoft"}},
	{Tool: "Perplexity", Needles: []string{"perplexity"}},
	{Tool: "Poe", Needles: []string{"poe.com"}},
	{Tool: "智谱清言", Needles: []string{"智谱清言", "chatglm", "zhipu"}},
	{Tool: "讯飞星火", Needles: []string{"讯飞星火", "sparkdesk", "xfyun"}},
	{Tool: "Cursor", Needles: []string{"cursor"}},
}

func activitySnapshotPath(dataDir string) string {
	return filepath.Join(dataDir, "current-activity.json")
}

func writeActivitySnapshot(dataDir string, sample activitySample) error {
	if strings.TrimSpace(dataDir) == "" {
		return nil
	}
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	payload, err := json.Marshal(activitySnapshot{
		AppName: sample.AppName, ProcessName: sample.ProcessName, WindowTitle: sample.WindowTitle,
		UpdatedAt: time.Now().UTC(),
	})
	if err != nil {
		return err
	}
	return os.WriteFile(activitySnapshotPath(dataDir), payload, 0o600)
}

func aiToolFromActivity(appName, processName, windowTitle string) string {
	haystack := strings.ToLower(strings.TrimSpace(appName + " " + processName + " " + windowTitle))
	for _, candidate := range aiActivityPatterns {
		for _, needle := range candidate.Needles {
			if strings.Contains(haystack, strings.ToLower(needle)) {
				return candidate.Tool
			}
		}
	}
	return ""
}

func currentAIContext(dataDir string) aiActivityContext {
	payload, err := os.ReadFile(activitySnapshotPath(dataDir))
	if err != nil {
		return aiActivityContext{}
	}
	var snapshot activitySnapshot
	if err := json.Unmarshal(payload, &snapshot); err != nil {
		return aiActivityContext{}
	}
	if snapshot.UpdatedAt.IsZero() || time.Since(snapshot.UpdatedAt) > 35*time.Second {
		return aiActivityContext{}
	}
	tool := aiToolFromActivity(snapshot.AppName, snapshot.ProcessName, snapshot.WindowTitle)
	if tool == "" {
		return aiActivityContext{}
	}
	return aiActivityContext{Tool: tool, Activity: snapshot.WindowTitle, ObservedAt: snapshot.UpdatedAt}
}
