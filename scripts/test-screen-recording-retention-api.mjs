import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const recordingRoot = process.env.SCREEN_RECORDING_DIR || path.resolve(__dirname, '../server/data/screen-recordings')
let cookie = ''
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const device = db.prepare('SELECT id FROM devices LIMIT 1').get()
assert(device, '测试需要一个设备记录')
const id = crypto.randomUUID()
const displayName = `保留策略测试_${id.slice(0, 8)}`
const directory = path.join(recordingRoot, `${displayName}_${id}`)
const videoPath = path.join(directory, `${displayName}.mp4`)
fs.mkdirSync(directory, { recursive: true })
fs.writeFileSync(videoPath, Buffer.from('retention-test-video'))
const oldCreatedAt = new Date(Date.now() - 30 * 86400000).toISOString()
db.prepare(`INSERT INTO screen_recordings (id, device_id, employee_name, display_name, mode, status, interval_minutes, duration_seconds, weekdays, time_ranges, frame_rate, started_at, expected_end_at, completed_at, frame_count, video_path, video_name, video_status, video_size, created_at)
  VALUES (?, ?, '保留策略测试', ?, 'manual', 'completed', 0, 10, '[]', '[]', 15, ?, ?, ?, 2, ?, ?, 'ready', ?, ?)`).run(id, device.id, displayName, oldCreatedAt, oldCreatedAt, oldCreatedAt, videoPath, `${displayName}.mp4`, 20, oldCreatedAt)

try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')

  const setConfig = await api('/api/screen-recordings/config', { method: 'PATCH', body: JSON.stringify({ retentionDays: 1, maxStorageGb: 0 }) })
  assert(setConfig.status === 200, '保留策略保存失败：' + setConfig.status)
  assert(setConfig.body.data.retentionDays === 1, '保留天数没有保存')

  const storageBefore = await api('/api/screen-recordings/storage')
  assert(storageBefore.status === 200, '存储统计读取失败')
  assert(storageBefore.body.data.config.retentionDays === 1, '存储统计没有返回保留策略')

  const cleanup = await api('/api/screen-recordings/cleanup', { method: 'POST', body: '{}' })
  assert(cleanup.status === 200, '清理接口失败：' + cleanup.status)
  assert(cleanup.body.data.deleted >= 1, '没有清理过期录屏')
  assert(!db.prepare('SELECT id FROM screen_recordings WHERE id = ?').get(id), '过期录屏记录没有被删除')
  assert(!fs.existsSync(directory), '过期录屏文件没有被删除')

  const restore = await api('/api/screen-recordings/config', { method: 'PATCH', body: JSON.stringify({ retentionDays: 7, maxStorageGb: 10 }) })
  assert(restore.status === 200, '恢复默认保留策略失败')

  console.log(JSON.stringify({ storageEndpoint: true, retentionSaved: true, cleanupDeleted: cleanup.body.data.deleted, filesRemoved: true, policyRestored: true }, null, 2))
} finally {
  try { if (fs.existsSync(directory)) fs.rmSync(directory, { recursive: true, force: true }) } catch {}
  try { db.prepare('DELETE FROM screen_recording_frames WHERE recording_id = ?').run(id) } catch {}
  try { db.prepare('DELETE FROM screen_recordings WHERE id = ?').run(id) } catch {}
}