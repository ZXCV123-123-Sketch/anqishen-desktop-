const { app, BrowserWindow, Tray, Menu, nativeImage, shell, dialog, ipcMain } = require("electron")
const { autoUpdater } = require("electron-updater")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")
const net = require("node:net")
const { pathToFileURL } = require("node:url")
const { DatabaseSync, backup } = require("node:sqlite")
const { spawn } = require("node:child_process")
const { setupLogger, attachRendererLogging, exportLogs } = require("./logger.cjs")

const DEFAULT_PORT = Number(process.env.AQS_DESKTOP_PORT || 8787)
const FALLBACK_PORT = 18887
const API_HOST = "127.0.0.1"

let mainWindow = null
let settingsWindow = null
let tray = null
let serverModule = null
let apiBase = ""
let serverMode = "idle"
let quitting = false
let updateReady = false
let sparkleUpdater = null
const macAutoUpdateAvailable = () => process.platform !== "darwin" || process.env.AQS_ENABLE_MAC_AUTO_UPDATE === "1"

const appRoot = path.resolve(__dirname, "..")
const resourcesRoot = process.resourcesPath
const stagingCandidates = [path.join(appRoot, "staging"), path.join(resourcesRoot, "staging")]
const stagingRoot = stagingCandidates.find((candidate) => fs.existsSync(path.join(candidate, "server", "index.js"))) || stagingCandidates[0]
const projectRoot = path.resolve(__dirname, "../../..")
const serverEntry = fs.existsSync(path.join(stagingRoot, "server", "index.js"))
  ? path.join(stagingRoot, "server", "index.js")
  : path.join(projectRoot, "server", "index.js")

const dataRoot = process.env.AQS_DESKTOP_DATA_DIR ? path.resolve(process.env.AQS_DESKTOP_DATA_DIR) : path.join(app.getPath("userData"), "data")
const dataSubDirs = ["screen-recordings", "file-distributions", "chat-attachments", "todo-task-attachments", "face-library"]
for (const sub of dataSubDirs) {
  fs.mkdirSync(path.join(dataRoot, sub), { recursive: true })
}
process.env.DB_PATH = path.join(dataRoot, "anqishen.db")
process.env.SCREEN_RECORDING_DIR = path.join(dataRoot, "screen-recordings")
process.env.FILE_DISTRIBUTION_DIR = path.join(dataRoot, "file-distributions")
process.env.CHAT_ATTACHMENT_DIR = path.join(dataRoot, "chat-attachments")
process.env.TODO_ATTACHMENT_DIR = path.join(dataRoot, "todo-task-attachments")
process.env.FACE_LIBRARY_DIR = path.join(dataRoot, "face-library")
if (!process.env.AGENT_FILE_UPLOAD_PATH) {
  process.env.AGENT_FILE_UPLOAD_PATH = process.platform === "win32"
    ? "C:\\Users\\Public"
    : path.join(app.getPath("downloads"), "AnQiShenAgentUploads")
}
try {
  fs.mkdirSync(process.env.AGENT_FILE_UPLOAD_PATH, { recursive: true })
} catch (error) {
  console.warn("[desktop] upload directory unavailable, using temp directory:", error.message)
  process.env.AGENT_FILE_UPLOAD_PATH = path.join(os.tmpdir(), "AnQiShenAgentUploads")
  fs.mkdirSync(process.env.AGENT_FILE_UPLOAD_PATH, { recursive: true })
}

