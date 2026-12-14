const { app, BrowserWindow, Tray, Menu, nativeImage, shell, dialog, ipcMain, session, safeStorage } = require("electron")
const { autoUpdater } = require("electron-updater")
const path = require("node:path")
const fs = require("node:fs")
const { spawn } = require("node:child_process")
const { setupLogger, attachRendererLogging, exportLogs } = require("./logger.cjs")

const AGENT_IDENTITY_URL = "http://127.0.0.1:17688/identity"
const AGENT_SERVICE_NAME = "AnQiShenAgent"

let mainWindow = null
let setupWindow = null
let loginWindow = null
let tray = null
let serverUrl = ""
let quitting = false
let updateReady = false
let updaterSetup = false

const appRoot = path.resolve(__dirname, "..")
const resourcesRoot = process.resourcesPath
const stagingCandidates = [path.join(appRoot, "staging"), path.join(resourcesRoot, "staging")]
const stagingRoot = stagingCandidates.find((candidate) => fs.existsSync(path.join(candidate, "agent", "anqishen-agent.exe"))) || stagingCandidates[0]
const dataRoot = process.env.AQS_EMPLOYEE_DATA_DIR ? path.resolve(process.env.AQS_EMPLOYEE_DATA_DIR) : app.getPath("userData")
fs.mkdirSync(dataRoot, { recursive: true })
const { logDir } = setupLogger(dataRoot)
const configPath = path.join(dataRoot, "desktop-config.json")

const normalizeServerUrl = (value) => {
  let text = String(value || "").trim().replace(/\/+$/, "")
  if (!text) return ""
  if (!/^https?:\/\//i.test(text)) text = `http://${text}`
  try {
    const parsed = new URL(text)
    if (!["http:", "https:"].includes(parsed.protocol)) return ""
    return parsed.origin
  } catch {
    return ""
  }
}

const readConfig = () => {
  for (const candidate of [configPath, path.join(stagingRoot, "desktop-config.json")]) {
    try { if (fs.existsSync(candidate)) return JSON.parse(fs.readFileSync(candidate, "utf8")) } catch {}
  }
  return {}
}

const saveConfig = (patch) => {
  const current = readConfig()
  fs.writeFileSync(configPath, JSON.stringify({ ...current, ...patch }, null, 2))
}

const configuredServerUrl = () => normalizeServerUrl(process.env.AQS_SERVER_URL || readConfig().serverUrl)

const encryptPassword = (password) => {
  try {
    if (!password) return ""
    return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(password).toString("base64") : ""
  } catch {
    return ""
  }
}

const decryptPassword = (encoded) => {
  try {
    if (!encoded) return ""
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(String(encoded), "base64")) : ""
  } catch {
    return ""
  }
}

const applySessionCookie = async (url, rawCookie) => {
  const segments = String(rawCookie || "").split(";").map((part) => part.trim()).filter(Boolean)
  if (!segments.length) return false
  const pair = segments.shift()
  const separator = pair.indexOf("=")
  if (separator < 1) return false
  const options = { url, name: pair.slice(0, separator).trim(), value: pair.slice(separator + 1).trim(), path: "/" }
  for (const segment of segments) {
    const separatorIndex = segment.indexOf("=")
    const key = (separatorIndex >= 0 ? segment.slice(0, separatorIndex) : segment).trim().toLowerCase()
    const value = separatorIndex >= 0 ? segment.slice(separatorIndex + 1).trim() : ""
    if (key === "path") options.path = value || "/"
    else if (key === "httponly") options.httpOnly = true
    else if (key === "secure") options.secure = true
    else if (key === "samesite") options.sameSite = value.toLowerCase() === "strict" ? "strict" : value.toLowerCase() === "lax" ? "lax" : value.toLowerCase() === "none" ? "no_restriction" : "unspecified"
    else if (key === "max-age" && /^\d+$/.test(value)) options.expirationDate = Math.floor(Date.now() / 1000) + Number(value)
  }
  try {
    await session.defaultSession.cookies.set(options)
    return true
  } catch (error) {
    console.warn("[employee] session cookie inject failed:", error.message)
    return false
  }
}

