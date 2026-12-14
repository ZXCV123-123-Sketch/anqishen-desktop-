#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const AGENT_VERSION = '0.3.0'
const AGENT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ACTIVITY_COLLECTOR = path.join(AGENT_DIR, 'collect-activity.ps1')
const DEFAULT_INTERVAL = 30
const INVENTORY_INTERVAL_MS = 5 * 60 * 1000

const parseArgs = (argv) => {
  const args = {}
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === '--once') { args.once = true; continue }
    if (value.startsWith('--')) {
      const key = value.slice(2)
      const next = argv[index + 1]
      if (next && !next.startsWith('--')) { args[key] = next; index += 1 }
      else { args[key] = true }
    }
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
const serverUrl = String(args.server || process.env.AQS_SERVER || 'http://127.0.0.1:8787').replace(/\/$/, '')
const enrollmentToken = args.enroll || process.env.AQS_ENROLL_TOKEN || ''
const intervalSeconds = Math.max(5, Number(args.interval || process.env.AQS_HEARTBEAT_INTERVAL || DEFAULT_INTERVAL))
const activityIntervalSeconds = Math.max(5, Number(args['activity-interval'] || process.env.AQS_ACTIVITY_INTERVAL || 10))
const dataDir = path.resolve(args['data-dir'] || process.env.AQS_DATA_DIR || path.join(os.homedir(), '.anqishen-agent'))
const simulateCommands = Boolean(args['command-simulation'] || process.env.AQS_COMMAND_SIMULATION === '1')
const identityPath = path.join(dataDir, 'identity.json')
fs.mkdirSync(dataDir, { recursive: true })

const readIdentity = () => {
  try {
    const identity = JSON.parse(fs.readFileSync(identityPath, 'utf8'))
    if (identity?.deviceId && identity?.agentToken) return identity
    return null
  } catch {
    return null
  }
}

const saveIdentity = (identity) => {
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2), { mode: 0o600 })
  try { fs.chmodSync(identityPath, 0o600) } catch {}
}

const getNetworkInfo = () => {
  const interfaces = os.networkInterfaces()
  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) {
        return { ip: address.address, mac: address.mac }
      }
    }
  }
  return { ip: null, mac: null }
}

const formatBytes = (bytes) => {
  if (!bytes) return null
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = Number(bytes)
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1 }
  return `${value.toFixed(unit >= 3 ? 1 : 0)} ${units[unit]}`
}

const getDiskSize = () => {
  try {
    const stats = fs.statfsSync(os.homedir())
    return formatBytes(Number(stats.bsize) * Number(stats.blocks))
  } catch {
    return null
  }
}

let cachedHardware = null
let cachedHardwareAt = 0

const collectWindowsHardware = (force = false) => {
  if (process.platform !== 'win32') return null
  if (!force && cachedHardware && Date.now() - cachedHardwareAt < 5 * 60 * 1000) return cachedHardware
  try {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(AGENT_DIR, 'collect-hardware.ps1')], {
      encoding: 'utf8',
      timeout: 60000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    }).trim()
    const hardware = output ? JSON.parse(output) : null
    if (hardware) {
      cachedHardware = hardware
      cachedHardwareAt = Date.now()
    }
    return hardware || cachedHardware
  } catch (error) {
    console.error(`[agent] hardware inventory skipped: ${error.message}`)
    return cachedHardware
  }
}

const collectSystemInfo = () => {
  const network = getNetworkInfo()
  const cpus = os.cpus()
  const hardware = collectWindowsHardware()
  const processor = hardware?.processor || cpus[0]?.model?.trim() || 'Unknown CPU'
  const architecture = hardware?.architecture || os.arch()
  const osName = hardware?.osCaption || (process.platform === 'win32' ? os.version() : `${os.type()} ${os.release()}`)
  return {
    hostname: os.hostname(),
    os: osName ? `${osName} (${architecture})` : `${os.type()} ${os.release()} (${architecture})`,
    ip: network.ip,
    mac: network.mac,
    processor,
    processorCores: [...new Set(cpus.map((cpu) => cpu.model.trim()))],
    processorPhysicalCores: hardware?.physicalCores || null,
    processorLogicalProcessors: hardware?.logicalProcessors || cpus.length,
    memory: formatBytes(hardware?.totalMemoryBytes || os.totalmem()),
    storage: hardware?.storage || getDiskSize(),
    model: hardware?.model || null,
    manufacturer: hardware?.manufacturer || null,
    motherboard: hardware?.motherboard || null,
    graphics: hardware?.graphics || null,
    networkType: process.platform === 'win32' ? 'Windows Network' : 'Network Interface',
    audioDevices: hardware?.audioDevices || [],
    opticalDrives: hardware?.opticalDrives || [],
    auxiliaryDevices: hardware?.auxiliaryDevices || [],
    architecture,
    lastBootAt: hardware?.lastBootAt || new Date(Date.now() - os.uptime() * 1000).toISOString(),
    agentVersion: AGENT_VERSION,
  }
}

