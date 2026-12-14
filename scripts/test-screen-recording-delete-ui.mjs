import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { db } from '../server/database.js'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const recordingRoot = process.env.SCREEN_RECORDING_DIR || path.resolve(__dirname, '../server/data/screen-recordings')
const id = crypto.randomUUID()
const displayName = `录屏删除界面测试_${id.slice(0, 8)}`
const directory = path.join(recordingRoot, `${displayName}_${id}`)
const videoPath = path.join(directory, `${displayName}.mp4`)
const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString()
const device = db.prepare('SELECT id FROM devices LIMIT 1').get()
assert(device, '测试需要一个设备记录')
fs.mkdirSync(directory, { recursive: true })
fs.writeFileSync(videoPath, Buffer.from('test-video-content'))
db.prepare(`INSERT INTO screen_recordings (id, device_id, employee_name, display_name, mode, status, interval_minutes, duration_seconds, weekdays, time_ranges, frame_rate, started_at, expected_end_at, completed_at, frame_count, video_path, video_name, video_status, video_size, created_at)
  VALUES (?, ?, '删除界面测试员工', ?, 'manual', 'completed', 0, 10, '[]', '[]', 15, ?, ?, ?, 2, ?, ?, 'ready', ?, ?)`).run(id, device.id, displayName, iso(-60000), iso(-50000), iso(-40000), videoPath, `${displayName}.mp4`, 18, iso(-60000))

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
let uiDeleted = false
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '本地审计', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '屏幕录像', exact: true }).click()
  await page.waitForSelector('.screen-recording-page')
  const row = page.locator('.screen-recording-record-body > div', { hasText: displayName })
  await row.waitFor({ timeout: 10000 })
  await row.getByRole('button', { name: '删除', exact: true }).click()
  await page.waitForSelector('.screen-recording-delete-dialog')
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await row.waitFor({ state: 'detached', timeout: 10000 })
  uiDeleted = true
  assert(!db.prepare('SELECT id FROM screen_recordings WHERE id = ?').get(id), '界面删除后数据库记录仍存在')
  assert(!fs.existsSync(directory), '界面删除后视频目录仍存在')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, deleteButtonVisible: true, confirmDialogVisible: true, rowRemoved: true, filesRemoved: true, errors }, null, 2))
} finally {
  await browser.close()
  if (!uiDeleted) {
    try { fs.rmSync(directory, { recursive: true, force: true }) } catch {}
    try { db.prepare('DELETE FROM screen_recording_frames WHERE recording_id = ?').run(id) } catch {}
    try { db.prepare('DELETE FROM screen_recordings WHERE id = ?').run(id) } catch {}
  }
}