const trySilentLogin = async () => {
  const url = configuredServerUrl()
  if (!url) return false
  if (!(await serverHealthOk(url))) return false
  try {
    const cookies = await session.defaultSession.cookies.get({ url })
    if (!cookies.length) return false
    const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ")
    const response = await fetch(`${url}/api/auth/me`, { headers: { cookie: cookieHeader, "x-client-mode": "desktop" }, signal: AbortSignal.timeout(4000) })
    return response.ok
  } catch {
    return false
  }
}

const serverHealthOk = async (url) => {
  if (!url) return false
  try {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2500) })
    return response.ok
  } catch {
    return false
  }
}

const agentIdentity = async () => {
  try {
    const response = await fetch(AGENT_IDENTITY_URL, { signal: AbortSignal.timeout(2000), cache: "no-store" })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

const launchElevated = (filePath) => new Promise((resolve) => {
  const script = `Start-Process -FilePath '${filePath.replace(/'/g, "''")}' -Verb RunAs`
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true })
  child.on("error", (error) => resolve({ ok: false, message: error.message }))
  child.on("close", (code) => resolve({ ok: code === 0, message: code === 0 ? "" : `PowerShell exit ${code}` }))
})

const loadMainContent = async () => {
  if (serverUrl && await serverHealthOk(serverUrl)) {
    await mainWindow.loadURL(`${serverUrl}/`)
  } else {
    await mainWindow.loadFile(path.join(__dirname, 'offline.html'))
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: "#eef3f8",
    title: "安企神员工端",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  loadMainContent()
  attachRendererLogging(mainWindow.webContents)
  mainWindow.once("ready-to-show", () => mainWindow.show())
  mainWindow.on("close", (event) => {
    if (!quitting) { event.preventDefault(); mainWindow.hide() }
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" } })
}

async function exportAppLogs() {
  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: "导出日志",
    defaultPath: path.join(app.getPath("downloads"), "anqishen-employee-log.txt"),
    filters: [{ name: "Log", extensions: ["txt", "log"] }],
  })
  if (result.canceled || !result.filePath) return
  const ok = exportLogs(result.filePath)
  await dialog.showMessageBox({ type: ok ? "info" : "error", title: "导出日志", message: ok ? `日志已导出到：\n${result.filePath}` : "日志导出失败" })
}

function focusWindow(target) {
  if (!target || target.isDestroyed()) return
  if (target.isMinimized()) target.restore()
  target.show()
  target.focus()
}

function showMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    return
  }
  focusWindow(loginWindow)
}

function openLoginWindow() {
  if (loginWindow && !loginWindow.isDestroyed()) { focusWindow(loginWindow); return }
  loginWindow = new BrowserWindow({
    width: 980,
    height: 640,
    minWidth: 900,
    minHeight: 600,
    resizable: false,
    minimizable: true,
    maximizable: false,
    autoHideMenuBar: true,
    title: "安企神软件",
    backgroundColor: "#e9f2fc",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  loginWindow.loadFile(path.join(__dirname, "login.html"))
  loginWindow.once("ready-to-show", () => { if (loginWindow && !loginWindow.isDestroyed()) loginWindow.show() })
  loginWindow.on("closed", () => {
    loginWindow = null
    if (!mainWindow && !quitting) { quitting = true; app.quit() }
  })
}

function openSetupWindow() {
  if (setupWindow) { setupWindow.show(); setupWindow.focus(); return }
  setupWindow = new BrowserWindow({
    width: 520,
    height: 420,
    resizable: false,
    minimizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    title: "员工端连接与 Agent 安装",
    parent: mainWindow || undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  setupWindow.loadFile(path.join(__dirname, "setup.html"))
  setupWindow.on("closed", () => { setupWindow = null })
}

const buildTrayMenu = () => [
  { label: "打开员工端", click: showMainWindow },
  { label: "切换账号 / 服务器", click: openLoginWindow },
  { label: "连接与 Agent 安装", click: openSetupWindow },
  { label: "检查更新", click: () => { autoUpdater.checkForUpdates().catch(() => {}) } },
  ...(updateReady ? [{ label: "退出并安装更新", click: () => { quitting = true; autoUpdater.quitAndInstall() } }] : []),
  { label: "导出日志", click: exportAppLogs },
  { label: "打开日志目录", click: () => shell.openPath(logDir) },
  { type: "separator" },
  { label: "退出", click: () => { quitting = true; app.quit() } },
]

function refreshTrayMenu() {
  try { if (tray) tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenu())) } catch (error) { console.error("[employee] refresh tray failed:", error.message) }
}

function createTray() {
  try {
    const iconPath = path.join(appRoot, "build", "icon.png")
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty()
    tray = new Tray(icon)
    tray.setToolTip("安企神员工端")
    refreshTrayMenu()
    tray.on("double-click", showMainWindow)
  } catch (error) {
    console.error("[employee] tray unavailable:", error.message)
  }
}

function setupAutoStart() {
  if (!app.isPackaged) return
  try { app.setLoginItemSettings({ openAtLogin: true, path: app.getPath("exe") }) } catch (error) { console.error("[employee] set login item failed:", error.message) }
}

function setupAutoUpdater() {
  if (updaterSetup) return
  if (!app.isPackaged) {
    console.log("[employee] auto update skipped in development mode")
    updaterSetup = true
    return
  }
  if (!serverUrl) return
  updaterSetup = true
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  try { autoUpdater.setFeedURL({ provider: "generic", url: `${serverUrl}/employee-desktop-updates` }) } catch (error) { console.error("[employee] set update feed failed:", error.message) }
  autoUpdater.on("update-available", (info) => {
    console.log(`[employee] update available: ${info.version}; downloading in background`)
  })
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = true
    if (tray) tray.setToolTip(`安企神员工端：新版本 ${info.version} 已准备，退出后自动安装`)
    refreshTrayMenu()
    console.log(`[employee] update downloaded: ${info.version}; will install on quit`)
  })
  autoUpdater.on("error", (error) => console.error("[employee] auto update error:", error.message))
  autoUpdater.checkForUpdates().catch((error) => console.error("[employee] update check failed:", error.message))
}