const bundledFfmpeg = path.join(stagingRoot, "ffmpeg", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg")
if (fs.existsSync(bundledFfmpeg)) process.env.FFMPEG_PATH = bundledFfmpeg
const { logDir } = setupLogger(app.getPath("userData"))

const normalizeServerUrl = (value) => {
  const text = String(value || "").trim().replace(/\/+$/, "")
  if (!text) return ""
  try {
    const parsed = new URL(text)
    if (!["http:", "https:"].includes(parsed.protocol)) return ""
    return parsed.origin
  } catch {
    return ""
  }
}

const readDesktopConfig = () => {
  const configPaths = [
    path.join(app.getPath("userData"), "desktop-config.json"),
    path.join(stagingRoot, "desktop-config.json"),
  ]
  for (const configPath of configPaths) {
    try {
      if (fs.existsSync(configPath)) return JSON.parse(fs.readFileSync(configPath, "utf8"))
    } catch {}
  }
  return {}
}

const saveDesktopConfig = (patch) => {
  const configPath = path.join(app.getPath("userData"), "desktop-config.json")
  const current = readDesktopConfig()
  fs.writeFileSync(configPath, JSON.stringify({ ...current, ...patch }, null, 2))
}

const configuredServerUrl = () => normalizeServerUrl(process.env.AQS_SERVER_URL || readDesktopConfig().serverUrl)

const isPortFree = (port) => new Promise((resolve) => {
  const probe = net.createServer()
  probe.once("error", () => resolve(false))
  probe.once("listening", () => probe.close(() => resolve(true)))
  probe.listen(port, API_HOST)
})

const urlHealthOk = async (url) => {
  if (!url) return false
  try {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2000) })
    return response.ok
  } catch {
    return false
  }
}

const healthOk = async (port) => urlHealthOk(`http://${API_HOST}:${port}`)

const waitForHealth = async (port, timeoutMs = 40000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await healthOk(port)) return true
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return false
}

const prepareDataDirectory = async () => {
  const desktopDbPath = path.join(dataRoot, "anqishen.db")
  if (fs.existsSync(desktopDbPath)) return
  const skipMigration = process.env.AQS_SKIP_WEB_MIGRATION === "true"
  const candidateDataDirs = skipMigration ? [] : [
    process.env.AQS_WEB_DATA_DIR,
    path.join(projectRoot, "server", "data"),
    "E:\\kjzs\\kjzs-admin-console\\server\\data",
    "C:\\kjzs\\kjzs-admin-console\\server\\data",
  ].filter(Boolean)
  const sourceDataDir = candidateDataDirs.find((dir) => fs.existsSync(path.join(dir, "anqishen.db")))
  const sourceDbPath = sourceDataDir ? path.join(sourceDataDir, "anqishen.db") : ""
  if (sourceDataDir && fs.existsSync(sourceDbPath)) {
    try {
      const sourceDb = new DatabaseSync(sourceDbPath, { readOnly: true })
      try { await backup(sourceDb, desktopDbPath) } finally { sourceDb.close() }
      console.log("[desktop] migrated existing web database into desktop data directory")
    } catch (error) {
      console.error("[desktop] database migration failed:", error.message)
    }
  }
  if (!sourceDataDir) return
  for (const sub of dataSubDirs) {
    const source = path.join(sourceDataDir, sub)
    const target = path.join(dataRoot, sub)
    if (!fs.existsSync(source)) continue
    try {
      if (fs.existsSync(target) && fs.readdirSync(target).length) continue
      for (const entry of fs.readdirSync(source)) {
        fs.cpSync(path.join(source, entry), path.join(target, entry), { recursive: true, force: false, errorOnExist: false })
      }
      console.log(`[desktop] migrated ${sub}`)
    } catch (error) {
      console.error(`[desktop] migrate ${sub} failed:`, error.message)
    }
  }
}

const startEmbeddedServer = async () => {
  let port = DEFAULT_PORT
  if (!(await isPortFree(DEFAULT_PORT))) {
    if (await isPortFree(FALLBACK_PORT)) port = FALLBACK_PORT
    else throw new Error("端口 8787 和 18887 都被占用，无法启动内置服务")
  }
  await prepareDataDirectory()
  process.env.API_HOST = API_HOST
  process.env.API_PORT = String(port)
  serverModule = await import(pathToFileURL(serverEntry).href)
  if (!(await waitForHealth(port))) throw new Error("内置服务启动超时")
  apiBase = `http://${API_HOST}:${port}`
}