const apiRequest = async (endpoint, body, identity) => {
  const headers = { 'Content-Type': 'application/json' }
  if (identity?.agentToken) headers.Authorization = `Bearer ${identity.agentToken}`
  const response = await fetch(`${serverUrl}${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `HTTP ${response.status}`)
    error.status = response.status
    throw error
  }
  return payload?.data
}

const register = async () => {
  if (!enrollmentToken) throw new Error('缺少接入令牌，请使用 --enroll 或 AQS_ENROLL_TOKEN')
  const info = collectSystemInfo()
  const deviceKey = crypto.randomUUID()
  const result = await apiRequest('/api/agent/register', {
    enrollmentToken,
    deviceKey,
    hostname: info.hostname,
    ip: info.ip,
    mac: info.mac,
    os: info.os,
    agentVersion: AGENT_VERSION,
    lastBootAt: info.lastBootAt,
  })
  const identity = { deviceId: result.deviceId, agentToken: result.agentToken, deviceKey, serverUrl }
  saveIdentity(identity)
  console.log(`[agent] registered device ${identity.deviceId}`)
  return identity
}

const sendInventory = async (identity) => {
  const info = collectSystemInfo()
  await apiRequest('/api/agent/inventory', {
    deviceId: identity.deviceId,
    ...info,
  }, identity)
  console.log('[agent] inventory sent')
}

const collectActivity = () => {
  if (process.platform !== 'win32') return null
  try {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ACTIVITY_COLLECTOR], {
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    }).trim()
    return output ? JSON.parse(output) : null
  } catch (error) {
    console.error(`[agent] activity collection skipped: ${error.message}`)
    return null
  }
}

const sendHeartbeat = async (identity, activity) => {
  const info = collectSystemInfo()
  await apiRequest('/api/agent/heartbeat', {
    deviceId: identity.deviceId,
    hostname: info.hostname,
    ip: info.ip,
    mac: info.mac,
    os: info.os,
    agentVersion: AGENT_VERSION,
    lastBootAt: info.lastBootAt,
    idleSeconds: activity?.idleSeconds || 0,
    active: activity?.active !== false,
  }, identity)
  console.log(`[agent] heartbeat ${new Date().toISOString()}`)
}

const sendActivity = async (identity, state) => {
  if (!state) return
  const endedAt = state.endedAt || Date.now()
  const durationSeconds = Math.max(1, Math.round((endedAt - state.startedAt) / 1000))
  await apiRequest('/api/agent/activity', {
    deviceId: identity.deviceId,
    appName: state.sample.appName || state.sample.processName || 'Unknown',
    processName: state.sample.processName || null,
    windowTitle: state.sample.windowTitle || null,
    startedAt: new Date(state.startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationSeconds,
    idleSeconds: state.sample.idleSeconds || 0,
    active: state.sample.active !== false,
  }, identity)
  console.log(`[agent] activity ${state.sample.appName} ${durationSeconds}s`)
}

const executeCommand = (command) => {
  if (simulateCommands) {
    return { status: 'success', result: { simulated: true, type: command.type, message: '模拟执行成功' } }
  }
  if (process.platform !== 'win32') {
    return { status: 'failed', errorMessage: '当前 Agent 仅支持 Windows 远程指令' }
  }
  if (command.type === 'shutdown') {
    execFileSync('shutdown.exe', ['/s', '/t', '5', '/c', '由安企神管理端下发关机'], { windowsHide: true, timeout: 10000 })
    return { status: 'success', result: { scheduled: true, delaySeconds: 5 } }
  }
  if (command.type === 'restart') {
    execFileSync('shutdown.exe', ['/r', '/t', '5', '/c', '由安企神管理端下发重启'], { windowsHide: true, timeout: 10000 })
    return { status: 'success', result: { scheduled: true, delaySeconds: 5 } }
  }
  if (command.type === 'lock') {
    execFileSync('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true, timeout: 10000 })
    return { status: 'success', result: { locked: true } }
  }
  if (command.type === 'unlock') {
    return { status: 'failed', errorMessage: '受 Windows 安全机制限制，当前版本不支持绕过系统登录界面远程解锁' }
  }
  return { status: 'failed', errorMessage: `不支持的指令类型：${command.type}` }
}

const pollCommand = async (identity) => {
  const response = await apiRequest('/api/agent/commands/next', { deviceId: identity.deviceId }, identity)
  const command = response?.command
  if (!command) return
  console.log(`[agent] command received: ${command.type} (${command.id})`)
  let outcome
  try {
    outcome = executeCommand(command)
  } catch (error) {
    outcome = { status: 'failed', errorMessage: error.message || '指令执行失败' }
  }
  await apiRequest(`/api/agent/commands/${encodeURIComponent(command.id)}/result`, {
    deviceId: identity.deviceId,
    status: outcome.status,
    result: outcome.result || null,
    errorMessage: outcome.errorMessage || null,
  }, identity)
  console.log(`[agent] command ${command.type}: ${outcome.status}`)
}

const startLocalIdentityServer = (identity) => {
  const allowedOrigins = new Set(['http://127.0.0.1:5173', 'http://localhost:5173', 'null'])
  const server = http.createServer((request, response) => {
    const origin = request.headers.origin
    if (origin && !allowedOrigins.has(origin)) {
      response.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'origin not allowed' }))
      return
    }
    if (origin) response.setHeader('Access-Control-Allow-Origin', origin)
    response.setHeader('Vary', 'Origin')
    response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    response.setHeader('Cache-Control', 'no-store')
    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }
    if (request.method !== 'GET' || request.url !== '/identity') {
      response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'not found' }))
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({
      deviceId: identity.deviceId,
      hostname: os.hostname(),
      agentVersion: AGENT_VERSION,
      serverUrl,
    }))
  })
  server.on('error', (error) => console.error(`[agent] local identity endpoint disabled: ${error.message}`))
  server.listen(17688, '127.0.0.1', () => console.log('[agent] local identity endpoint listening on http://127.0.0.1:17688/identity'))
  return server
}

const main = async () => {
  let identity = readIdentity()
  if (!identity) identity = await register()
  const identityServer = args.once ? null : startLocalIdentityServer(identity)

  let activityState = null
  let lastHeartbeat = 0
  let lastInventory = Date.now()
  let lastActivitySample = null

  const tick = async (force = false) => {
    const now = Date.now()
    await pollCommand(identity)
    const sample = collectActivity()
    if (sample) {
      lastActivitySample = sample
      const key = `${sample.processName || ''}|${sample.windowTitle || ''}|${sample.active ? 'active' : 'idle'}`
      if (!activityState) {
        activityState = { key, sample, startedAt: now, endedAt: now }
      } else if (activityState.key === key) {
        activityState.endedAt = now
        activityState.sample = sample
        if (now - activityState.startedAt >= 60 * 1000) {
          await sendActivity(identity, activityState)
          activityState = { key, sample, startedAt: now, endedAt: now }
        }
      } else {
        await sendActivity(identity, activityState)
        activityState = { key, sample, startedAt: now, endedAt: now }
      }
    }

    if (force || now - lastHeartbeat >= intervalSeconds * 1000) {
      await sendHeartbeat(identity, lastActivitySample)
      lastHeartbeat = now
    }
    if (force || now - lastInventory >= INVENTORY_INTERVAL_MS) {
      await sendInventory(identity)
      lastInventory = now
    }
  }

  await tick(true)
  if (args.once) {
    if (activityState) {
      activityState.endedAt = Date.now()
      await sendActivity(identity, activityState)
    }
    return
  }

  const timer = setInterval(async () => {
    try {
      await tick(false)
    } catch (error) {
      console.error(`[agent] loop failed: ${error.message}`)
      if (error.status === 401) process.exit(2)
    }
  }, activityIntervalSeconds * 1000)

  const stop = async () => {
    clearInterval(timer)
    identityServer?.close()
    try {
      if (activityState) {
        activityState.endedAt = Date.now()
        await sendActivity(identity, activityState)
      }
    } catch {}
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  console.log(`[agent] online, heartbeat every ${intervalSeconds}s, activity every ${activityIntervalSeconds}s`)
}

main().catch((error) => {
  console.error(`[agent] fatal: ${error.message}`)
  process.exit(1)
})

















