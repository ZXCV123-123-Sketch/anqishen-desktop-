package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/kardianos/service"
)

const agentVersion = "0.1.34-go"

type options struct {
	server        string
	enroll        string
	dataDir       string
	once          bool
	simulation    bool
	parentPID     int
	serviceWorker bool
}

type identity struct {
	DeviceID      string `json:"deviceId"`
	AgentToken    string `json:"agentToken"`
	DeviceKey     string `json:"deviceKey"`
	ServerURL     string `json:"serverUrl"`
	TokenIssuedAt string `json:"tokenIssuedAt,omitempty"`
}

type apiClient struct {
	baseURL string
	client  *http.Client
}

type registerResponse struct {
	DeviceID   string `json:"deviceId"`
	AgentToken string `json:"agentToken"`
}

type heartbeatPayload struct {
	DeviceID     string   `json:"deviceId"`
	Hostname     string   `json:"hostname"`
	IP           string   `json:"ip"`
	MAC          string   `json:"mac"`
	OS           string   `json:"os"`
	AgentVersion string   `json:"agentVersion"`
	LastBootAt   string   `json:"lastBootAt,omitempty"`
	Capabilities []string `json:"capabilities"`
	IdleSeconds  int      `json:"idleSeconds"`
	Active       bool     `json:"active"`
}

type inventoryPayload struct {
	DeviceID                   string   `json:"deviceId"`
	Hostname                   string   `json:"hostname"`
	OS                         string   `json:"os"`
	IP                         string   `json:"ip"`
	MAC                        string   `json:"mac"`
	Processor                  string   `json:"processor"`
	ProcessorCores             []string `json:"processorCores"`
	ProcessorPhysicalCores     int      `json:"processorPhysicalCores"`
	ProcessorLogicalProcessors int      `json:"processorLogicalProcessors"`
	Memory                     string   `json:"memory"`
	Storage                    string   `json:"storage"`
	Model                      string   `json:"model"`
	Manufacturer               string   `json:"manufacturer"`
	Motherboard                string   `json:"motherboard"`
	Graphics                   string   `json:"graphics"`
	NetworkType                string   `json:"networkType"`
	AudioDevices               []string `json:"audioDevices"`
	OpticalDrives              []string `json:"opticalDrives"`
	AuxiliaryDevices           []string `json:"auxiliaryDevices"`
	Architecture               string   `json:"architecture"`
	LastBootAt                 string   `json:"lastBootAt,omitempty"`
	AgentVersion               string   `json:"agentVersion"`
	Capabilities               []string `json:"capabilities"`
}

type activitySample struct {
	AppName     string `json:"appName"`
	ProcessName string `json:"processName"`
	WindowTitle string `json:"windowTitle"`
	IdleSeconds int    `json:"idleSeconds"`
	Active      bool   `json:"active"`
}

type activityPayload struct {
	DeviceID        string `json:"deviceId"`
	AppName         string `json:"appName"`
	ProcessName     string `json:"processName"`
	WindowTitle     string `json:"windowTitle"`
	StartedAt       string `json:"startedAt"`
	EndedAt         string `json:"endedAt"`
	DurationSeconds int    `json:"durationSeconds"`
	IdleSeconds     int    `json:"idleSeconds"`
	Active          bool   `json:"active"`
}

const maxFileTransferBytes = 1024 * 1024

type fileEntry struct {
	Name        string `json:"name"`
	Path        string `json:"path"`
	IsDirectory bool   `json:"isDirectory"`
	Size        int64  `json:"size"`
	ModifiedAt  string `json:"modifiedAt"`
}
type agentCommand struct {
	ID       string         `json:"id"`
	DeviceID string         `json:"deviceId"`
	Type     string         `json:"type"`
	Status   string         `json:"status"`
	Payload  map[string]any `json:"payload"`
}

type commandResult struct {
	Status       string         `json:"status"`
	Result       map[string]any `json:"result,omitempty"`
	ErrorMessage string         `json:"errorMessage,omitempty"`
}

type activityState struct {
	key       string
	sample    activitySample
	startedAt time.Time
	endedAt   time.Time
}

