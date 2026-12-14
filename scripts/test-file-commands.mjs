import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8802
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-file-command-'))
const dbPath = path.join(tempDir, 'test.db')
const agentData = path.join(tempDir, 'agent-data')
const remoteDir = path.join(tempDir, 'remote-files')
fs.mkdirSync(remoteDir, { recursive: true })
const base = `http://127.0.0.1:${port}`
const exePath = path.resolve('agent-go/anqishen-agent.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
let cookie = ''
let server = null

const request = async (url, options = {}, auth = true) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const runAgent = async (args) => {
  const child = spawn(exePath, args, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (data) => { output += data.toString() })
  child.stderr.on('data', (data) => { output += data.toString() })
  const exitCode = await new Promise((resolve) => child.once('exit', resolve))
  return { exitCode, output }
}
const runCommand = async (type, payload) => {
  const created = await request(`/api/devices/${deviceId}/commands`, { method: 'POST', body: JSON.stringify({ type, payload }) })
  assert(created.status === 201, `${type} 指令创建失败：${created.body?.error?.message}`)
  const run = await runAgent(['--server', base, '--data-dir', agentData, '--once'])
  assert(run.exitCode === 0, `${type} Agent 执行失败：${run.output}`)
  const commands = await request(`/api/devices/${deviceId}/commands`)
  const command = commands.body.data.commands.find((item) => item.id === created.body.data.id)
  assert(command?.status === 'succeeded', `${type} 未成功：${command?.errorMessage || command?.status}`)
  return command.result
}

let deviceId = ''
try {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, API_PORT: String(port), DB_PATH: dbPath, ADMIN_PASSWORD: 'admin123', FILE_DISTRIBUTION_DIR: path.join(tempDir, 'distributions'), AGENT_FILE_UPLOAD_PATH: remoteDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverError = ''
  server.stderr.on('data', (data) => { serverError += data.toString() })
  let ready = false
  for (let index = 0; index < 50; index += 1) {
    await sleep(120)
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
  }
  assert(ready, `测试 API 未启动：${serverError}`)

  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, false)
  const department = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '文件指令测试部门', parentId: 'company' }) })
  const enrollment = await request('/api/agent-enrollments', { method: 'POST', body: JSON.stringify({ departmentId: department.body.data.id, expiresInMinutes: 10 }) })
  const firstRun = await runAgent(['--server', base, '--enroll', enrollment.body.data.enrollmentToken, '--data-dir', agentData, '--once'])
  assert(firstRun.exitCode === 0, `Agent 注册失败：${firstRun.output}`)
  const identity = JSON.parse(fs.readFileSync(path.join(agentData, 'identity.json'), 'utf8'))
  deviceId = identity.deviceId

  fs.writeFileSync(path.join(remoteDir, 'existing.txt'), 'existing-file', 'utf8')
  const list = await runCommand('file-list', { path: remoteDir })
  assert(list.entries.some((entry) => entry.name === 'existing.txt' && !entry.isDirectory), '目录列表未返回测试文件')

  const uploadContent = Buffer.from('uploaded-by-test', 'utf8').toString('base64')
  const upload = await runCommand('file-upload', { path: remoteDir, fileName: 'uploaded.txt', contentBase64: uploadContent })
  assert(upload.fileName === 'uploaded.txt', '上传结果文件名不正确')
  assert(fs.readFileSync(path.join(remoteDir, 'uploaded.txt'), 'utf8') === 'uploaded-by-test', '上传文件内容不正确')

  const download = await runCommand('file-download', { path: path.join(remoteDir, 'uploaded.txt') })
  assert(Buffer.from(download.contentBase64, 'base64').toString('utf8') === 'uploaded-by-test', '下载文件内容不正确')

  const distributedContent = 'distributed-via-agent-download'
  const distribution = await request('/api/file-distributions', {
    method: 'POST',
    body: JSON.stringify({ fileName: 'distributed.txt', contentBase64: Buffer.from(distributedContent, 'utf8').toString('base64'), departmentIds: [], employeeIds: [deviceId] }),
  })
  assert(distribution.status === 201, `文件分发创建失败：${distribution.body?.error?.message}`)
  assert(distribution.body.data.deviceRecipients?.[0]?.status === 'queued', '文件分发未进入 Agent 待执行队列')
  const pendingCommands = await request(`/api/devices/${deviceId}/commands`)
  const distributionCommand = pendingCommands.body.data.commands.find((item) => item.id === distribution.body.data.deviceRecipients[0].commandId)
  assert(distributionCommand?.payload?.distributionId === distribution.body.data.id, '文件分发指令未使用分发记录引用')
  assert(!('contentBase64' in (distributionCommand?.payload || {})), '文件分发指令仍重复保存 Base64 内容')

  const distributionRun = await runAgent(['--server', base, '--data-dir', agentData, '--once'])
  assert(distributionRun.exitCode === 0, `文件分发 Agent 执行失败：${distributionRun.output}`)
  const completedCommands = await request(`/api/devices/${deviceId}/commands`)
  const completedDistributionCommand = completedCommands.body.data.commands.find((item) => item.id === distributionCommand.id)
  assert(completedDistributionCommand?.status === 'succeeded', `文件分发指令未成功：${completedDistributionCommand?.errorMessage || completedDistributionCommand?.status}`)
  assert(fs.readFileSync(path.join(remoteDir, 'distributed.txt'), 'utf8') === distributedContent, 'Agent 下载分发文件内容不正确')

  console.log(JSON.stringify({
    directoryListing: true,
    upload: true,
    download: true,
    distributionDownload: true,
    distributionCommandReference: true,
    entries: list.entries.length,
    uploadedSize: download.size,
    errors: [],
  }, null, 2))
} finally {
  if (server) {
    server.kill()
    await new Promise((resolve) => server.once('exit', resolve))
  }
  fs.rmSync(tempDir, { recursive: true, force: true })
}
