import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, getDevicePresence, listDevices } from './database.js'
import { isWithinWorkHours } from './workHours.js'

const serverDirectory = path.dirname(fileURLToPath(import.meta.url))
const recordingRoot = process.env.SCREEN_RECORDING_DIR || path.resolve(serverDirectory, 'data/screen-recordings')
const CONFIG_KEY = 'screen_recording_config'
const DEFAULT_FRAME_RATE = 15
const VIDEO_ENCODE_TIMEOUT_MS = 5 * 60 * 1000
const DEFAULT_TIME_RANGES = [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '19:00' }]
const DEFAULT_CONFIG = {
  enabled: false,
  mode: 'scheduled',
  intervalMinutes: 1,
  durationSeconds: 60,
  weekdays: [1, 2, 3, 4, 5],
  timeRanges: DEFAULT_TIME_RANGES,
  frameRate: DEFAULT_FRAME_RATE,
  retentionDays: 7,
  maxStorageGb: 10,
}

db.exec(`
  CREATE TABLE IF NOT EXISTS screen_recordings (
    id TEXT PRIMARY KEY,
    device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
    employee_name TEXT,
    display_name TEXT,
    mode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    interval_minutes INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    weekdays TEXT NOT NULL DEFAULT '[]',
    time_ranges TEXT NOT NULL DEFAULT '[]',
    frame_rate INTEGER NOT NULL DEFAULT 15,
    started_at TEXT NOT NULL,
    expected_end_at TEXT NOT NULL,
    completed_at TEXT,
    frame_count INTEGER NOT NULL DEFAULT 0,
    video_path TEXT,
    video_name TEXT,
    video_status TEXT NOT NULL DEFAULT 'none',
    video_size INTEGER NOT NULL DEFAULT 0,
    video_error TEXT,
    error_message TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS screen_recording_frames (
    id TEXT PRIMARY KEY,
    recording_id TEXT NOT NULL REFERENCES screen_recordings(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    captured_at TEXT NOT NULL,
    display_name TEXT,
    format TEXT,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    source_width INTEGER NOT NULL DEFAULT 0,
    source_height INTEGER NOT NULL DEFAULT 0,
    stored_path TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS screen_recording_device_state (
    device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    last_finished_at TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_screen_recordings_time ON screen_recordings(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_screen_recordings_device ON screen_recordings(device_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_screen_recording_frames_time ON screen_recording_frames(recording_id, captured_at);
`)

const existingRecordingColumns = new Set(db.prepare('PRAGMA table_info(screen_recordings)').all().map((column) => column.name))
if (!existingRecordingColumns.has('display_name')) db.exec('ALTER TABLE screen_recordings ADD COLUMN display_name TEXT')
if (!existingRecordingColumns.has('time_ranges')) db.exec("ALTER TABLE screen_recordings ADD COLUMN time_ranges TEXT NOT NULL DEFAULT '[]'")
if (!existingRecordingColumns.has('frame_rate')) db.exec('ALTER TABLE screen_recordings ADD COLUMN frame_rate INTEGER NOT NULL DEFAULT 15')
if (!existingRecordingColumns.has('interval_minutes')) db.exec('ALTER TABLE screen_recordings ADD COLUMN interval_minutes INTEGER NOT NULL DEFAULT 0')
if (!existingRecordingColumns.has('duration_seconds')) db.exec('ALTER TABLE screen_recordings ADD COLUMN duration_seconds INTEGER NOT NULL DEFAULT 0')
if (!existingRecordingColumns.has('video_path')) db.exec('ALTER TABLE screen_recordings ADD COLUMN video_path TEXT')
if (!existingRecordingColumns.has('video_name')) db.exec('ALTER TABLE screen_recordings ADD COLUMN video_name TEXT')
if (!existingRecordingColumns.has('video_status')) db.exec("ALTER TABLE screen_recordings ADD COLUMN video_status TEXT NOT NULL DEFAULT 'none'")
if (!existingRecordingColumns.has('video_size')) db.exec('ALTER TABLE screen_recordings ADD COLUMN video_size INTEGER NOT NULL DEFAULT 0')
if (!existingRecordingColumns.has('video_error')) db.exec('ALTER TABLE screen_recordings ADD COLUMN video_error TEXT')
const existingFrameColumns = new Set(db.prepare('PRAGMA table_info(screen_recording_frames)').all().map((column) => column.name))
if (!existingFrameColumns.has('display_name')) db.exec('ALTER TABLE screen_recording_frames ADD COLUMN display_name TEXT')

