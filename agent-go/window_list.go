package main

type desktopWindowInfo struct {
	Handle      string `json:"handle"`
	Title       string `json:"title"`
	ProcessName string `json:"processName"`
	ProcessID   uint32 `json:"processId"`
	Foreground  bool   `json:"foreground"`
	Visible     bool   `json:"visible"`
	X           int32  `json:"x"`
	Y           int32  `json:"y"`
	Width       int32  `json:"width"`
	Height      int32  `json:"height"`
	Order       int    `json:"order"`
}

type windowListSnapshot struct {
	CapturedAt   string              `json:"capturedAt"`
	Platform     string              `json:"platform"`
	SessionLabel string              `json:"sessionLabel"`
	SessionID    uint32              `json:"sessionId"`
	Windows      []desktopWindowInfo `json:"windows"`
	Truncated    bool                `json:"truncated"`
}
