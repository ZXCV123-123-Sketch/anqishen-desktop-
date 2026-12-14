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
const now = new Date()
const iso = (offsetMs = 0) => new Date(now.getTime() + offsetMs).toISOString()
const created = []
const insertRecording = ({ status, withVideo }) => {
  const device = db.prepare('SELECT id FROM devices LIMIT 1').get()
  if (!device) throw new Error('测试需要一个设备记录')
  const id = crypto.randomUUID()
  const displayName = `录屏删除测试_${id.slice(0, 8)}`
  const directory = path.join(recordingRoot, `${displayName}_${id}`)
  const videoName = `${displayName}.mp4`
  const videoPath = withVideo ? path.join(directory, videoName) : null
  if (withVideo) {
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(videoPath, Buffer.from('test-video-content'))
  }
  db.prepare(`INSERT INTO screen_recordings (id, device_id, employee_name, display_name, mode, status, interval_minutes, duration_seconds, weekdays, time_ranges, frame_rate, started_at, expected_end_at, completed_at, frame_count, video_path, video_name, video_status, video_size, created_at)
    VALUES (?, ?, '删除测试员工', ?, 'manual', ?, 0, 10, '[]', '[]', 15, ?, ?, ?, 2, ?, ?, ?, ?, ?)`).run(id, device.id, displayName, status, iso(-60000), iso(-50000), status === 'running' ? null : iso(-40000), videoPath, videoName, withVideo ? 'ready' : 'none', withVideo ? 18 : 0, iso(-60000))
  created.push(id)
  return { id, directory, videoPath }
}
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')

  const target = insertRecording({ status: 'completed', withVideo: true })
  const remove = await api(`/api/screen-recordings/${target.id}`, { method: 'DELETE' })
  assert(remove.status === 200, `删除录屏失败：${remove.status}`)
  assert(!db.prepare('SELECT id FROM screen_recordings WHERE id = ?').get(target.id), '数据库中的录屏记录没有被删除')
  assert(!fs.existsSync(target.directory), '录屏目录没有被删除')
  assert(!fs.existsSync(target.videoPath), '录屏视频文件没有被删除')

  const running = insertRecording({ status: 'running', withVideo: false })
  const blocked = await api(`/api/screen-recordings/${running.id}`, { method: 'DELETE' })
  assert(blocked.status === 409, `录制中的任务没有被阻止：${blocked.status}`)

  const missing = await api(`/api/screen-recordings/${crypto.randomUUID()}`, { method: 'DELETE' })
  assert(missing.status === 404, `不存在的录屏没有返回 404：${missing.status}`)

  console.log(JSON.stringify({ deleteCompleted: true, recordRemoved: true, filesRemoved: true, runningBlocked: true, missingRejected: true }, null, 2))
} finally {
  for (const id of created) {
    const row = db.prepare('SELECT display_name AS displayName FROM screen_recordings WHERE id = ?').get(id)
    if (row) {
      const directory = path.join(recordingRoot, `${row.displayName}_${id}`)
      try { fs.rmSync(directory, { recursive: true, force: true }) } catch {}
      db.prepare('DELETE FROM screen_recording_frames WHERE recording_id = ?').run(id)
      db.prepare('DELETE FROM screen_recordings WHERE id = ?').run(id)
    }
  }
}