func main() {
	action := ""
	serviceMode := false
	activityHelperMode := false
	args := os.Args[1:]
	if len(args) > 0 && args[0] == "lock-session" {
		if err := lockCurrentWorkstation(); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(args) > 0 && args[0] == "notify-session" {
		notificationFlags := flag.NewFlagSet("notify-session", flag.ContinueOnError)
		var title string
		var message string
		var priority string
		notificationFlags.StringVar(&title, "title", "安企神管理端提醒", "")
		notificationFlags.StringVar(&message, "message", "", "")
		notificationFlags.StringVar(&priority, "priority", "normal", "")
		if err := notificationFlags.Parse(args[1:]); err != nil {
			log.Fatal(err)
		}
		if err := showInteractiveNotification(title, message, priority); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(args) > 0 && args[0] == "window-list-session" {
		snapshot, err := collectWindowListSnapshot()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if err := json.NewEncoder(os.Stdout).Encode(snapshot); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "startup-list-session" {
		snapshot, err := collectStartupListSnapshot()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if err := json.NewEncoder(os.Stdout).Encode(snapshot); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "remote-input-session" {
		if len(args) < 2 {
			log.Fatal("缺少远程输入数据")
		}
		payload, decodeErr := base64.StdEncoding.DecodeString(args[1])
		if decodeErr != nil {
			log.Fatal(decodeErr)
		}
		var event remoteInputEvent
		if decodeErr := json.Unmarshal(payload, &event); decodeErr != nil {
			log.Fatal(decodeErr)
		}
		if inputErr := performRemoteInput(event); inputErr != nil {
			log.Fatal(inputErr)
		}
		return
	}
	if len(args) > 0 && args[0] == "screen-capture-session" {
		snapshot, err := collectScreenCaptureSnapshot()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if err := json.NewEncoder(os.Stdout).Encode(snapshot); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "screen-capture-batch-session" {
		batchFlags := flag.NewFlagSet("screen-capture-batch-session", flag.ContinueOnError)
		var durationMs int
		batchFlags.IntVar(&durationMs, "duration-ms", 1000, "")
		var fps int
		batchFlags.IntVar(&fps, "fps", 15, "")
		if err := batchFlags.Parse(args[1:]); err != nil {
			log.Fatal(err)
		}
		if durationMs < 200 {
			durationMs = 200
		}
		if fps < 1 {
			fps = 1
		}
		if fps > 60 {
			fps = 60
		}
		if err := writeScreenCaptureBatch(durationMs, fps); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "activity-helper" {
		activityHelperMode = true
		args = args[1:]
	} else if len(args) > 0 && args[0] == "run-service" {
		serviceMode = true
		args = args[1:]
	} else if len(args) > 0 && args[0] == "service" {
		if len(args) < 2 {
			log.Fatal("用法: anqishen-agent service install|uninstall|start|stop [参数]")
		}
		action = args[1]
		args = args[2:]
	}

	opts, err := parseOptions(args)
	if err != nil {
		log.Fatal(err)
	}
	if opts.dataDir == "" {
		if action != "" || service.Interactive() == false {
			opts.dataDir = filepath.Join(os.Getenv("ProgramData"), "AnQiShenAgent")
		} else {
			home, _ := os.UserHomeDir()
			opts.dataDir = filepath.Join(home, ".anqishen-agent")
		}
	}

	if activityHelperMode {
		configureActivityHelperLogging(opts.dataDir)
		if err := runActivityHelper(context.Background(), opts); err != nil {
			log.Fatal(err)
		}
		return
	}

	configureLogging(opts.dataDir)

	if serviceMode {
		opts.serviceWorker = true
		log.Printf("service mode starting: server=%s dataDir=%s", opts.server, opts.dataDir)
		program := &agentProgram{opts: opts}
		config := &service.Config{
			Name:        "AnQiShenAgent",
			DisplayName: "安企神终端 Agent",
			Description: "安企神终端安全管理平台后台采集与远程指令服务",
		}
		svc, err := service.New(program, config)
		if err != nil {
			log.Fatal(err)
		}
		if err := svc.Run(); err != nil {
			log.Fatal(err)
		}
		return
	}

	if action != "" {
		if err := manageService(action, opts); err != nil {
			log.Fatal(err)
		}
		return
	}

	if err := runAgent(context.Background(), opts); err != nil {
		log.Fatal(err)
	}
}

func configureLogging(dataDir string) {
	configureLoggingFile(dataDir, "agent.log", service.Interactive())
}

func configureActivityHelperLogging(dataDir string) {
	configureLoggingFile(dataDir, "activity-helper.log", false)
}

func configureLoggingFile(dataDir, fileName string, includeStderr bool) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		log.Printf("create data directory failed: %v", err)
		return
	}
	logPath := filepath.Join(dataDir, fileName)
	if info, err := os.Stat(logPath); err == nil && info.Size() > 5*1024*1024 {
		_ = os.Rename(logPath, logPath+".1")
	}
	file, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		log.Printf("open log file failed: %v", err)
		return
	}
	if includeStderr {
		log.SetOutput(io.MultiWriter(os.Stderr, file))
	} else {
		log.SetOutput(file)
	}
	log.SetFlags(log.LstdFlags | log.Lmicroseconds)
}

func parseOptions(args []string) (options, error) {
	var opts options
	fs := flag.NewFlagSet("anqishen-agent", flag.ContinueOnError)
	fs.StringVar(&opts.server, "server", envOr("AQS_SERVER", "http://127.0.0.1:8787"), "管理端地址")
	fs.StringVar(&opts.enroll, "enroll", os.Getenv("AQS_ENROLL_TOKEN"), "一次性接入令牌")
	fs.StringVar(&opts.dataDir, "data-dir", os.Getenv("AQS_DATA_DIR"), "身份数据目录")
	fs.BoolVar(&opts.once, "once", false, "只执行一次采集后退出")
	fs.BoolVar(&opts.simulation, "command-simulation", false, "模拟执行远程指令")
	fs.IntVar(&opts.parentPID, "parent-pid", 0, "活动采集助手所属的服务进程")
	if err := fs.Parse(args); err != nil {
		return opts, err
	}
	opts.server = strings.TrimRight(opts.server, "/")
	return opts, nil
}

type agentProgram struct {
	opts   options
	cancel context.CancelFunc
}

func (p *agentProgram) Start(service.Service) error {
	ctx, cancel := context.WithCancel(context.Background())
	p.cancel = cancel
	go func() {
		runAgentUntilStopped(ctx, p.opts, 15*time.Second)
	}()
	return nil
}

func (p *agentProgram) Stop(service.Service) error {
	if p.cancel != nil {
		p.cancel()
	}
	return nil
}

func runAgentUntilStopped(ctx context.Context, opts options, retryDelay time.Duration) {
	for {
		err := runAgent(ctx, opts)
		if ctx.Err() != nil || err == nil {
			return
		}
		log.Printf("agent disconnected: %v; reconnecting in %s", err, retryDelay)
		timer := time.NewTimer(retryDelay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func manageService(action string, opts options) error {
	switch action {
	case "install", "uninstall", "start", "stop":
	default:
		return fmt.Errorf("不支持的服务操作: %s", action)
	}
	program := &agentProgram{opts: opts}
	arguments := []string{"run-service", "--server", opts.server, "--data-dir", opts.dataDir}
	if opts.enroll != "" {
		arguments = append(arguments, "--enroll", opts.enroll)
	}
	config := &service.Config{
		Name:        "AnQiShenAgent",
		DisplayName: "安企神终端 Agent",
		Description: "安企神终端安全管理平台后台采集与远程指令服务",
		Arguments:   arguments,
	}
	svc, err := service.New(program, config)
	if err != nil {
		return err
	}
	if action == "install" {
		if err := os.MkdirAll(opts.dataDir, 0o700); err != nil {
			return err
		}
	}
	return service.Control(svc, action)
}

func runActivityHelper(ctx context.Context, opts options) error {
	release, alreadyRunning, err := acquireActivityHelperMutex()
	if err != nil {
		return err
	}
	if alreadyRunning {
		log.Printf("activity helper already running in this session")
		return nil
	}
	defer release()

	id, err := loadIdentity(opts.dataDir)
	if err != nil {
		return err
	}
	if id == nil {
		return errors.New("活动采集助手缺少 Agent 身份")
	}
	client := &apiClient{baseURL: opts.server, client: &http.Client{Timeout: 45 * time.Second}}
	log.Printf("activity helper started: session-device=%s server=%s", id.DeviceID, opts.server)

	var state *activityState
	handleSample := func(sample activitySample, sendHeartbeatNow bool) {
		if err := writeActivitySnapshot(opts.dataDir, sample); err != nil {
			log.Printf("activity snapshot failed: %v", err)
		}
		if sendHeartbeatNow {
			if err := sendHeartbeat(ctx, client, id, &sample); err != nil {
				log.Printf("activity heartbeat failed: %v", err)
			}
		}
		now := time.Now()
		key := activityKey(sample)
		if state == nil {
			state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
			return
		}
		if state.key == key {
			state.endedAt = now
			state.sample = sample
			if now.Sub(state.startedAt) >= time.Minute {
				if err := sendActivity(ctx, client, id, *state); err != nil {
					log.Printf("activity failed: %v", err)
				}
				state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
			}
			return
		}
		if err := sendActivity(ctx, client, id, *state); err != nil {
			log.Printf("activity failed: %v", err)
		}
		state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
	}

	initial, err := collectActivitySample()
	if err != nil {
		return err
	}
	handleSample(initial, true)

	activityTicker := time.NewTicker(10 * time.Second)
	heartbeatTicker := time.NewTicker(30 * time.Second)
	defer activityTicker.Stop()
	defer heartbeatTicker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-activityTicker.C:
			if parentProcessExited(opts.parentPID) {
				log.Printf("parent service exited; activity helper stopping")
				return nil
			}
			sample, sampleErr := collectActivitySample()
			if sampleErr != nil {
				log.Printf("activity sample failed: %v", sampleErr)
				continue
			}
			handleSample(sample, false)
		case <-heartbeatTicker.C:
			if parentProcessExited(opts.parentPID) {
				log.Printf("parent service exited; activity helper stopping")
				return nil
			}
			sample, sampleErr := collectActivitySample()
			if sampleErr != nil {
				log.Printf("heartbeat sample failed: %v", sampleErr)
				continue
			}
			handleSample(sample, true)
		}
	}
}
func runAgent(ctx context.Context, opts options) error {
	id, err := loadIdentity(opts.dataDir)
	if err != nil {
		return err
	}
	client := &apiClient{baseURL: opts.server, client: &http.Client{Timeout: 45 * time.Second}}
	if id == nil {
		if opts.enroll == "" {
			return errors.New("缺少 Agent 身份，请提供 --enroll 一次性令牌")
		}
		id, err = registerAgent(ctx, client, opts)
		if err != nil {
			return err
		}
	}
	if id.ServerURL == "" {
		id.ServerURL = opts.server
	}
	if id.TokenIssuedAt == "" {
		id.TokenIssuedAt = time.Now().UTC().Format(time.RFC3339)
		if err := saveIdentity(opts.dataDir, id); err != nil {
			log.Printf("token issue time save failed: %v", err)
		}
	}
	startLocalIdentityServer(ctx, id)

	lastActivityHelperStart := time.Time{}
	ensureActivityHelper := func() {
		if !opts.serviceWorker || time.Since(lastActivityHelperStart) < 45*time.Second {
			return
		}
		if err := ensureSessionActivityHelper(opts); err != nil {
			log.Printf("activity helper start failed: %v", err)
			return
		}
		lastActivityHelperStart = time.Now()
	}
	ensureActivityHelper()
	appCooldowns := map[string]time.Time{}
	printCooldowns := map[string]time.Time{}
	fileAuditState := &fileAuditState{}
	usbFileAuditState := &usbFileAuditState{}

	runCycle := func() error {
		if !opts.serviceWorker {
			if err := sendHeartbeat(ctx, client, id, nil); err != nil {
				return err
			}
		}
		if err := sendInventory(ctx, client, id); err != nil {
			return err
		}
		if err := pollAndExecuteCommand(ctx, client, id, opts.dataDir, opts.simulation); err != nil {
			return err
		}
		if err := enforceAppPolicy(ctx, client, id, opts.dataDir, appCooldowns); err != nil {
			log.Printf("app policy enforcement failed: %v", err)
		}
		if err := applyCurrentWebsitePolicy(opts.dataDir); err != nil {
			log.Printf("website policy enforcement failed: %v", err)
		}
		if err := enforcePrintPolicy(ctx, client, id, opts.dataDir, printCooldowns); err != nil {
			log.Printf("print policy enforcement failed: %v", err)
		}
		if err := enforceFileAudit(ctx, client, id, opts.dataDir, fileAuditState); err != nil {
			log.Printf("file audit failed: %v", err)
		}
		if err := enforceUSBFileAudit(ctx, client, id, opts.dataDir, usbFileAuditState); err != nil {
			log.Printf("USB file audit failed: %v", err)
		}
		return nil
	}
	if err := runCycle(); err != nil {
		return err
	}
	seenUSB := map[string]usbDriveInfo{}
	reportUSBChanges := func() {
		drives, driveErr := collectUSBDrives()
		if driveErr != nil {
			log.Printf("usb detection failed: %v", driveErr)
			return
		}
		mode, _ := currentUSBMode(opts.dataDir)
		current := map[string]usbDriveInfo{}
		events := make([]policyEventPayload, 0)
		for _, drive := range drives {
			key := drive.Letter + "|" + drive.Serial
			current[key] = drive
			if _, exists := seenUSB[key]; !exists {
				events = append(events, policyEventPayload{RuleType: "usb", EventType: "inserted", Action: mode, Target: drive.Letter + " " + drive.Label, Detail: map[string]any{"serial": drive.Serial}})
			}
		}
		for key, drive := range seenUSB {
			if _, exists := current[key]; !exists {
				events = append(events, policyEventPayload{RuleType: "usb", EventType: "removed", Action: mode, Target: drive.Letter + " " + drive.Label, Detail: map[string]any{"serial": drive.Serial}})
			}
		}
		seenUSB = current
		if err := sendPolicyEvents(ctx, client, id, events); err != nil {
			log.Printf("usb policy events failed: %v", err)
		}
	}
	reportUSBChanges()
	log.Printf("online, version=%s server=%s", agentVersion, opts.server)
	if opts.once {
		sample, sampleErr := collectActivitySample()
		if sampleErr == nil {
			return sendActivity(ctx, client, id, activityState{key: activityKey(sample), sample: sample, startedAt: time.Now().Add(-time.Second), endedAt: time.Now()})
		}
		return nil
	}

	commandTrigger := make(chan struct{}, 1)
	go runCommandWebSocket(ctx, client, id, commandTrigger)
	commandTicker := time.NewTicker(10 * time.Second)
	tokenTicker := time.NewTicker(6 * time.Hour)
	activityTicker := time.NewTicker(10 * time.Second)
	heartbeatTicker := time.NewTicker(30 * time.Second)
	inventoryTicker := time.NewTicker(5 * time.Minute)
	usbTicker := time.NewTicker(15 * time.Second)
	appTicker := time.NewTicker(5 * time.Second)
	printTicker := time.NewTicker(5 * time.Second)
	fileAuditTicker := time.NewTicker(fileAuditInterval())
	defer commandTicker.Stop()
	defer tokenTicker.Stop()
	defer activityTicker.Stop()
	defer heartbeatTicker.Stop()
	defer inventoryTicker.Stop()
	defer usbTicker.Stop()
	defer appTicker.Stop()
	defer printTicker.Stop()
	defer fileAuditTicker.Stop()

	var state *activityState
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-heartbeatTicker.C:
			if opts.serviceWorker {
				ensureActivityHelper()
			} else if err := sendHeartbeat(ctx, client, id, lastActivitySample(state)); err != nil {
				log.Printf("heartbeat failed: %v", err)
			}
		case <-inventoryTicker.C:
			if err := sendInventory(ctx, client, id); err != nil {
				log.Printf("inventory failed: %v", err)
			}
		case <-usbTicker.C:
			reportUSBChanges()
		case <-appTicker.C:
			if err := enforceAppPolicy(ctx, client, id, opts.dataDir, appCooldowns); err != nil {
				log.Printf("app policy enforcement failed: %v", err)
			}
		case <-printTicker.C:
			if err := enforcePrintPolicy(ctx, client, id, opts.dataDir, printCooldowns); err != nil {
				log.Printf("print policy enforcement failed: %v", err)
			}
		case <-fileAuditTicker.C:
			if err := enforceFileAudit(ctx, client, id, opts.dataDir, fileAuditState); err != nil {
				log.Printf("file audit failed: %v", err)
			}
			if err := enforceUSBFileAudit(ctx, client, id, opts.dataDir, usbFileAuditState); err != nil {
				log.Printf("USB file audit failed: %v", err)
			}
		case <-tokenTicker.C:
			if tokenRotationDue(id) {
				if result, rotateErr := rotateAgentIdentity(ctx, client, id, opts.dataDir); rotateErr != nil {
					log.Printf("automatic token rotation failed: %v", rotateErr)
				} else {
					log.Printf("automatic token rotation completed: %v", result.Result)
				}
			}
		case <-commandTrigger:
			if err := pollAndExecuteCommand(ctx, client, id, opts.dataDir, opts.simulation); err != nil {
				log.Printf("command push handling failed: %v", err)
			}
		case <-commandTicker.C:
			if err := pollAndExecuteCommand(ctx, client, id, opts.dataDir, opts.simulation); err != nil {
				log.Printf("command poll failed: %v", err)
			}
		case <-activityTicker.C:
			if opts.serviceWorker {
				continue
			}
			sample, sampleErr := collectActivitySample()
			if sampleErr != nil {
				log.Printf("activity sample failed: %v", sampleErr)
				continue
			}
			now := time.Now()
			key := activityKey(sample)
			if state == nil {
				state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
				continue
			}
			if state.key == key {
				state.endedAt = now
				state.sample = sample
				if now.Sub(state.startedAt) >= time.Minute {
					if err := sendActivity(ctx, client, id, *state); err != nil {
						log.Printf("activity failed: %v", err)
					}
					state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
				}
			} else {
				if err := sendActivity(ctx, client, id, *state); err != nil {
					log.Printf("activity failed: %v", err)
				}
				state = &activityState{key: key, sample: sample, startedAt: now, endedAt: now}
			}
		}
	}
}

var identityServerOnce sync.Once

func isAllowedLocalOrigin(origin, serverURL string) bool {
	if origin == "" || origin == "null" {
		return true
	}
	if serverURL != "" && strings.TrimRight(origin, "/") == strings.TrimRight(serverURL, "/") {
		return true
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" {
		return false
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return false
	}
	host := parsed.Hostname()
	if host == "localhost" || host == "::1" {
		return true
	}
	if ip := net.ParseIP(host); ip != nil {
		return ip.IsLoopback() || ip.IsPrivate()
	}
	return strings.HasSuffix(strings.ToLower(host), ".local")
}

func startLocalIdentityServer(ctx context.Context, id *identity) {
	identityServerOnce.Do(func() {
		serveLocalIdentity(ctx, id)
	})
}

func serveLocalIdentity(ctx context.Context, id *identity) {
	mux := http.NewServeMux()
	mux.HandleFunc("/identity", func(response http.ResponseWriter, request *http.Request) {
		origin := request.Header.Get("Origin")
		if origin != "" {
			if !isAllowedLocalOrigin(origin, id.ServerURL) {
				http.Error(response, "origin not allowed", http.StatusForbidden)
				return
			}
			response.Header().Set("Access-Control-Allow-Origin", origin)
			response.Header().Add("Vary", "Origin")
		}
		response.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		response.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		response.Header().Set("Cache-Control", "no-store")
		if request.Method == http.MethodOptions {
			response.WriteHeader(http.StatusNoContent)
			return
		}
		if request.Method != http.MethodGet {
			http.Error(response, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		hostname, _ := os.Hostname()
		response.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(response).Encode(map[string]any{
			"deviceId":     id.DeviceID,
			"hostname":     hostname,
			"agentVersion": agentVersion,
			"serverUrl":    id.ServerURL,
		})
	})
	listener, err := net.Listen("tcp", "127.0.0.1:17688")
	if err != nil {
		log.Printf("local identity endpoint disabled: %v", err)
		return
	}
	server := &http.Server{Handler: mux}
	go func() {
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Printf("local identity endpoint stopped: %v", err)
		}
	}()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownCtx)
	}()
	log.Printf("local identity endpoint listening on http://127.0.0.1:17688/identity")
}

func lastActivitySample(state *activityState) *activitySample {
	if state == nil {
		return nil
	}
	sample := state.sample
	return &sample
}

func registerAgent(ctx context.Context, client *apiClient, opts options) (*identity, error) {
	hostname, _ := os.Hostname()
	ip, mac := networkIdentity()
	var response struct {
		Data registerResponse `json:"data"`
	}
	deviceKey := randomDeviceKey()
	payload := map[string]any{
		"enrollmentToken": opts.enroll,
		"deviceKey":       deviceKey,
		"hostname":        hostname,
		"ip":              ip,
		"mac":             mac,
		"os":              runtimeOSName(),
		"agentVersion":    agentVersion,
	}
	if err := client.post(ctx, "/api/agent/register", payload, "", &response); err != nil {
		return nil, err
	}
	id := &identity{DeviceID: response.Data.DeviceID, AgentToken: response.Data.AgentToken, DeviceKey: deviceKey, ServerURL: opts.server}
	if err := saveIdentity(opts.dataDir, id); err != nil {
		return nil, err
	}
	log.Printf("registered device %s", id.DeviceID)
	return id, nil
}

func sendHeartbeat(ctx context.Context, client *apiClient, id *identity, sample *activitySample) error {
	hostname, _ := os.Hostname()
	ip, mac := networkIdentity()
	payload := heartbeatPayload{
		DeviceID: id.DeviceID, Hostname: hostname, IP: ip, MAC: mac,
		OS: runtimeOSName(), AgentVersion: agentVersion, Capabilities: platformCapabilities(),
	}
	if sample != nil {
		payload.IdleSeconds = sample.IdleSeconds
		payload.Active = sample.Active
	} else {
		payload.Active = false
	}
	return client.post(ctx, "/api/agent/heartbeat", payload, id.AgentToken, nil)
}

func sendInventory(ctx context.Context, client *apiClient, id *identity) error {
	inventory, err := collectInventory(id.DeviceID)
	if err != nil {
		return err
	}
	inventory.Capabilities = platformCapabilities()
	return client.post(ctx, "/api/agent/inventory", inventory, id.AgentToken, nil)
}

func sendActivity(ctx context.Context, client *apiClient, id *identity, state activityState) error {
	endedAt := state.endedAt
	if endedAt.IsZero() {
		endedAt = time.Now()
	}
	duration := int(endedAt.Sub(state.startedAt).Round(time.Second).Seconds())
	if duration < 1 {
		duration = 1
	}
	payload := activityPayload{
		DeviceID: id.DeviceID, AppName: state.sample.AppName, ProcessName: state.sample.ProcessName,
		WindowTitle: state.sample.WindowTitle, StartedAt: state.startedAt.UTC().Format(time.RFC3339),
		EndedAt: endedAt.UTC().Format(time.RFC3339), DurationSeconds: duration,
		IdleSeconds: state.sample.IdleSeconds, Active: state.sample.Active,
	}
	return client.post(ctx, "/api/agent/activity", payload, id.AgentToken, nil)
}

func commandWebSocketURL(serverURL, deviceID string) string {
	base := strings.TrimRight(serverURL, "/")
	if strings.HasPrefix(base, "https://") {
		base = "wss://" + strings.TrimPrefix(base, "https://")
	} else {
		base = "ws://" + strings.TrimPrefix(base, "http://")
	}
	return base + "/agent-ws?deviceId=" + url.QueryEscape(deviceID)
}

var screenStreamWriteMu sync.Mutex

func screenFramePayload(streamID string, snapshot screenCaptureSnapshot) map[string]any {
	return map[string]any{
		"type": "screen-frame", "streamId": streamID, "capturedAt": snapshot.CapturedAt,
		"format": snapshot.Format, "width": snapshot.Width, "height": snapshot.Height,
		"sourceWidth": snapshot.SourceWidth, "sourceHeight": snapshot.SourceHeight,
		"imageBase64": snapshot.ImageBase64,
	}
}

func runScreenStream(ctx context.Context, conn *websocket.Conn, streamID string, fps int) {
	if fps < 1 {
		fps = 1
	}
	if fps > 60 {
		fps = 60
	}
	if strings.HasPrefix(streamID, "screen-recording:") {
		runBatchedScreenStream(ctx, conn, streamID, fps, 1000, 8*time.Second)
		return
	}
	runBatchedScreenStream(ctx, conn, streamID, fps, 250, 5*time.Second)
}

func runBatchedScreenStream(ctx context.Context, conn *websocket.Conn, streamID string, fps int, batchDurationMs int, processTimeout time.Duration) {
	for ctx.Err() == nil {
		if service.Interactive() {
			if err := streamLocalCaptureBatch(ctx, conn, streamID, fps, batchDurationMs); err != nil {
				writeScreenStreamError(conn, streamID, err.Error())
				sleepWithContext(ctx, time.Second)
			}
			continue
		}
		output, err := launchProcessInActiveUserSessionCapture(
			[]string{"screen-capture-batch-session", "--duration-ms", strconv.Itoa(batchDurationMs), "--fps", strconv.Itoa(fps)},
			processTimeout,
		)
		if err != nil {
			writeScreenStreamError(conn, streamID, err.Error())
			sleepWithContext(ctx, time.Second)
			continue
		}
		if err := writeScreenCaptureBatchOutput(conn, streamID, output); err != nil {
			return
		}
	}
}
func streamLocalCaptureBatch(ctx context.Context, conn *websocket.Conn, streamID string, fps int, durationMs int) error {
	interval := time.Second / time.Duration(fps)
	deadline := time.Now().Add(time.Duration(durationMs) * time.Millisecond)
	for time.Now().Before(deadline) {
		if ctx.Err() != nil {
			return nil
		}
		startedAt := time.Now()
		snapshot, err := collectScreenCaptureSnapshot()
		if err != nil {
			return err
		}
		if err := writeScreenCaptureFrame(conn, streamID, snapshot); err != nil {
			return err
		}
		if wait := interval - time.Since(startedAt); wait > 0 {
			if !sleepWithContext(ctx, wait) {
				return nil
			}
		}
	}
	return nil
}

func writeScreenCaptureBatchOutput(conn *websocket.Conn, streamID string, output []byte) error {
	decoder := json.NewDecoder(bytes.NewReader(output))
	for {
		var snapshot screenCaptureSnapshot
		if err := decoder.Decode(&snapshot); err != nil {
			if err == io.EOF {
				return nil
			}
			return err
		}
		if err := writeScreenCaptureFrame(conn, streamID, snapshot); err != nil {
			return err
		}
	}
}

func writeScreenCaptureFrame(conn *websocket.Conn, streamID string, snapshot screenCaptureSnapshot) error {
	screenStreamWriteMu.Lock()
	defer screenStreamWriteMu.Unlock()
	_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
	return conn.WriteJSON(screenFramePayload(streamID, snapshot))
}

func writeScreenStreamError(conn *websocket.Conn, streamID string, message string) {
	screenStreamWriteMu.Lock()
	defer screenStreamWriteMu.Unlock()
	_ = conn.WriteJSON(map[string]any{
		"type": "screen-stream-error", "streamId": streamID,
		"message": message, "capturedAt": time.Now().UTC().Format(time.RFC3339),
	})
}

func sleepWithContext(ctx context.Context, duration time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(duration):
		return true
	}
}