const startServerRuntime = async () => {
  const preferLocal = process.env.AQS_PREFER_LOCAL === "true"
  const remoteUrl = preferLocal ? "" : configuredServerUrl()
  if (remoteUrl && await urlHealthOk(remoteUrl)) {
    apiBase = remoteUrl
    serverMode = "remote"
    return "remote"
  }
  if (remoteUrl) console.log(`[desktop] remote server unreachable: ${remoteUrl}`)
  if (await healthOk(DEFAULT_PORT)) {
    apiBase = `http://${API_HOST}:${DEFAULT_PORT}`
    serverMode = "reused"
    return "reused"
  }
  await startEmbeddedServer()
  serverMode = "embedded"
  return "embedded"
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    backgroundColor: "#eef3f8",
    title: "安企神管理端",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow.loadURL(`${apiBase}/`)
  attachRendererLogging(mainWindow.webContents)
  mainWindow.once("ready-to-show", () => mainWindow.show())
  mainWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault()
      mainWindow.hide()
    }
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: "deny" }
  })
}

async function exportAppLogs() {
  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: "导出日志",
    defaultPath: path.join(app.getPath("downloads"), "anqishen-admin-log.txt"),
    filters: [{ name: "Log", extensions: ["txt", "log"] }],
  })
  if (result.canceled || !result.filePath) return
  const ok = exportLogs(result.filePath)
  await dialog.showMessageBox({ type: ok ? "info" : "error", title: "导出日志", message: ok ? `日志已导出到：\n${result.filePath}` : "日志导出失败" })
}

function showWindow() {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function openSettingsWindow() {
  if (settingsWindow) {
    settingsWindow.show()
    settingsWindow.focus()
    return
  }
  settingsWindow = new BrowserWindow({
    width: 480,
    height: 320,
    resizable: false,
    minimizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    title: "管理端连接设置",
    parent: mainWindow || undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  settingsWindow.loadFile(path.join(__dirname, "settings.html"))
  settingsWindow.on("closed", () => { settingsWindow = null })
}

let updateTimer = null

function showMacManualUpdateMessage() {
  const options = {
    type: "info",
    title: "macOS 测试版更新",
    message: "当前为 macOS 未签名测试版",
    detail: "由于未使用 Apple Developer 签名，不能自动安装更新。请从管理员处获取最新安装包，退出当前程序后重新安装。",
    buttons: ["知道了"],
  }
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined
  return owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)
}

function setupAutoUpdater() {
  if (!app.isPackaged) {
    console.log("[desktop] auto update skipped in development mode")
    return
  }
  if (!macAutoUpdateAvailable()) {
    console.log("[desktop] macOS unsigned build: automatic updates disabled")
    return
  }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  try { autoUpdater.setFeedURL({ provider: "generic", url: `${apiBase}/desktop-updates` }) } catch (error) { console.error("[desktop] set update feed failed:", error.message) }
  autoUpdater.on("update-available", (info) => {
    console.log(`[desktop] update available: ${info.version}; downloading in background`)
    if (mainWindow) mainWindow.setProgressBar(0)
  })
  autoUpdater.on("update-not-available", () => console.log("[desktop] no update available"))
  autoUpdater.on("download-progress", (progress) => {
    if (mainWindow) mainWindow.setProgressBar(Math.max(0, Math.min(1, progress.percent / 100)))
  })
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = true
    if (mainWindow) mainWindow.setProgressBar(-1)
    if (tray) tray.setToolTip(`安企神管理端：新版本 ${info.version} 已准备，退出后自动安装`)
    refreshTrayMenu()
    console.log(`[desktop] update downloaded: ${info.version}; will install on quit`)
  })
  autoUpdater.on("error", (error) => console.error("[desktop] auto update error:", error.message))
  const check = () => autoUpdater.checkForUpdates().catch((error) => console.error("[desktop] update check failed:", error.message))
  check()
  updateTimer = setInterval(check, 6 * 60 * 60 * 1000)
  updateTimer.unref?.()
}


let agentSetupWindow = null

const agentIdentity = async () => {
  try {
    const response = await fetch("http://127.0.0.1:17688/identity", { signal: AbortSignal.timeout(2000), cache: "no-store" })
    if (!response.ok) return null
    return await response.json()
  } catch { return null }
}

