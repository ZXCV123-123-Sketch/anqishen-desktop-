import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appDir = __dirname
const projectRoot = path.resolve(appDir, '../..')
const staging = path.join(appDir, 'staging')

const assertInside = (child, parent) => {
  const c = path.resolve(child)
  const p = path.resolve(parent)
  if (c !== p && !c.startsWith(p + path.sep)) throw new Error(`refusing to touch outside ${p}: ${c}`)
}

assertInside(staging, appDir)
if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true })
fs.mkdirSync(staging, { recursive: true })

// 1. backend server code (without runtime data)
fs.cpSync(path.join(projectRoot, 'server'), path.join(staging, 'server'), {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(path.join(projectRoot, 'server'), src)
    if (!rel) return true
    if (rel === 'data' || rel.startsWith('data' + path.sep)) return false
    if (/\.(db|db-shm|db-wal)$/i.test(src)) return false
    return true
  },
})

// 2. pure JavaScript helpers imported by the server
fs.mkdirSync(path.join(staging, 'src'), { recursive: true })
for (const name of fs.readdirSync(path.join(projectRoot, 'src'))) {
  if (name.endsWith('.js')) fs.copyFileSync(path.join(projectRoot, 'src', name), path.join(staging, 'src', name))
}

// 3. built frontend
fs.cpSync(path.join(projectRoot, 'dist'), path.join(staging, 'dist'), { recursive: true })

// 4. latest agent packages for each supported platform
const agentDist = path.join(projectRoot, 'agent-go', 'dist')
const targetAgent = path.join(staging, 'agent-go', 'dist')
fs.mkdirSync(targetAgent, { recursive: true })
const compareVersionNames = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
const latestMatching = (directory, pattern) => {
  if (!fs.existsSync(directory)) return ''
  return fs.readdirSync(directory).filter((name) => pattern.test(name)).sort(compareVersionNames).at(-1) || ''
}
const platformPatterns = [
  /^anqishen-agent-windows-amd64-(.+)\.zip$/,
  /^anqishen-agent-darwin-amd64-(.+)\.zip$/,
  /^anqishen-agent-darwin-arm64-(.+)\.zip$/,
]
for (const pattern of platformPatterns) {
  const latest = latestMatching(agentDist, pattern)
  if (!latest) continue
  fs.copyFileSync(path.join(agentDist, latest), path.join(targetAgent, latest))
  const shaName = latest.replace(/\.zip$/, '.sha256')
  if (fs.existsSync(path.join(agentDist, shaName))) fs.copyFileSync(path.join(agentDist, shaName), path.join(targetAgent, shaName))
}

// 4b. unpacked agent installer for one-click Agent setup (platform specific)
const targetAgentDir = path.join(staging, "agent")
fs.mkdirSync(targetAgentDir, { recursive: true })
if (process.platform === "win32") {
  const latestAgentDir = latestMatching(agentDist, /^anqishen-agent-windows-amd64-\d+\.\d+\.\d+$/)
  if (!latestAgentDir) throw new Error("没有找到 Windows Agent 解压目录，请先运行 npm run package:agent-go")
  const unpackedAgentDir = path.join(agentDist, latestAgentDir)
  for (const name of ["anqishen-agent.exe", "install-service.cmd", "uninstall-service.cmd"]) {
    const source = path.join(unpackedAgentDir, name)
    if (!fs.existsSync(source)) throw new Error(`缺少 Agent 文件: ${source}`)
    fs.copyFileSync(source, path.join(targetAgentDir, name))
  }
} else if (process.platform === "darwin") {
  const arch = process.arch === "arm64" ? "arm64" : "amd64"
  const latestAgentDir = latestMatching(agentDist, new RegExp(`^anqishen-agent-darwin-${arch}-\\d+\\.\\d+\\.\\d+$`))
  if (!latestAgentDir) throw new Error(`没有找到 macOS ${arch} Agent 解压目录，请先在 Mac 上编译 Agent`)
  const unpackedAgentDir = path.join(agentDist, latestAgentDir)
  for (const name of ["anqishen-agent", "install-macos-agent.sh"]) {
    const source = path.join(unpackedAgentDir, name)
    if (!fs.existsSync(source)) throw new Error(`缺少 macOS Agent 文件: ${source}`)
    const targetFile = path.join(targetAgentDir, name)
    fs.copyFileSync(source, targetFile)
    fs.chmodSync(targetFile, 0o755)
  }
}

// 5. ffmpeg for video encoding
const findInPath = (command) => {
  const pathEntries = String(process.env.PATH || '').split(path.delimiter)
  for (const entry of pathEntries) {
    const candidate = path.join(entry, command)
    if (fs.existsSync(candidate)) return candidate
  }
  return ''
}
const ffmpegFileName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
const ffmpegCandidates = [
  process.env.FFMPEG_PATH,
  process.platform === "win32" ? "D:/video-studio/tools/ffmpeg/bin/ffmpeg.exe" : "",
  findInPath(ffmpegFileName),
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
].filter(Boolean)
const ffmpeg = ffmpegCandidates.find((candidate) => fs.existsSync(candidate))
if (ffmpeg) {
  fs.mkdirSync(path.join(staging, "ffmpeg"), { recursive: true })
  fs.copyFileSync(ffmpeg, path.join(staging, "ffmpeg", ffmpegFileName))
} else if (process.platform === "win32") {
  throw new Error("ffmpeg.exe not found. Set FFMPEG_PATH before packaging.")
} else {
  console.warn("ffmpeg not found. The app will use system ffmpeg for screen recording encoding.")
}

// AI provider settings are configured inside the app and stored encrypted; do not bundle .env.local

// 7. production dependencies for the embedded server
fs.writeFileSync(path.join(staging, 'package.json'), JSON.stringify({
  name: 'anqishen-desktop-runtime',
  private: true,
  type: 'module',
  dependencies: {
    express: '^5.3.0',
    ws: '^8.23.1',
  },
}, null, 2))
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: staging, stdio: 'inherit' })

const detectLanIp = () => {
  const virtualPattern = /(loopback|vmware|virtualbox|vbox|hyper-v|vethernet|wsl|wi-fi direct|microsoft wi-fi|本地连接\s*\*|bluetooth|蓝牙|pseudo|teredo|isatap)/i
  for (const [name, items] of Object.entries(os.networkInterfaces())) {
    if (virtualPattern.test(name)) continue
    for (const item of items || []) {
      if (item.family === 'IPv4' && !item.internal && item.address !== '127.0.0.1' && !item.address.startsWith('169.254.')) return item.address
    }
  }
  return ''
}
const lanIp = detectLanIp()
if (lanIp) {
  const configuredServerUrl = (process.env.AQS_SERVER_URL || process.env.AQS_DESKTOP_SERVER_URL || `http://${lanIp}:8787`).replace(/\/+$/, '')
  fs.writeFileSync(path.join(staging, 'desktop-config.json'), JSON.stringify({ serverUrl: configuredServerUrl }, null, 2))
  console.log(`desktop default server: ${configuredServerUrl}`)
}

console.log(`staging ready: ${staging}`)
console.log(`server: ${path.join(staging, 'server', 'index.js')}`)
if (ffmpeg) console.log(`ffmpeg: ${ffmpeg}`)