func writeScreenCaptureBatch(durationMs int, fps int) error {
	interval := time.Second / time.Duration(fps)
	deadline := time.Now().Add(time.Duration(durationMs) * time.Millisecond)
	encoder := json.NewEncoder(os.Stdout)
	for time.Now().Before(deadline) {
		startedAt := time.Now()
		snapshot, err := collectScreenCaptureSnapshot()
		if err != nil {
			return err
		}
		if err := encoder.Encode(snapshot); err != nil {
			return err
		}
		if wait := interval - time.Since(startedAt); wait > 0 {
			time.Sleep(wait)
		}
	}
	return nil
}

func runCommandWebSocket(ctx context.Context, client *apiClient, id *identity, trigger chan<- struct{}) {
	backoff := time.Second
	for ctx.Err() == nil {
		endpoint := commandWebSocketURL(client.baseURL, id.DeviceID)
		header := http.Header{}
		header.Set("Authorization", "Bearer "+id.AgentToken)
		conn, _, err := websocket.DefaultDialer.DialContext(ctx, endpoint, header)
		if err != nil {
			log.Printf("websocket connect failed: %v", err)
			select {
			case <-ctx.Done():
				return
			case <-time.After(backoff):
			}
			if backoff < 30*time.Second {
				backoff *= 2
			}
			continue
		}
		backoff = time.Second
		log.Printf("command websocket connected: %s", endpoint)
		_ = conn.SetReadDeadline(time.Now().Add(75 * time.Second))
		conn.SetPongHandler(func(string) error {
			return conn.SetReadDeadline(time.Now().Add(75 * time.Second))
		})
		var screenCancel context.CancelFunc
		var screenStreamID string
		var screenFPS int
		stopScreenStream := func() {
			if screenCancel != nil {
				screenCancel()
				screenCancel = nil
			}
			screenStreamID = ""
			screenFPS = 0
		}
		for ctx.Err() == nil {
			_, message, readErr := conn.ReadMessage()
			if readErr != nil {
				log.Printf("command websocket disconnected: %v", readErr)
				break
			}
			var event struct {
				Type     string          `json:"type"`
				StreamID string          `json:"streamId"`
				FPS      int             `json:"fps"`
				Input    json.RawMessage `json:"input"`
			}
			if json.Unmarshal(message, &event) != nil {
				continue
			}
			switch event.Type {
			case "command":
				select {
				case trigger <- struct{}{}:
				default:
				}
			case "screen-stream-start":
				if screenCancel != nil && event.StreamID == screenStreamID && event.FPS == screenFPS {
					continue
				}
				stopScreenStream()
				streamContext, cancel := context.WithCancel(ctx)
				screenCancel = cancel
				screenStreamID = event.StreamID
				screenFPS = event.FPS
				go runScreenStream(streamContext, conn, event.StreamID, event.FPS)
			case "screen-stream-stop":
				stopScreenStream()
			case "remote-input":
				var input remoteInputEvent
				if json.Unmarshal(event.Input, &input) == nil {
					go func(value remoteInputEvent) { _ = executeRemoteInputEvent(value) }(input)
				}
			}
		}
		stopScreenStream()
		_ = conn.Close()
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
	}
}