function openAgentSetupWindow() {
  if (agentSetupWindow) { agentSetupWindow.show(); agentSetupWindow.focus(); return }
  agentSetupWindow = new BrowserWindow({
    width: 540, height: 440, resizable: false, minimizable: false, maximizable: false, autoHideMenuBar: true,
    title: "连接与 Agent 安装",
    parent: mainWindow || undefined,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  agentSetupWindow.loadFile(path.join(__dirname, "agent-setup.html"))
  agentSetupWindow.on("closed", () => { agentSetupWindow = null })
}

const launchElevated = (filePath) => new Promise((resolve) => {
  const escaped = filePath.replace(/'/g, "''")
  const script = "Start-Process -FilePath '" + escaped + "' -Verb RunAs"
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true })
  child.on("error", (error) => resolve({ ok: false, message: error.message }))
  child.on("close", (code) => resolve({ ok: code === 0, message: code === 0 ? "" : "PowerShell exit " + code }))
})

function setupMacSparkleUpdater() {
  if (process.platform !== 'darwin' || process.env.AQS_DISABLE_MAC_SPARKLE === '1') return
  try {
    const { initSparkle } = require('electron-release-kit/main')
    sparkleUpdater = initSparkle({
      onEvent: (event) => {
        console.log('[sparkle]', event.type, event.version || event.message || '')
        if (event.type === 'will-install') quitting = true
      },
    })
    if (sparkleUpdater.available) console.log('[sparkle] updater available')
    else console.warn('[sparkle] updater unavailable:', sparkleUpdater.reason)
  } catch (error) {
    sparkleUpdater = null
    console.error('[sparkle] setup failed:', error.message)
  }
}

async function checkForUpdates() {
  if (process.platform === 'darwin' && sparkleUpdater?.available) {
    if (!sparkleUpdater.checkForUpdates()) {
      await showMacManualUpdateMessage()
    }
    return
  }
  if (!macAutoUpdateAvailable()) {
    await showMacManualUpdateMessage()
    return
  }
  await autoUpdater.checkForUpdates().catch((error) => console.error("[desktop] update check failed:", error.message))
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: "打开管理端", click: showWindow },
    { label: "连接与 Agent 安装", click: openAgentSetupWindow },
    { label: "重新连接管理端", click: () => { if (mainWindow) mainWindow.reload() } },
    { label: "设置管理端地址", click: openSettingsWindow },
    { label: "开机自启", type: "checkbox", checked: app.isPackaged ? app.getLoginItemSettings().openAtLogin : false, click: (item) => { try { app.setLoginItemSettings({ openAtLogin: item.checked, path: app.getPath("exe") }) } catch {} ; refreshTrayMenu() } },
    { label: "检查更新", click: checkForUpdates },
    ...(updateReady ? [{ label: "退出并安装更新", click: () => { quitting = true; autoUpdater.quitAndInstall() } }] : []),
    { label: "导出日志", click: exportAppLogs },
    { label: "打开日志目录", click: () => shell.openPath(logDir) },
    { label: "备份数据", click: backupData },
    { label: "恢复数据", click: restoreData },
    { label: "打开数据目录", click: () => shell.openPath(dataRoot) },
    { type: "separator" },
    { label: "退出", click: () => { quitting = true; app.quit() } },
  ])
}

function refreshTrayMenu() { if (tray) tray.setContextMenu(buildTrayMenu()) }

function createTray() {
  try {
    const iconPath = path.join(appRoot, "build", "icon.png")
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty()
    tray = new Tray(icon)
    tray.setToolTip("安企神管理端")
    tray.setContextMenu(buildTrayMenu())
    tray.on("double-click", showWindow)
  } catch (error) {
    console.error("[desktop] tray unavailable:", error.message)
  }
}

const pendingRestorePath = () => path.join(app.getPath("userData"), "restore-pending.json")

async function backupData() {
  const result = await dialog.showOpenDialog(mainWindow || undefined, { title: "选择备份保存位置", properties: ["openDirectory", "createDirectory"] })
  if (result.canceled || !result.filePaths[0]) return
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")
  const targetDir = path.join(result.filePaths[0], `anqishen-backup-${stamp}`)
  fs.mkdirSync(targetDir, { recursive: true })
  fs.cpSync(dataRoot, path.join(targetDir, "data"), { recursive: true })
  const configFile = path.join(app.getPath("userData"), "desktop-config.json")
  if (fs.existsSync(configFile)) fs.copyFileSync(configFile, path.join(targetDir, "desktop-config.json"))
  await dialog.showMessageBox({ type: "info", title: "备份完成", message: `数据已备份到：\n${targetDir}` })
}