ipcMain.handle("employee:get-login-config", () => {
  const config = readConfig()
  return {
    serverUrl: serverUrl || configuredServerUrl() || "",
    username: String(config.username || ""),
    password: config.remember ? decryptPassword(config.rememberedPassword) : "",
    remember: config.remember !== false,
  }
})

ipcMain.handle("employee:login-captcha", async (event, value) => {
  const url = normalizeServerUrl(value)
  if (!url) return { ok: false, message: "请先填写服务器地址" }
  try {
    const response = await fetch(`${url}/api/auth/captcha`, { headers: { "x-client-mode": "desktop" }, signal: AbortSignal.timeout(8000) })
    const payload = await response.json().catch(() => null)
    if (!response.ok) return { ok: false, message: payload?.error?.message || `获取验证码失败（HTTP ${response.status}）` }
    const challenge = payload?.data
    if (!challenge?.id || !challenge?.question) return { ok: false, message: "验证码数据异常，请重试" }
    return { ok: true, challenge: { id: challenge.id, question: challenge.question } }
  } catch (error) {
    return { ok: false, message: `获取验证码失败：${error?.message || "网络错误"}` }
  }
})
ipcMain.handle("employee:login", async (event, payload) => {
  const url = normalizeServerUrl(payload?.serverUrl)
  const username = String(payload?.username || "").trim()
  const password = String(payload?.password || "")
  const remember = Boolean(payload?.remember)
  const captchaId = String(payload?.captchaId || "")
  const captchaAnswer = String(payload?.captchaAnswer || "")
  if (!url) return { ok: false, message: "请输入有效的服务器地址，例如 121.199.5.238:8787" }
  if (!username || !password) return { ok: false, message: "请输入账号和密码" }
  if (!(await serverHealthOk(url))) return { ok: false, code: "SERVER_UNREACHABLE", message: "无法连接服务器，请检查服务器地址和网络后重试" }
  let response = null
  try {
    response = await fetch(`${url}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-client-mode": "desktop" },
      body: JSON.stringify({ username, password, remember, captchaId, captchaAnswer }),
      signal: AbortSignal.timeout(20000),
    })
  } catch (error) {
    return { ok: false, code: "SERVER_UNREACHABLE", message: `登录请求失败：${error?.message || "网络错误"}` }
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    return { ok: false, code: body?.error?.code || "", message: body?.error?.message || `登录失败（HTTP ${response.status}）` }
  }
  const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get("set-cookie")].filter(Boolean)
  for (const rawCookie of setCookies) await applySessionCookie(url, rawCookie)
  serverUrl = url
  saveConfig({ serverUrl: url, username, remember, rememberedPassword: remember ? encryptPassword(password) : "" })
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { await mainWindow.loadURL(`${serverUrl}/`) } catch {}
    showMainWindow()
  } else {
    createMainWindow()
  }
  setupAutoUpdater()
  setTimeout(() => { if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close() }, 250)
  return { ok: true, serverUrl: url }
})

ipcMain.handle("employee:get-config", async () => ({
  serverUrl: serverUrl || configuredServerUrl(),
  agent: await agentIdentity(),
}))

ipcMain.handle("employee:apply-server-url", async (event, value) => {
  const nextUrl = normalizeServerUrl(value)
  if (!nextUrl) return { ok: false, message: "请输入有效的服务器地址，例如 121.199.5.238:8787" }
  if (!(await serverHealthOk(nextUrl))) return { ok: false, message: "连接失败，请确认管理端已启动且网络可达" }
  saveConfig({ serverUrl: nextUrl })
  serverUrl = nextUrl
  if (mainWindow) await mainWindow.loadURL(`${serverUrl}/`)
  return { ok: true, serverUrl: nextUrl }
})

ipcMain.handle("employee:agent-status", async () => ({ identity: await agentIdentity() }))

ipcMain.handle("employee:install-agent", async (event, payload) => {
  const nextServerUrl = normalizeServerUrl(payload?.serverUrl)
  const token = String(payload?.token || "").trim()
  if (!nextServerUrl) return { ok: false, message: "请先填写有效的管理端地址" }
  if (!token) return { ok: false, message: "请填写管理员生成的一次性接入令牌" }
  const agentDir = path.join(stagingRoot, "agent")
  const installerPath = path.join(agentDir, "install-service.cmd")
  if (!fs.existsSync(installerPath)) return { ok: false, message: "安装包内没有找到 Agent 安装程序" }
  const wrapperPath = path.join(dataRoot, "install-agent.cmd")
  const wrapper = [
    "@echo off",
    "chcp 936 >nul",
    `cd /d "${agentDir}"`,
    `call install-service.cmd "${token}" "${nextServerUrl}"`,
    "pause",
    ""
  ].join("\r\n")
  fs.writeFileSync(wrapperPath, wrapper, "utf8")
  const result = await launchElevated(wrapperPath)
  return result.ok ? { ok: true, message: "已启动 Agent 安装，请在弹窗中完成安装" } : { ok: false, message: result.message || "启动安装失败" }
})

ipcMain.handle("employee:retry-connection", async () => {
  serverUrl = configuredServerUrl()
  if (!serverUrl || !(await serverHealthOk(serverUrl))) return { ok: false, message: "仍无法连接中心管理端，请检查地址和网络" }
  await loadMainContent()
  return { ok: true }
})

ipcMain.handle("employee:open-setup", () => { openSetupWindow(); return { ok: true } })

ipcMain.handle("employee:start-agent", async () => {
  const result = await new Promise((resolve) => {
    const child = spawn("sc.exe", ["start", AGENT_SERVICE_NAME], { windowsHide: true })
    let output = ""
    child.stdout?.on("data", (chunk) => { output += chunk.toString() })
    child.stderr?.on("data", (chunk) => { output += chunk.toString() })
    child.on("error", (error) => resolve({ ok: false, message: error.message }))
    child.on("close", (code) => resolve({ ok: code === 0, message: output.trim() || (code === 0 ? "" : `exit ${code}`) }))
  })
  return result
})

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on("second-instance", showMainWindow)
  app.whenReady().then(async () => {
    serverUrl = configuredServerUrl()
    createTray()
    setupAutoStart()
    const autoLoggedIn = await trySilentLogin()
    if (autoLoggedIn) {
      console.log("[employee] previous session restored")
      createMainWindow()
    } else {
      openLoginWindow()
    }
    setupAutoUpdater()
    const identity = await agentIdentity()
    if (!identity) {
      console.log("[employee] local agent not detected; open setup from tray to install it")
    } else {
      console.log(`[employee] local agent detected deviceId=${identity.deviceId}`)
    }
  })
  app.on("activate", () => {
    if (mainWindow && !mainWindow.isDestroyed()) showMainWindow()
    else if (loginWindow && !loginWindow.isDestroyed()) focusWindow(loginWindow)
    else openLoginWindow()
  })
  app.on("before-quit", () => { quitting = true })
  app.on("will-quit", () => { try { tray?.destroy() } catch {} })
}