func rotateAgentIdentity(ctx context.Context, client *apiClient, id *identity, dataDir string) (commandResult, error) {
	var response struct {
		Data struct {
			AgentToken string `json:"agentToken"`
			RotatedAt  string `json:"rotatedAt"`
		} `json:"data"`
	}
	if err := client.post(ctx, "/api/agent/token/rotate", map[string]string{"deviceId": id.DeviceID}, id.AgentToken, &response); err != nil {
		return commandResult{}, err
	}
	if response.Data.AgentToken == "" {
		return commandResult{}, errors.New("服务端未返回新的 Agent Token")
	}
	id.AgentToken = response.Data.AgentToken
	id.TokenIssuedAt = response.Data.RotatedAt
	if err := saveIdentity(dataDir, id); err != nil {
		return commandResult{}, fmt.Errorf("保存新 Token 失败: %w", err)
	}
	return commandResult{Status: "success", Result: map[string]any{"rotated": true, "rotatedAt": id.TokenIssuedAt}}, nil
}

func applyPolicySync(dataDir string, payload map[string]any) (commandResult, error) {
	directory := filepath.Join(dataDir, "policies")
	if err := os.MkdirAll(directory, 0o755); err != nil {
		return commandResult{}, err
	}
	data, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return commandResult{}, err
	}
	target := filepath.Join(directory, "effective-policies.json")
	temporary := target + ".tmp"
	if err := os.WriteFile(temporary, data, 0o600); err != nil {
		return commandResult{}, err
	}
	_ = os.Remove(target)
	if err := os.Rename(temporary, target); err != nil {
		return commandResult{}, err
	}
	policies, _ := payload["policies"].([]any)
	usbMode := effectiveUSBMode(payload)
	appRule := effectiveAppRule(payload)
	websiteRule := effectiveWebsiteRule(payload)
	printRule := effectivePrintRule(payload)
	fileAuditRule := effectiveFileAuditRule(payload)
	if err := applyUSBPolicy(usbMode); err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("应用 U 盘策略失败: %v", err)}, nil
	}
	if err := applyWebsitePolicy(websiteRule); err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("应用网站策略失败: %v", err)}, nil
	}
	return commandResult{Status: "success", Result: map[string]any{
		"policyCount": len(policies), "path": target, "usbMode": usbMode, "usbEnforcement": usbEnforcementEnabled(),
		"appMode": appRule.Mode, "appRuleCount": len(appRule.Patterns), "appEnforcement": appEnforcementEnabled(),
		"websiteMode": websiteRule.Mode, "websiteRuleCount": len(websiteRule.Domains), "websiteEnforcement": websiteEnforcementEnabled(),
		"printMode": printRule.Mode, "printEnforcement": printEnforcementEnabled(),
		"fileAudit": fileAuditRule.Enabled,
	}}, nil
}