const nowIso = () => new Date().toISOString()
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
const safeInt = (value, fallback) => Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback
const normalizeMode = (value) => value === 'auto' ? 'auto' : 'scheduled'
const safeFileName = (value, fallback = '未绑定员工') => {
  const text = String(value || fallback).replace(/[<>:"/\\|?*]/g, '_').replace(/\s+/g, ' ').trim()
  return text.slice(0, 80) || fallback
}
const formatShanghaiFileNameTime = (value = new Date()) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return formatShanghaiFileNameTime(new Date())
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return values.year + '-' + values.month + '-' + values.day + '_' + values.hour + '-' + values.minute + '-' + values.second
}
export const buildRecordingDisplayName = (employeeName, startedAt, durationSeconds, mode) => safeFileName(employeeName) + '_' + formatShanghaiFileNameTime(startedAt) + '_' + (mode === 'auto' ? '自动录屏' : mode === 'manual' ? '手动录屏' : '定时录屏') + '_' + durationSeconds + '秒'
export const createFrameFileName = (displayName, capturedAt, frameNumber, format) => displayName + '_' + formatShanghaiFileNameTime(capturedAt) + '_第' + String(frameNumber).padStart(4, '0') + '帧.' + format

const minutesFromTime = (value) => {
  const match = String(value || '').match(/^(\d{2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1]); const minute = Number(match[2])
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 ? hour * 60 + minute : null
}
const normalizeTimeRanges = (value) => {
  if (!Array.isArray(value)) return []
  return value.map((range) => ({ start: String(range?.start || '').trim(), end: String(range?.end || '').trim() })).filter((range) => range.start && range.end).slice(0, 12)
}
const asWeekdays = (value) => !Array.isArray(value) ? [] : [...new Set(value.map((day) => safeInt(day, 0)).filter((day) => day >= 1 && day <= 7))].sort((a, b) => a - b)
const shanghaiWeekday = (date = new Date()) => {
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(date)
  return ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[weekday] || 0
}
const shanghaiMinutes = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return Number(values.hour) * 60 + Number(values.minute)
}
const normalizeConfig = (payload = {}, base = DEFAULT_CONFIG) => ({
  enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : base.enabled,
  mode: normalizeMode(payload.mode !== undefined ? payload.mode : base.mode),
  weekdays: asWeekdays(payload.weekdays !== undefined ? payload.weekdays : base.weekdays),
  timeRanges: normalizeTimeRanges(payload.timeRanges !== undefined ? payload.timeRanges : base.timeRanges),
  frameRate: clamp(safeInt(payload.frameRate, base.frameRate), 1, 60),
  intervalMinutes: clamp(safeInt(payload.intervalMinutes !== undefined ? payload.intervalMinutes : payload.intervalSeconds !== undefined ? Number(payload.intervalSeconds) / 60 : base.intervalMinutes, base.intervalMinutes), 1, 1440),
  durationSeconds: clamp(safeInt(payload.durationSeconds, base.durationSeconds), 1, 3600),
  retentionDays: clamp(safeInt(payload.retentionDays !== undefined ? payload.retentionDays : base.retentionDays, base.retentionDays), 0, 365),
  maxStorageGb: clamp(safeInt(payload.maxStorageGb !== undefined ? payload.maxStorageGb : base.maxStorageGb, base.maxStorageGb), 0, 500),
})
const validateConfig = (config) => {
  if (config.intervalMinutes < 1 || config.intervalMinutes > 1440) throw new Error('录屏间隔必须在 1 到 1440 分钟之间')
  if (config.durationSeconds < 1 || config.durationSeconds > 3600) throw new Error('每次录制时长必须在 1 到 3600 秒之间')
  if (config.frameRate < 1 || config.frameRate > 60) throw new Error('录屏帧率必须在 1 到 60 帧之间')
  if (config.retentionDays < 0 || config.retentionDays > 365) throw new Error('录屏保留天数必须在 0 到 365 之间（0 表示不限制）')
  if (config.maxStorageGb < 0 || config.maxStorageGb > 500) throw new Error('录屏最大存储必须在 0 到 500 GB 之间（0 表示不限制）')
  if (config.mode === 'scheduled' && !config.weekdays.length) throw new Error('定时模式至少选择一天录制日期')
  if (config.mode === 'scheduled' && !config.timeRanges.length) throw new Error('定时模式至少设置一个录制时间段')
  for (const range of config.timeRanges) {
    const start = minutesFromTime(range.start)
    const end = minutesFromTime(range.end)
    if (start === null || end === null) throw new Error('录制时间必须使用 HH:MM 格式')
    if (start >= end) throw new Error('录制时间段的结束时间必须晚于开始时间')
  }
  return config
}
export function getScreenRecordingConfig() {
  const stored = db.prepare('SELECT value FROM system_settings WHERE id = ?').get(CONFIG_KEY)
  if (!stored?.value) return { ...DEFAULT_CONFIG, weekdays: [...DEFAULT_CONFIG.weekdays], timeRanges: DEFAULT_TIME_RANGES.map((range) => ({ ...range })) }
  try { return normalizeConfig(JSON.parse(stored.value)) } catch { return { ...DEFAULT_CONFIG, weekdays: [...DEFAULT_CONFIG.weekdays], timeRanges: DEFAULT_TIME_RANGES.map((range) => ({ ...range })) } }
}
export function saveScreenRecordingConfig(payload) {
  const current = getScreenRecordingConfig()
  const rawInterval = payload.intervalMinutes !== undefined ? Number(payload.intervalMinutes) : payload.intervalSeconds !== undefined ? Number(payload.intervalSeconds) / 60 : current.intervalMinutes
  const rawDuration = payload.durationSeconds !== undefined ? Number(payload.durationSeconds) : current.durationSeconds
  const rawFrameRate = payload.frameRate !== undefined ? Number(payload.frameRate) : current.frameRate
  if (!Number.isFinite(rawInterval) || rawInterval < 1 || rawInterval > 1440) throw new Error('录屏间隔必须是 1 到 1440 之间的整数')
  if (!Number.isFinite(rawDuration) || rawDuration < 1 || rawDuration > 3600) throw new Error('每次录制时长必须是 1 到 3600 之间的整数')
  if (!Number.isFinite(rawFrameRate) || rawFrameRate < 1 || rawFrameRate > 60) throw new Error('录屏帧率必须是 1 到 60 之间的整数')
  if (!Number.isInteger(rawInterval) || !Number.isInteger(rawDuration) || !Number.isInteger(rawFrameRate)) throw new Error('录屏间隔、录制时长和帧率必须是整数')
  const config = validateConfig(normalizeConfig(payload, current))
  db.prepare(`INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(CONFIG_KEY, JSON.stringify(config), nowIso())
  return config
}
export function getScreenRecordingStorageStats() {
  const row = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(video_size), 0) AS totalSize FROM screen_recordings WHERE video_status = 'ready'").get()
  return { count: Number(row?.count || 0), totalSize: Number(row?.totalSize || 0) }
}

export function cleanupScreenRecordings() {
  const config = getScreenRecordingConfig()
  const deleted = []
  if (config.retentionDays > 0) {
    const cutoff = new Date(Date.now() - config.retentionDays * 86400000).toISOString()
    const stale = db.prepare("SELECT id FROM screen_recordings WHERE status <> 'running' AND created_at < ?").all(cutoff)
    for (const item of stale) {
      const result = deleteScreenRecording(item.id)
      if (result) deleted.push(item.id)
    }
  }
  if (config.maxStorageGb > 0) {
    const limit = config.maxStorageGb * 1024 * 1024 * 1024
    let stats = getScreenRecordingStorageStats()
    while (stats.totalSize > limit) {
      const oldest = db.prepare("SELECT id FROM screen_recordings WHERE status <> 'running' AND video_status = 'ready' ORDER BY created_at ASC LIMIT 1").get()
      if (!oldest) break
      const result = deleteScreenRecording(oldest.id)
      if (!result) break
      deleted.push(oldest.id)
      stats = getScreenRecordingStorageStats()
    }
  }
  return { deleted: deleted.length, ids: deleted, stats: getScreenRecordingStorageStats(), retentionDays: config.retentionDays, maxStorageGb: config.maxStorageGb }
}

export function getScreenRecordingRecordById(id) {
  const row = db.prepare(`SELECT id, device_id AS deviceId, employee_name AS employeeName, display_name AS displayName, mode, status, interval_minutes AS intervalMinutes, duration_seconds AS durationSeconds, frame_rate AS frameRate, time_ranges AS timeRanges, started_at AS startedAt, completed_at AS completedAt, frame_count AS frameCount, video_path AS videoPath, video_name AS videoName, video_status AS videoStatus, video_size AS videoSize, video_error AS videoError FROM screen_recordings WHERE id = ?`).get(String(id || ''))
  if (!row) return null
  let timeRanges = []
  try { timeRanges = JSON.parse(row.timeRanges || '[]') } catch {}
  return { ...row, timeRanges, employeeName: row.employeeName || '未绑定员工', displayName: row.displayName || buildRecordingDisplayName(row.employeeName, row.startedAt, row.durationSeconds, row.mode), videoUrl: row.videoStatus === 'ready' ? '/api/screen-recordings/' + encodeURIComponent(row.id) + '/video' : null }
}
export function listScreenRecordingFrames(recordingId) {
  return db.prepare(`SELECT id, recording_id AS recordingId, captured_at AS capturedAt, display_name AS displayName, format, width, height FROM screen_recording_frames WHERE recording_id = ? ORDER BY captured_at, created_at`).all(String(recordingId || '')).map((row) => ({ ...row, url: '/api/screen-recordings/frames/' + encodeURIComponent(row.id) + '/image' }))
}
export function getScreenRecordingFrameById(id) {
  return db.prepare(`SELECT id, recording_id AS recordingId, device_id AS deviceId, captured_at AS capturedAt, display_name AS displayName, format, stored_path AS storedPath FROM screen_recording_frames WHERE id = ?`).get(String(id || '')) || null
}
export function listScreenRecordingRecords({ limit = 100 } = {}) {
  const safeLimit = clamp(safeInt(limit, 100), 1, 300)
  return db.prepare(`SELECT id, device_id AS deviceId, employee_name AS employeeName, display_name AS displayName, mode, status,
      interval_minutes AS intervalMinutes, duration_seconds AS durationSeconds, frame_rate AS frameRate, time_ranges AS timeRanges,
      started_at AS startedAt, expected_end_at AS expectedEndAt, completed_at AS completedAt, frame_count AS frameCount, video_path AS videoPath, video_name AS videoName, video_status AS videoStatus, video_size AS videoSize, video_error AS videoError, error_message AS errorMessage, created_at AS createdAt
    FROM screen_recordings ORDER BY created_at DESC LIMIT ?`).all(safeLimit).map((row) => {
    let timeRanges = []
    try { timeRanges = JSON.parse(row.timeRanges || '[]') } catch {}
    return { ...row, timeRanges, employeeName: row.employeeName || '未绑定员工', displayName: row.displayName || buildRecordingDisplayName(row.employeeName, row.startedAt, row.durationSeconds, row.mode), videoUrl: row.videoStatus === 'ready' ? '/api/screen-recordings/' + encodeURIComponent(row.id) + '/video' : null }
  })
}

const sessions = new Map()
const lastFinished = new Map()
let lastConfigSignature = ''
const setLastFinished = (deviceId, finishedAt = nowIso()) => {
  if (!deviceId) return
  const finishedAtMs = new Date(finishedAt).getTime()
  if (Number.isFinite(finishedAtMs)) lastFinished.set(deviceId, finishedAtMs)
  db.prepare(`INSERT INTO screen_recording_device_state (device_id, last_finished_at, updated_at)
    VALUES (?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET last_finished_at = excluded.last_finished_at, updated_at = excluded.updated_at`)
    .run(deviceId, finishedAt, nowIso())
}
const getLastFinished = (deviceId) => {
  if (lastFinished.has(deviceId)) return lastFinished.get(deviceId)
  const row = db.prepare('SELECT last_finished_at AS lastFinishedAt FROM screen_recording_device_state WHERE device_id = ?').get(deviceId)
  const value = row?.lastFinishedAt ? new Date(row.lastFinishedAt).getTime() : NaN
  if (!Number.isFinite(value)) return null
  lastFinished.set(deviceId, value)
  return value
}
const recordingDirectory = (recordingId, displayName = '') => path.join(recordingRoot, displayName ? displayName + '_' + recordingId : recordingId)
const ensureRecordingDirectory = (recordingId, displayName = '') => { fs.mkdirSync(recordingDirectory(recordingId, displayName), { recursive: true }); return recordingDirectory(recordingId, displayName) }
const migrateExistingRecordingNames = () => {
  const records = db.prepare('SELECT id, employee_name AS employeeName, mode, duration_seconds AS durationSeconds, started_at AS startedAt, display_name AS displayName FROM screen_recordings').all()
  for (const recording of records) {
    const displayName = recording.displayName || buildRecordingDisplayName(recording.employeeName, recording.startedAt, recording.durationSeconds, recording.mode)
    if (!recording.displayName) db.prepare('UPDATE screen_recordings SET display_name = ? WHERE id = ?').run(displayName, recording.id)
    const frames = db.prepare('SELECT id, captured_at AS capturedAt, format, stored_path AS storedPath FROM screen_recording_frames WHERE recording_id = ? ORDER BY captured_at, created_at').all(recording.id)
    if (!frames.length) continue
    const oldDirectory = path.join(recordingRoot, recording.id)
    const newDirectory = recordingDirectory(recording.id, displayName)
    if (oldDirectory !== newDirectory && fs.existsSync(oldDirectory) && !fs.existsSync(newDirectory)) { try { fs.renameSync(oldDirectory, newDirectory) } catch {} }
    fs.mkdirSync(newDirectory, { recursive: true })
    const availableFiles = fs.readdirSync(newDirectory).filter((name) => /\.(jpg|jpeg|png)$/i.test(name))
    const usedFiles = new Set()
    frames.forEach((frame, index) => {
      const format = String(frame.format || path.extname(frame.storedPath).replace('.', '') || 'jpg').toLowerCase()
      const frameName = createFrameFileName(displayName, frame.capturedAt, index + 1, format)
      const newPath = path.join(newDirectory, frameName)
      if (fs.existsSync(newPath)) { usedFiles.add(frameName); db.prepare('UPDATE screen_recording_frames SET display_name = ?, stored_path = ? WHERE id = ?').run(frameName, newPath, frame.id); return }
      let sourcePath = frame.storedPath && fs.existsSync(frame.storedPath) ? frame.storedPath : ''
      if (!sourcePath) sourcePath = availableFiles.map((name) => path.join(newDirectory, name)).find((pathName) => !usedFiles.has(path.basename(pathName)) && path.basename(pathName).startsWith('frame-')) || ''
      if (!sourcePath) sourcePath = availableFiles.map((name) => path.join(newDirectory, name)).find((pathName) => !usedFiles.has(path.basename(pathName))) || ''
      if (sourcePath) { try { fs.renameSync(sourcePath, newPath); usedFiles.add(frameName) } catch {} }
      db.prepare('UPDATE screen_recording_frames SET display_name = ?, stored_path = ? WHERE id = ?').run(frameName, newPath, frame.id)
    })
  }
}
migrateExistingRecordingNames()

const markRecording = (recordingId, status, errorMessage = null) => db.prepare("UPDATE screen_recordings SET status = ?, completed_at = ?, error_message = ? WHERE id = ? AND status = 'running'").run(status, nowIso(), errorMessage, recordingId)
const ffmpegExecutable = process.env.FFMPEG_PATH || 'ffmpeg'
const encodeRecordingVideo = (recordingId) => {
  const recording = db.prepare('SELECT id, display_name AS displayName, frame_rate AS frameRate, frame_count AS frameCount, duration_seconds AS durationSeconds, status, started_at AS startedAt, completed_at AS completedAt FROM screen_recordings WHERE id = ?').get(recordingId)
  const frames = db.prepare('SELECT stored_path AS storedPath, captured_at AS capturedAt FROM screen_recording_frames WHERE recording_id = ? ORDER BY captured_at, created_at').all(recordingId)
  if (!recording || frames.length < 2) {
    db.prepare("UPDATE screen_recordings SET video_status = 'failed', video_error = ? WHERE id = ?").run('录屏帧不足，无法生成视频', recordingId)
    return
  }
  const directory = path.dirname(frames[0].storedPath)
  const outputName = recording.displayName + '.mp4'
  const outputPath = path.join(directory, outputName)
  const listPath = path.join(directory, '.frames.txt')
  const fps = recording.frameRate || 15
  const targetDuration = recording.status === 'completed' ? Number(recording.durationSeconds || 0) : Math.max(1, Math.round((new Date(recording.completedAt || nowIso()) - new Date(recording.startedAt)) / 1000))
  const targetDurationMs = Math.max(1, targetDuration) * 1000
  const startedAtMs = new Date(recording.startedAt).getTime()
  const targetEndMs = startedAtMs + targetDurationMs
  const defaultDuration = 1 / fps
  const lines = []
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index]
    const framePath = frame.storedPath.replace(/\\/g, '/').replace(/'/g, "'\\''")
    const capturedMs = new Date(frame.capturedAt).getTime()
    const nextMs = index + 1 < frames.length ? new Date(frames[index + 1].capturedAt).getTime() : targetEndMs
    let durationSeconds = Number.isFinite(capturedMs) && Number.isFinite(nextMs) && nextMs > capturedMs ? (nextMs - capturedMs) / 1000 : defaultDuration
    if (index === 0 && Number.isFinite(capturedMs) && capturedMs > startedAtMs) durationSeconds += (capturedMs - startedAtMs) / 1000
    durationSeconds = Math.max(1 / 120, Math.min(Math.max(targetDuration, defaultDuration), durationSeconds))
    lines.push("file '" + framePath + "'")
    lines.push('duration ' + durationSeconds.toFixed(6))
  }
  const lastFrame = frames.at(-1)
  lines.push("file '" + lastFrame.storedPath.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'")
  const listContent = lines.join('\n') + '\n'
  fs.writeFileSync(listPath, listContent, 'utf8')
  try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath) } catch {}
  db.prepare("UPDATE screen_recordings SET video_status = 'processing', video_name = ?, video_error = NULL WHERE id = ?").run(outputName, recordingId)
  const child = spawn(ffmpegExecutable, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-t', String(targetDuration), '-r', String(recording.frameRate || 15), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath], { windowsHide: true })
  let stderr = ''
  let settled = false
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    stderr += '\nFFmpeg 编码超时（5 分钟），已强制终止进程'
    child.kill('SIGKILL')
  }, VIDEO_ENCODE_TIMEOUT_MS)
  child.stderr.on('data', (chunk) => { stderr += chunk.toString().slice(0, 4000) })
  child.on('error', (error) => {
    if (settled) return
    settled = true
    clearTimeout(timeout)
    db.prepare("UPDATE screen_recordings SET video_status = 'failed', video_error = ? WHERE id = ?").run(error.message.slice(0, 2000), recordingId)
    try { fs.unlinkSync(listPath) } catch {}
  })
  child.on('close', (code) => {
    if (settled) return
    settled = true
    clearTimeout(timeout)
    try { fs.unlinkSync(listPath) } catch {}
    if (!timedOut && code === 0 && fs.existsSync(outputPath)) {
      db.prepare("UPDATE screen_recordings SET video_status = 'ready', video_path = ?, video_name = ?, video_size = ?, video_error = NULL WHERE id = ?").run(outputPath, outputName, fs.statSync(outputPath).size, recordingId)
      for (const frame of frames) { try { if (frame.storedPath && fs.existsSync(frame.storedPath)) fs.unlinkSync(frame.storedPath) } catch {} }
      db.prepare('DELETE FROM screen_recording_frames WHERE recording_id = ?').run(recordingId)
    } else {
      db.prepare("UPDATE screen_recordings SET video_status = 'failed', video_error = ? WHERE id = ?").run((stderr || 'FFmpeg 编码失败').slice(0, 2000), recordingId)
    }
  })
}
const finalizeRecording = (recordingId, status, errorMessage = null) => {
  const updated = markRecording(recordingId, status, errorMessage)
  if (updated.changes === 0) return false
  const record = db.prepare('SELECT device_id AS deviceId, mode FROM screen_recordings WHERE id = ?').get(recordingId)
  if (record?.deviceId && record.mode !== 'manual') setLastFinished(record.deviceId)
  const frameCount = db.prepare('SELECT frame_count AS frameCount FROM screen_recordings WHERE id = ?').get(recordingId)?.frameCount || 0
  if (frameCount >= 2) encodeRecordingVideo(recordingId)
  return true
}
const stopSession = (session, notifyAgent, cancelMessage = '录屏已停止') => {
  stopStream(session, notifyAgent)
  const naturallyCompleted = Date.now() >= session.expectedEndAt
  finalizeRecording(session.recordingId, naturallyCompleted ? 'completed' : 'cancelled', naturallyCompleted ? null : cancelMessage)
}

const startSession = (device, config, presence, now, mode) => {
  const id = crypto.randomUUID()
  const durationSeconds = config.durationSeconds
  const startedAt = now.toISOString()
  const employeeName = presence?.displayName || '未绑定员工'
  const displayName = buildRecordingDisplayName(employeeName, startedAt, durationSeconds, mode)
  const expectedEndAt = new Date(now.getTime() + durationSeconds * 1000).toISOString()
  db.prepare(`INSERT INTO screen_recordings (id, device_id, employee_name, display_name, mode, status, interval_minutes, duration_seconds, weekdays, time_ranges, frame_rate, started_at, expected_end_at, created_at)
    VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, device.id, employeeName, displayName, mode, config.intervalMinutes, durationSeconds, JSON.stringify(mode === 'auto' ? [] : config.weekdays), JSON.stringify(mode === 'auto' ? [] : config.timeRanges), config.frameRate, startedAt, expectedEndAt, startedAt)
  const session = { recordingId: id, deviceId: device.id, mode, frameRate: config.frameRate, startedAt: now.getTime(), expectedEndAt: new Date(expectedEndAt).getTime() }
  sessions.set(device.id, session)
  return session
}
const startStream = (session, notifyAgent) => {
  session.lastStreamStartedAt = Date.now()
  if (notifyAgent) notifyAgent(session.deviceId, { type: 'screen-stream-start', streamId: 'screen-recording:' + session.recordingId, fps: session.frameRate })
}
const stopStream = (session, notifyAgent) => {
  if (notifyAgent) notifyAgent(session.deviceId, { type: 'screen-stream-stop', streamId: 'screen-recording:' + session.recordingId })
}
export function recordScreenRecordingFrame(recordingId, result = {}, expectedDeviceId = '') {
  const recording = db.prepare('SELECT id, device_id AS deviceId, employee_name AS employeeName, display_name AS displayName, mode, duration_seconds AS durationSeconds, started_at AS startedAt, expected_end_at AS expectedEndAt, frame_count AS frameCount, status FROM screen_recordings WHERE id = ?').get(String(recordingId || ''))
  if (!recording || recording.status !== 'running' || !result?.imageBase64 || (expectedDeviceId && recording.deviceId !== expectedDeviceId)) return false
  const format = String(result.format || 'jpeg').toLowerCase() === 'png' ? 'png' : 'jpg'
  const buffer = Buffer.from(String(result.imageBase64), 'base64')
  if (!buffer.length || buffer.length > 25 * 1024 * 1024) return false
  const displayName = recording.displayName || buildRecordingDisplayName(recording.employeeName, recording.startedAt, recording.durationSeconds, recording.mode)
  const directory = ensureRecordingDirectory(recording.id, displayName)
  const frameId = crypto.randomUUID()
  const capturedAt = String(result.capturedAt || nowIso())
  const frameNumber = safeInt(recording.frameCount, 0) + 1
  const frameName = createFrameFileName(displayName, capturedAt, frameNumber, format)
  const storedPath = path.join(directory, frameName)
  fs.writeFileSync(storedPath, buffer)
  db.prepare(`INSERT INTO screen_recording_frames (id, recording_id, device_id, captured_at, display_name, format, width, height, source_width, source_height, stored_path, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(frameId, recording.id, recording.deviceId, capturedAt, frameName, format, safeInt(result.width, 0), safeInt(result.height, 0), safeInt(result.sourceWidth, 0), safeInt(result.sourceHeight, 0), storedPath, nowIso())
  db.prepare('UPDATE screen_recordings SET frame_count = frame_count + 1 WHERE id = ?').run(recording.id)
  if (Date.now() >= new Date(recording.expectedEndAt).getTime()) finalizeRecording(recording.id, 'completed')
  return true
}
const cancelRunningRecords = (message) => {
  const running = db.prepare("SELECT id FROM screen_recordings WHERE status = 'running'").all()
  running.forEach((record) => finalizeRecording(record.id, 'cancelled', message))
}
export function startManualRecording({ device, presence, durationSeconds, frameRate, notifyAgent }) {
  if (sessions.has(device.id)) return { alreadyRunning: true, session: sessions.get(device.id) }
  const config = { ...getScreenRecordingConfig(), mode: 'manual', durationSeconds, frameRate, intervalMinutes: 0, weekdays: [], timeRanges: [] }
  const session = startSession(device, config, presence, new Date(), 'manual')
  startStream(session, notifyAgent)
  return { alreadyRunning: false, session }
}
export function startManualRecordings({ devices, durationSeconds, frameRate, notifyAgent }) {
  const results = []
  const skipped = []
  for (const device of devices) {
    if (sessions.has(device.id)) { skipped.push({ deviceId: device.id, reason: 'already_running' }); continue }
    const presence = getDevicePresence(device.id)
    if (!presence?.active) { skipped.push({ deviceId: device.id, reason: 'employee_offline' }); continue }
    const config = { ...getScreenRecordingConfig(), mode: 'manual', durationSeconds, frameRate, intervalMinutes: 0, weekdays: [], timeRanges: [] }
    const session = startSession(device, config, presence, new Date(), 'manual')
    startStream(session, notifyAgent)
    results.push({ deviceId: device.id, recordingId: session.recordingId })
  }
  return { started: results, skipped }
}
export function stopAllRecordings(notifyAgent) {
  const ids = []
  sessions.forEach((session) => {
    ids.push(session.recordingId)
    stopSession(session, notifyAgent, '管理员停止全部录制')
  })
  sessions.clear()
  return ids
}

export function stopManualRecording(recordingId, notifyAgent) {
  const id = String(recordingId || '')
  const session = [...sessions.values()].find((item) => item.recordingId === id)
  if (session) {
    stopSession(session, notifyAgent, '管理员手动停止录制')
    sessions.delete(session.deviceId)
  }
  const record = db.prepare('SELECT status, expected_end_at AS expectedEndAt FROM screen_recordings WHERE id = ?').get(id)
  if (!record) return null
  if (record.status === 'running') {
    const completed = Date.now() >= new Date(record.expectedEndAt || 0).getTime()
    finalizeRecording(id, completed ? 'completed' : 'cancelled', completed ? null : '管理员手动停止录制')
  }
  return getScreenRecordingRecordById(id)
}

export function deleteScreenRecording(recordingId) {
  const id = String(recordingId || '')
  const record = db.prepare('SELECT id, display_name AS displayName, video_path AS videoPath FROM screen_recordings WHERE id = ?').get(id)
  if (!record) return null
  const root = path.resolve(recordingRoot)
  const targets = [recordingDirectory(id, record.displayName || ''), path.join(recordingRoot, id)]
  if (record.videoPath) targets.push(record.videoPath)
  const failedTargets = []
  for (const target of targets) {
    const resolved = path.resolve(target)
    if (resolved === root || !resolved.startsWith(root + path.sep)) continue
    try {
      if (!fs.existsSync(resolved)) continue
      const stats = fs.statSync(resolved)
      if (stats.isDirectory()) fs.rmSync(resolved, { recursive: true, force: true })
      else fs.unlinkSync(resolved)
    } catch (error) {
      failedTargets.push({ path: resolved, error: error.message })
      console.error('[screen-recording] delete file failed:', resolved, error.message)
    }
  }
  if (failedTargets.length) {
    console.warn('[screen-recording] files could not be deleted; record was kept for retry:', failedTargets)
    return { id, deleted: false, failedTargets, message: '录屏文件删除失败，记录已保留，请关闭占用文件的程序后重试' }
  }
  db.prepare('DELETE FROM screen_recording_frames WHERE recording_id = ?').run(id)
  db.prepare('DELETE FROM screen_recordings WHERE id = ?').run(id)
  return { id, deleted: true }
}

const stopSessionsForDisabledConfig = (notifyAgent) => {
  sessions.forEach((session, deviceId) => {
    if (session.mode === 'manual') return
    stopSession(session, notifyAgent, '录屏功能已关闭')
    sessions.delete(deviceId)
  })
}
const isRecentPresence = (presence, now) => {
  if (!presence || presence.loggedOutAt) return false
  if (presence.active) return true
  const lastSeen = new Date(presence.lastSeenAt).getTime()
  return Number.isFinite(lastSeen) && now.getTime() - lastSeen <= 10 * 60 * 1000
}

const isInsideTimeRanges = (now, timeRanges) => {
  const minutes = shanghaiMinutes(now)
  return timeRanges.some((range) => { const start = minutesFromTime(range.start); const end = minutesFromTime(range.end); return start !== null && end !== null && minutes >= start && minutes < end })
}
const tick = (notifyAgent) => {
  const config = getScreenRecordingConfig()
  const now = new Date()
  const configSignature = JSON.stringify(config)
  if (configSignature !== lastConfigSignature) lastConfigSignature = configSignature
  if (!config.enabled) {
    stopSessionsForDisabledConfig(notifyAgent)
    sessions.forEach((session, deviceId) => {
      if (session.mode !== 'manual') return
      if (now.getTime() >= session.expectedEndAt) { stopStream(session, notifyAgent); finalizeRecording(session.recordingId, 'completed'); sessions.delete(deviceId) }
      else if (now.getTime() - (session.lastStreamStartedAt || 0) >= 5000) startStream(session, notifyAgent)
    })
    return
  }
  const withinWorkHours = isWithinWorkHours(now)
  const devices = listDevices().filter((device) => device.online)
  for (const device of devices) {
    const presence = getDevicePresence(device.id)
    const employeeAvailable = Boolean(presence && !presence.loggedOutAt && !presence.onBreak && withinWorkHours && (config.mode === 'auto' ? isRecentPresence(presence, now) : presence.active))
    if (!employeeAvailable) {
      const active = sessions.get(device.id)
      if (active) { stopSession(active, notifyAgent, withinWorkHours ? '员工已退出登录' : '非工作时段，停止录屏'); sessions.delete(device.id) }
      continue
    }
    let session = sessions.get(device.id)
    if (session && now.getTime() >= session.expectedEndAt) {
      stopSession(session, notifyAgent, '录制时长已完成'); sessions.delete(device.id); session = null
    }
    if (session) {
      if (now.getTime() - (session.lastStreamStartedAt || 0) >= 5000) startStream(session, notifyAgent)
      continue
    }
    const weekday = shanghaiWeekday(now)
    const dayMatches = config.mode === 'auto' || config.weekdays.includes(weekday)
    const timeMatches = config.mode === 'auto' || isInsideTimeRanges(now, config.timeRanges)
    const lastFinishedAt = getLastFinished(device.id)
    const intervalMatches = !lastFinishedAt || now.getTime() - lastFinishedAt >= config.intervalMinutes * 60 * 1000
    if (!dayMatches || !timeMatches || !intervalMatches) continue
    session = startSession(device, config, presence, now, config.mode)
    startStream(session, notifyAgent)
  }
}
export function startScreenRecordingScheduler({ notifyAgent } = {}) {
  cancelRunningRecords('服务重启或任务中断，录屏已停止')
  sessions.clear()
  const timer = setInterval(() => { try { tick(notifyAgent) } catch (error) { console.error('[screen-recording] scheduler error', error) } }, 5000)
  timer.unref()
  return () => clearInterval(timer)
}

