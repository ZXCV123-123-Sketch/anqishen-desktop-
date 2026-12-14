import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let departmentId = null
let deviceId = null
const commandIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `系统升级测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: `系统升级测试终端-${suffix}`, departmentId, ip: '10.77.7.21', os: 'Windows 11', online: true }) })
  deviceId = device.body.data.id
  db.prepare("UPDATE devices SET agent_enrolled_at = ?, agent_token_hash = ?, agent_version = ?, online = 1, last_seen_at = ?, updated_at = ? WHERE id = ?").run(new Date().toISOString(), `test-token-${suffix}`, '0.0.1', new Date().toISOString(), new Date().toISOString(), deviceId)

  const snapshot = await api('/api/system-upgrade')
  assert(snapshot.status === 200, '系统升级信息读取失败')
  assert(snapshot.body.data.latestPackage?.version, '没有识别到最新 Agent 安装包')
  assert(snapshot.body.data.consoleVersion, '没有返回控制台版本')
  const testDevice = snapshot.body.data.devices.find((item) => item.id === deviceId)
  assert(testDevice && testDevice.versionState === 'outdated', '版本落后终端没有正确识别')
  assert(snapshot.body.data.versionCounts['0.0.1'] >= 1, '版本分布没有包含测试终端')
  db.prepare('UPDATE devices SET agent_version = ? WHERE id = ?').run(`${snapshot.body.data.latestPackage.version}-go`, deviceId)
  const currentSnapshot = await api('/api/system-upgrade')
  assert(currentSnapshot.body.data.devices.find((item) => item.id === deviceId)?.versionState === 'current', '带 -go 后缀的最新版本没有正确识别')
  db.prepare('UPDATE devices SET agent_version = ? WHERE id = ?').run('0.0.1', deviceId)

  const empty = await api('/api/system-upgrade/agents', { method: 'POST', body: JSON.stringify({ deviceIds: [] }) })
  assert(empty.status === 400, '空升级列表没有被拒绝')
  const upgrade = await api('/api/system-upgrade/agents', { method: 'POST', body: JSON.stringify({ deviceIds: [deviceId] }) })
  assert(upgrade.status === 201 && upgrade.body.data.count === 1, '批量升级指令下发失败')
  const command = upgrade.body.data.commands[0]
  commandIds.push(command.id)
  assert(command.type === 'agent-upgrade' && command.payload.version === snapshot.body.data.latestPackage.version, '升级指令版本或类型不正确')

  const after = await api('/api/system-upgrade')
  const upgradingDevice = after.body.data.devices.find((item) => item.id === deviceId)
  assert(['pending', 'delivered'].includes(upgradingDevice.upgradeState), '终端升级中状态没有同步')
  const history = after.body.data.commands.find((item) => item.id === command.id)
  assert(history && history.deviceName.includes(`系统升级测试终端-${suffix}`), '升级记录没有返回测试终端')

  console.log(JSON.stringify({ upgradeSnapshot: true, latestPackage: true, versionDistribution: true, outdatedDetection: true, emptySelectionRejected: true, batchUpgradeCommand: true, upgradingState: true, upgradeHistory: true }, null, 2))
} finally {
  commandIds.forEach((id) => db.prepare('DELETE FROM agent_commands WHERE id = ?').run(id))
  if (deviceId) db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId)
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