func tokenRotationDue(id *identity) bool {
	if id == nil || id.TokenIssuedAt == "" {
		return true
	}
	issuedAt, err := time.Parse(time.RFC3339, id.TokenIssuedAt)
	if err != nil {
		return true
	}
	return time.Since(issuedAt) >= 7*24*time.Hour
}

func downloadUpgradePackage(ctx context.Context, client *apiClient, id *identity, packageURL string) ([]byte, error) {
	separator := "?"
	if strings.Contains(packageURL, "?") {
		separator = "&"
	}
	endpoint := strings.TrimRight(client.baseURL, "/") + packageURL + separator + "deviceId=" + url.QueryEscape(id.DeviceID)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+id.AgentToken)
	response, err := client.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("下载升级包失败: HTTP %d", response.StatusCode)
	}
	return io.ReadAll(io.LimitReader(response.Body, 64*1024*1024))
}

func extractUpdateZip(zipPath, destination string) error {
	reader, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer reader.Close()
	if err := os.MkdirAll(destination, 0o755); err != nil {
		return err
	}
	for _, entry := range reader.File {
		cleanName := filepath.Clean(entry.Name)
		if cleanName == "." || strings.HasPrefix(cleanName, "..") || filepath.IsAbs(cleanName) {
			continue
		}
		target := filepath.Join(destination, cleanName)
		if entry.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		source, err := entry.Open()
		if err != nil {
			return err
		}
		output, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			source.Close()
			return err
		}
		_, copyErr := io.Copy(output, source)
		output.Close()
		source.Close()
		if copyErr != nil {
			return copyErr
		}
	}
	return nil
}