async function restoreData() {
  const result = await dialog.showOpenDialog(mainWindow || undefined, { title: "选择备份文件夹", properties: ["openDirectory"] })
  if (result.canceled || !result.filePaths[0]) return
  const chosen = result.filePaths[0]
  const backupDataDir = fs.existsSync(path.join(chosen, "data", "anqishen.db")) ? path.join(chosen, "data") : (fs.existsSync(path.join(chosen, "anqishen.db")) ? chosen : "")
  if (!backupDataDir) { await dialog.showMessageBox({ type: "error", title: "恢复失败", message: "所选文件夹不是有效备份（缺少 anqishen.db）" }); return }
  const confirm = await dialog.showMessageBox(mainWindow || undefined, { type: "warning", title: "确认恢复", message: "恢复会覆盖当前桌面应用的数据，确定继续吗？", buttons: ["确定恢复", "取消"], defaultId: 1, cancelId: 1 })
  if (confirm.response !== 0) return
  fs.writeFileSync(pendingRestorePath(), JSON.stringify({ backupDataDir, createdAt: new Date().toISOString() }))
  await dialog.showMessageBox({ type: "info", title: "准备恢复", message: "应用将重启并恢复数据，请稍候。" })
  app.relaunch()
  quitting = true
  app.quit()
}

function applyPendingRestore() {
  const marker = pendingRestorePath()
  if (!fs.existsSync(marker)) return
  try {
    const payload = JSON.parse(fs.readFileSync(marker, "utf8"))
    const sourceDir = payload.backupDataDir
    if (sourceDir && fs.existsSync(path.join(sourceDir, "anqishen.db"))) {
      fs.rmSync(dataRoot, { recursive: true, force: true })
      fs.cpSync(sourceDir, dataRoot, { recursive: true })
      console.log("[desktop] pending restore applied")
    }
  } catch (error) {
    console.error("[desktop] restore failed:", error.message)
  } finally {
    try { fs.rmSync(marker, { force: true }) } catch {}
  }
}


function openMacAgentPermissionSettings() {
  if (process.platform !== 'darwin') return
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility').catch(() => {})
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture').catch(() => {})
}

ipcMain.handle("desktop:get-config", async () => ({
  serverUrl: apiBase || configuredServerUrl(),
  agent: await agentIdentity(),
}))

ipcMain.handle("desktop:get-agent-status", async () => ({ identity: await agentIdentity() }))

ipcMain.handle("desktop:install-agent", async (event, payload) => {
  if (process.platform === "darwin") {
    const platformUrl = normalizeServerUrl(payload?.serverUrl)
    const platformToken = String(payload?.token || "").trim()
    if (!platformUrl) return { ok: false, message: "请先填写有效的管理端地址" }
    if (!platformToken) return { ok: false, message: "请填写管理员生成的一次性接入令牌" }
    const scriptPath = path.join(stagingRoot, "agent", "install-macos-agent.sh")
    if (!fs.existsSync(scriptPath)) return { ok: false, message: "安装包内没有找到 macOS Agent 安装脚本" }
    return await new Promise((resolve) => {
      const child = spawn("bash", [scriptPath, platformUrl, platformToken], { cwd: path.join(stagingRoot, "agent") })
      let output = ""
      child.stdout?.on("data", (chunk) => { output += chunk.toString() })
      child.stderr?.on("data", (chunk) => { output += chunk.toString() })
      child.on("error", (error) => resolve({ ok: false, message: error.message }))
      child.on("close", (code) => { if (code === 0) openMacAgentPermissionSettings(); resolve(code === 0 ? { ok: true, message: output.trim() || "Agent 安装完成，请完成系统权限授权" } : { ok: false, message: output.trim() || ("Agent 安装失败，exit " + code) }) })
    })
  }
  const nextServerUrl = normalizeServerUrl(payload?.serverUrl)
  const token = String(payload?.token || "").trim()
  if (!nextServerUrl) return { ok: false, message: "请先填写有效的管理端地址" }
  if (!token) return { ok: false, message: "请填写管理员生成的一次性接入令牌" }
  const agentDirPath = path.join(stagingRoot, "agent")
  const installerPath = path.join(agentDirPath, "install-service.cmd")
  if (!fs.existsSync(installerPath)) return { ok: false, message: "安装包内没有找到 Agent 安装程序" }
  const wrapperPath = path.join(dataRoot, "install-agent.cmd")
  const wrapper = ["@echo off", "chcp 936 >nul", "cd /d \"" + agentDirPath + "\"", "call install-service.cmd \"" + token + "\" \"" + nextServerUrl + "\"", "pause", ""].join("\r\n")
  fs.writeFileSync(wrapperPath, wrapper, "utf8")
  const result = await launchElevated(wrapperPath)
  return result.ok ? { ok: true, message: "已启动 Agent 安装，请在弹窗中完成安装" } : { ok: false, message: result.message || "启动安装失败" }
})