func buildAgentUpdateScript(newExecutable, targetExecutable, scriptPath string) string {
	quote := func(value string) string { return "'" + strings.ReplaceAll(value, "'", "''") + "'" }
	return "$ErrorActionPreference = \"Stop\"\r\n" +
		"Start-Sleep -Seconds 3\r\n" +
		"$service = Get-Service -Name AnQiShenAgent -ErrorAction SilentlyContinue\r\n" +
		"if ($service) { Stop-Service -Name AnQiShenAgent -Force -ErrorAction SilentlyContinue; for ($i=0; $i -lt 30; $i++) { if ((Get-Service AnQiShenAgent).Status -eq Stopped) { break }; Start-Sleep -Seconds 1 } }\r\n" +
		"Copy-Item -LiteralPath " + quote(newExecutable) + " -Destination " + quote(targetExecutable) + " -Force\r\n" +
		"if ($service) { Start-Service -Name AnQiShenAgent }\r\n" +
		"[System.IO.File]::Delete(" + quote(scriptPath) + ")\r\n"
}

func scheduleAgentUpgrade(ctx context.Context, client *apiClient, id *identity, dataDir string, payload map[string]any) (commandResult, error) {
	if runtime.GOOS != "windows" {
		return commandResult{Status: "failed", ErrorMessage: "自动升级当前仅支持 Windows"}, nil
	}
	version := strings.TrimSpace(fmt.Sprint(payload["version"]))
	expectedSHA := strings.ToUpper(strings.TrimSpace(fmt.Sprint(payload["sha256"])))
	packageURL := strings.TrimSpace(fmt.Sprint(payload["packageUrl"]))
	if version == "" || expectedSHA == "" || packageURL == "" {
		return commandResult{Status: "failed", ErrorMessage: "升级参数不完整"}, nil
	}
	archive, err := downloadUpgradePackage(ctx, client, id, packageURL)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	actualSHA := strings.ToUpper(fmt.Sprintf("%x", sha256.Sum256(archive)))
	if actualSHA != expectedSHA {
		return commandResult{Status: "failed", ErrorMessage: "升级包 SHA-256 校验失败"}, nil
	}
	updateRoot := filepath.Join(dataDir, "updates", version)
	_ = os.RemoveAll(updateRoot)
	if err := os.MkdirAll(updateRoot, 0o755); err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	zipPath := filepath.Join(updateRoot, "agent-update.zip")
	if err := os.WriteFile(zipPath, archive, 0o600); err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	if err := extractUpdateZip(zipPath, updateRoot); err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("解压升级包失败: %v", err)}, nil
	}
	newExecutable := filepath.Join(updateRoot, "anqishen-agent.exe")
	if _, err := os.Stat(newExecutable); err != nil {
		return commandResult{Status: "failed", ErrorMessage: "升级包中缺少 anqishen-agent.exe"}, nil
	}
	targetExecutable, err := os.Executable()
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	scriptPath := filepath.Join(updateRoot, "apply-update.ps1")
	script := buildAgentUpdateScript(newExecutable, targetExecutable, scriptPath)
	if err := os.WriteFile(scriptPath, []byte(script), 0o600); err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	command := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath)
	if err := command.Start(); err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}, nil
	}
	_ = command.Process.Release()
	return commandResult{Status: "success", Result: map[string]any{"scheduled": true, "version": version, "sha256Verified": true}}, nil
}

func pollAndExecuteCommand(ctx context.Context, client *apiClient, id *identity, dataDir string, simulation bool) error {
	var response struct {
		Data struct {
			Command *agentCommand `json:"command"`
		} `json:"data"`
	}
	if err := client.post(ctx, "/api/agent/commands/next", map[string]string{"deviceId": id.DeviceID}, id.AgentToken, &response); err != nil {
		return err
	}
	if response.Data.Command == nil {
		return nil
	}
	command := response.Data.Command
	log.Printf("command received: %s %s", command.Type, command.ID)
	var result commandResult
	if simulation {
		result = commandResult{Status: "success", Result: map[string]any{"simulated": true, "type": command.Type}}
	} else {
		switch command.Type {
		case "rotate-token":
			var rotateErr error
			result, rotateErr = rotateAgentIdentity(ctx, client, id, dataDir)
			if rotateErr != nil {
				result = commandResult{Status: "failed", ErrorMessage: rotateErr.Error()}
			}
		case "agent-upgrade":
			var upgradeErr error
			result, upgradeErr = scheduleAgentUpgrade(ctx, client, id, dataDir, command.Payload)
			if upgradeErr != nil {
				result = commandResult{Status: "failed", ErrorMessage: upgradeErr.Error()}
			}
		case "policy-sync":
			var policyErr error
			result, policyErr = applyPolicySync(dataDir, command.Payload)
			if policyErr != nil {
				result = commandResult{Status: "failed", ErrorMessage: policyErr.Error()}
			}
			if result.Status == "success" {
				usbMode, _ := currentUSBMode(dataDir)
				appRule, _ := currentAppRule(dataDir)
				websiteRule, _ := currentWebsiteRule(dataDir)
				printRule, _ := currentPrintRule(dataDir)
				fileAuditRule, _ := currentFileAuditRule(dataDir)
				events := []policyEventPayload{
					{RuleType: "usb", EventType: "applied", Action: usbMode, Detail: map[string]any{"enforcement": usbEnforcementEnabled()}},
					{PolicyID: appRule.PolicyID, RuleType: "app", EventType: "applied", Action: appRule.Mode, Target: strings.Join(appRule.Patterns, ", "), Detail: map[string]any{"ruleCount": len(appRule.Patterns), "enforcement": appEnforcementEnabled()}},
					{PolicyID: websiteRule.PolicyID, RuleType: "website", EventType: "applied", Action: websiteRule.Mode, Target: strings.Join(websiteRule.Domains, ", "), Detail: map[string]any{"ruleCount": len(websiteRule.Domains), "enforcement": websiteEnforcementEnabled()}},
					{PolicyID: printRule.PolicyID, RuleType: "print", EventType: "applied", Action: printRule.Mode, Detail: map[string]any{"enforcement": printEnforcementEnabled()}},
					{PolicyID: fileAuditRule.PolicyID, RuleType: "file", EventType: "applied", Action: "audit", Detail: map[string]any{"enabled": fileAuditRule.Enabled}},
				}
				if eventErr := sendPolicyEvents(ctx, client, id, events); eventErr != nil {
					log.Printf("policy applied event failed: %v", eventErr)
				}
			}
		default:
			result = executeCommand(ctx, client, id, *command, simulation)
		}
	}
	if result.Status == "success" {
		log.Printf("command completed: %s %s result=%v", command.Type, command.ID, result.Result)
	} else {
		log.Printf("command failed: %s %s error=%s", command.Type, command.ID, result.ErrorMessage)
	}
	payload := map[string]any{
		"deviceId":     id.DeviceID,
		"status":       result.Status,
		"result":       result.Result,
		"errorMessage": result.ErrorMessage,
	}
	return client.post(ctx, "/api/agent/commands/"+command.ID+"/result", payload, id.AgentToken, nil)
}

func fileCommandPath(payload map[string]any) (string, error) {
	path := strings.TrimSpace(fmt.Sprint(payload["path"]))
	if path == "" {
		return "", errors.New("文件路径不能为空")
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", fmt.Errorf("路径无效: %w", err)
	}
	return absolute, nil
}

func executeFileList(payload map[string]any) commandResult {
	directory, err := fileCommandPath(payload)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}
	}
	items, err := os.ReadDir(directory)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("读取目录失败: %v", err)}
	}
	entries := make([]fileEntry, 0, len(items))
	for _, item := range items {
		info, infoErr := item.Info()
		if infoErr != nil {
			continue
		}
		entries = append(entries, fileEntry{
			Name: item.Name(), Path: filepath.Join(directory, item.Name()), IsDirectory: item.IsDir(),
			Size: info.Size(), ModifiedAt: info.ModTime().UTC().Format(time.RFC3339),
		})
	}
	sort.SliceStable(entries, func(left, right int) bool {
		if entries[left].IsDirectory != entries[right].IsDirectory {
			return entries[left].IsDirectory
		}
		return strings.ToLower(entries[left].Name) < strings.ToLower(entries[right].Name)
	})
	truncated := false
	if len(entries) > 500 {
		entries = entries[:500]
		truncated = true
	}
	return commandResult{Status: "success", Result: map[string]any{"path": directory, "entries": entries, "roots": availableFileRoots(), "truncated": truncated}}
}

func executeFileDownload(payload map[string]any) commandResult {
	path, err := fileCommandPath(payload)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}
	}
	info, err := os.Stat(path)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("读取文件信息失败: %v", err)}
	}
	if info.IsDir() {
		return commandResult{Status: "failed", ErrorMessage: "当前路径是文件夹，不能下载"}
	}
	if info.Size() > maxFileTransferBytes {
		return commandResult{Status: "failed", ErrorMessage: "文件超过 1MB，当前版本暂不支持下载"}
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("读取文件失败: %v", err)}
	}
	return commandResult{Status: "success", Result: map[string]any{
		"path": path, "fileName": info.Name(), "size": info.Size(), "contentBase64": base64.StdEncoding.EncodeToString(content),
	}}
}

func downloadDistributionFile(ctx context.Context, client *apiClient, id *identity, distributionID string) ([]byte, error) {
	endpoint := strings.TrimRight(client.baseURL, "/") + "/api/agent/file-distributions/" + url.PathEscape(distributionID) + "?deviceId=" + url.QueryEscape(id.DeviceID)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+id.AgentToken)
	response, err := client.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("下载分发文件失败: HTTP %d", response.StatusCode)
	}
	content, err := io.ReadAll(io.LimitReader(response.Body, maxFileTransferBytes+1))
	if err != nil {
		return nil, err
	}
	if len(content) > maxFileTransferBytes {
		return nil, errors.New("文件超过 1MB，当前版本暂不支持上传")
	}
	return content, nil
}