ipcMain.handle("desktop:start-agent", async () => {
  if (process.platform === "darwin") {
    const binary = path.join(stagingRoot, "agent", "anqishen-agent")
    if (!fs.existsSync(binary)) return { ok: false, message: "安装包内没有找到 macOS Agent" }
    return await new Promise((resolve) => {
      const child = spawn(binary, ["service", "start", "--server", apiBase || configuredServerUrl(), "--data-dir", path.join(app.getPath("home"), "Library", "Application Support", "AnQiShenAgent")])
      let output = ""
      child.stdout?.on("data", (chunk) => { output += chunk.toString() })
      child.stderr?.on("data", (chunk) => { output += chunk.toString() })
      child.on("error", (error) => resolve({ ok: false, message: error.message }))
      child.on("close", (code) => resolve({ ok: code === 0, message: output.trim() || (code === 0 ? "" : "exit " + code) }))
    })
  }
  return await new Promise((resolve) => {
    const child = spawn("sc.exe", ["start", "AnQiShenAgent"], { windowsHide: true })
    let output = ""
    child.stdout?.on("data", (chunk) => { output += chunk.toString() })
    child.stderr?.on("data", (chunk) => { output += chunk.toString() })
    child.on("error", (error) => resolve({ ok: false, message: error.message }))
    child.on("close", (code) => resolve({ ok: code === 0, message: output.trim() || (code === 0 ? "" : "exit " + code) }))
  })
})

ipcMain.handle("desktop:get-server-config", () => ({
  serverUrl: apiBase || configuredServerUrl(),
  mode: serverMode,
}))

ipcMain.handle("desktop:apply-server-url", async (event, value) => {
  const url = normalizeServerUrl(value)
  if (!url) return { ok: false, message: "请输入有效的管理端地址，例如 http://192.168.2.163:8787" }
  if (!(await urlHealthOk(url))) return { ok: false, message: "连接失败，请确认管理端已启动且网络可达" }
  saveDesktopConfig({ serverUrl: url })
  try { serverModule?.httpServer?.close() } catch {}
  serverModule = null
  apiBase = url
  serverMode = "remote"
  if (app.isPackaged && macAutoUpdateAvailable()) {
    try { autoUpdater.setFeedURL({ provider: "generic", url: `${apiBase}/desktop-updates` }) } catch {}
    autoUpdater.checkForUpdates().catch(() => {})
  }
  if (mainWindow) await mainWindow.loadURL(`${apiBase}/`)
  return { ok: true, serverUrl: url }
})

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on("second-instance", showWindow)
  app.whenReady().then(async () => {
    try {
      applyPendingRestore()
      const mode = await startServerRuntime()
      console.log(`[desktop] server mode=${mode} base=${apiBase}`)
    } catch (error) {
      dialog.showErrorBox("安企神管理端启动失败", error.message)
      app.quit()
      return
    }
    createWindow()
    createTray()
    setupAutoUpdater()
    setupMacSparkleUpdater()
  })
  app.on("activate", showWindow)
  app.on("before-quit", () => { quitting = true })
  app.on("will-quit", () => {
    try { serverModule?.httpServer?.close() } catch {}
    try { tray?.destroy() } catch {}
  })
}