func executeFileUpload(ctx context.Context, client *apiClient, id *identity, payload map[string]any) commandResult {
	directory, err := fileCommandPath(payload)
	if err != nil {
		return commandResult{Status: "failed", ErrorMessage: err.Error()}
	}
	info, err := os.Stat(directory)
	if err != nil || !info.IsDir() {
		return commandResult{Status: "failed", ErrorMessage: "上传目标必须是已存在的文件夹"}
	}
	fileName := filepath.Base(strings.TrimSpace(fmt.Sprint(payload["fileName"])))
	if fileName == "" || fileName == "." || strings.ContainsAny(fileName, `/\`) {
		return commandResult{Status: "failed", ErrorMessage: "文件名无效"}
	}
	distributionID, _ := payload["distributionId"].(string)
	distributionID = strings.TrimSpace(distributionID)
	var content []byte
	if distributionID != "" {
		content, err = downloadDistributionFile(ctx, client, id, distributionID)
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}
		}
	} else {
		content, err = base64.StdEncoding.DecodeString(strings.TrimSpace(fmt.Sprint(payload["contentBase64"])))
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: "文件内容编码无效"}
		}
	}
	if len(content) > maxFileTransferBytes {
		return commandResult{Status: "failed", ErrorMessage: "文件超过 1MB，当前版本暂不支持上传"}
	}
	target := filepath.Join(directory, fileName)
	if err := os.WriteFile(target, content, 0o644); err != nil {
		return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("写入文件失败: %v", err)}
	}
	return commandResult{Status: "success", Result: map[string]any{"path": target, "fileName": fileName, "size": len(content)}}
}
func executeCommand(ctx context.Context, client *apiClient, id *identity, command agentCommand, simulation bool) commandResult {
	if simulation {
		return commandResult{Status: "success", Result: map[string]any{"simulated": true, "type": command.Type}}
	}
	switch command.Type {
	case "window-list":
		output, err := launchProcessInActiveUserSessionCapture([]string{"window-list-session"}, 15*time.Second)
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取窗口列表失败: %v", err)}
		}
		var result map[string]any
		if err := json.Unmarshal(bytes.TrimSpace(output), &result); err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("解析窗口列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: result}
	case "scheduled-task-list":
		snapshot, err := collectScheduledTaskListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取计划任务列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "tasks": snapshot.Tasks,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "startup-list":
		output, err := launchProcessInActiveUserSessionCapture([]string{"startup-list-session"}, 15*time.Second)
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取启动项列表失败: %v", err)}
		}
		var result map[string]any
		if err := json.Unmarshal(bytes.TrimSpace(output), &result); err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("解析启动项列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: result}
	case "process-list":
		snapshot, err := collectProcessListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取进程列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "processes": snapshot.Processes,
			"totalProcessCount": snapshot.TotalProcessCount, "truncated": snapshot.Truncated,
		}}
	case "service-list":
		snapshot, err := collectServiceListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取服务列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "services": snapshot.Services,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "account-list":
		snapshot, err := collectAccountListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取账户列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "accounts": snapshot.Accounts,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "software-list":
		snapshot, err := collectSoftwareListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取软件列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "software": snapshot.Software,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "device-list":
		snapshot, err := collectDeviceListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取设备列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "devices": snapshot.Devices,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "share-list":
		snapshot, err := collectShareListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取共享列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "shares": snapshot.Shares,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "disk-list":
		snapshot, err := collectDiskListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取磁盘信息失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "disks": snapshot.Disks,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "traffic-list":
		snapshot, err := collectNetworkTrafficSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取实时流量失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "sampleSeconds": snapshot.SampleSeconds,
			"interfaces": snapshot.Interfaces, "totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "communication-list":
		snapshot, err := collectCommunicationListSnapshot()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取通信列表失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "connections": snapshot.Connections,
			"totalCount": snapshot.TotalCount, "truncated": snapshot.Truncated,
		}}
	case "screen-capture":
		output, err := launchProcessInActiveUserSessionCapture([]string{"screen-capture-session"}, 20*time.Second)
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("获取实时屏幕失败: %v", err)}
		}
		var snapshot screenCaptureSnapshot
		if err := json.Unmarshal(bytes.TrimSpace(output), &snapshot); err != nil {
			return commandResult{Status: "failed", ErrorMessage: fmt.Sprintf("解析实时屏幕截图失败: %v", err)}
		}
		return commandResult{Status: "success", Result: map[string]any{
			"capturedAt": snapshot.CapturedAt, "platform": snapshot.Platform, "format": snapshot.Format,
			"width": snapshot.Width, "height": snapshot.Height, "sourceWidth": snapshot.SourceWidth, "sourceHeight": snapshot.SourceHeight, "imageBase64": snapshot.ImageBase64,
		}}
	case "file-list":
		return executeFileList(command.Payload)
	case "file-download":
		return executeFileDownload(command.Payload)
	case "file-upload":
		return executeFileUpload(ctx, client, id, command.Payload)
	}
	if result, handled := executePlatformCommand(command); handled {
		return result
	}
	if runtime.GOOS != "windows" {
		return commandResult{Status: "failed", ErrorMessage: "当前远程指令仅支持 Windows 和 macOS"}
	}
	switch command.Type {
	case "shutdown":
		if err := exec.Command("shutdown.exe", "/s", "/t", "5", "/c", "由安企神管理端下发关机").Run(); err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}
		}
		return commandResult{Status: "success", Result: map[string]any{"scheduled": true, "delaySeconds": 5}}
	case "restart":
		if err := exec.Command("shutdown.exe", "/r", "/t", "5", "/c", "由安企神管理端下发重启").Run(); err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}
		}
		return commandResult{Status: "success", Result: map[string]any{"scheduled": true, "delaySeconds": 5}}
	case "lock":
		sessionID, err := lockInteractiveWorkstation()
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}
		}
		return commandResult{Status: "success", Result: map[string]any{"locked": true, "sessionId": sessionID, "method": "active-user-session"}}
	case "notify":
		title := strings.TrimSpace(fmt.Sprint(command.Payload["title"]))
		message := strings.TrimSpace(fmt.Sprint(command.Payload["message"]))
		priority := strings.TrimSpace(fmt.Sprint(command.Payload["priority"]))
		if priority == "" || priority == "<nil>" {
			priority = "normal"
		}
		if title == "" {
			title = "安企神管理端提醒"
		}
		if message == "" {
			return commandResult{Status: "failed", ErrorMessage: "提醒消息内容不能为空"}
		}
		sessionID, err := notifyInteractiveSession(title, message, priority)
		if err != nil {
			return commandResult{Status: "failed", ErrorMessage: err.Error()}
		}
		return commandResult{Status: "success", Result: map[string]any{"notified": true, "sessionId": sessionID, "title": title, "message": message, "priority": priority}}
	case "unlock":
		return commandResult{Status: "failed", ErrorMessage: "受系统安全机制限制，当前版本不支持远程解锁"}
	default:
		return commandResult{Status: "failed", ErrorMessage: "不支持的指令类型: " + command.Type}
	}
}

func (c *apiClient) post(ctx context.Context, path string, payload any, token string, output any) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	response, err := c.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return fmt.Errorf("API %s: HTTP %d %s", path, response.StatusCode, strings.TrimSpace(string(body)))
	}
	if output != nil && len(body) > 0 {
		return json.Unmarshal(body, output)
	}
	return nil
}

func networkIdentity() (string, string) {
	interfaces, err := net.Interfaces()
	if err != nil {
		return "", ""
	}
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addresses, _ := iface.Addrs()
		for _, address := range addresses {
			ipnet, ok := address.(*net.IPNet)
			if !ok || ipnet.IP.To4() == nil {
				continue
			}
			return ipnet.IP.String(), strings.ReplaceAll(iface.HardwareAddr.String(), ":", "-")
		}
	}
	return "", ""
}

func activityKey(sample activitySample) string {
	return sample.ProcessName + "|" + sample.WindowTitle + "|" + fmt.Sprint(sample.Active)
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
