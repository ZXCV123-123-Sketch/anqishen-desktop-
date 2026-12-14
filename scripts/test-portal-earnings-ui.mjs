import crypto from 'node:crypto'
import { chromium } from 'playwright'
import { createDevice, createEmployeeUser, db, deleteDevice, deleteEmployeeUser, deactivateDevicePresence, upsertDevicePresence } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const username = 'earnings' + suffix
const password = 'Earnings123'
const employeeName = '薪资测试员工-' + suffix
const employeeId = 'employee-' + crypto.randomUUID()
const deviceId = 'earnings-device-' + crypto.randomUUID()
let createdEmployeeId = ''
let createdDeviceId = ''
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const cleanup = () => {
  try { if (createdEmployeeId) deleteEmployeeUser(createdEmployeeId) } catch {}
  try { if (createdDeviceId) { deactivateDevicePresence(createdEmployeeId, createdDeviceId); deleteDevice(createdDeviceId) } } catch {}
  try { db.prepare('DELETE FROM activity_events WHERE device_id = ?').run(deviceId) } catch {}
}

try {
  const employee = createEmployeeUser({ username, displayName: employeeName, employeeNo: 'EARN-' + suffix, departmentId: 'tech', password, monthlySalary: 10000 })
  createdEmployeeId = employee.id
  const device = createDevice({ id: deviceId, departmentId: 'tech', name: '薪资测试电脑-' + suffix, kind: 'employee', online: true, os: 'Windows 11', computerName: '薪资测试电脑-' + suffix, ip: '127.0.0.1' })
  createdDeviceId = device.id
  upsertDevicePresence(employee.id, device.id)
  const now = new Date()
  const start = new Date(now.getTime() - 5 * 60 * 1000).toISOString()
  const end = now.toISOString()
  db.prepare(`INSERT INTO activity_events (id, device_id, app_name, process_name, window_title, category, started_at, ended_at, duration_seconds, idle_seconds, active, created_at)
    VALUES (?, ?, '测试应用', 'test.exe', '薪资测试窗口', 'office', ?, ?, 300, 0, 1, ?)`).run(crypto.randomUUID(), device.id, start, end, end)

  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await page.locator('.login-input input').nth(0).fill(username)
    await page.locator('.login-input input').nth(1).fill(password)
    await page.locator('.login-submit').click()
    await page.waitForSelector('.employee-portal')
    await page.waitForSelector('.employee-earnings-card', { timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('.employee-earnings-card')?.innerText.includes('每分钟'), null, { timeout: 15000 })
    const cardText = await page.locator('.employee-earnings-card').innerText()
    assert(cardText.includes('累计已赚'), '累计已赚标题缺失')
    assert(cardText.includes('¥') || cardText.includes('未设置月薪'), '金额未显示')
    assert(cardText.includes('累计已赚') && cardText.includes('今日') && cardText.includes('本月'), '累计金额未显示')
    assert(cardText.includes('每分钟') && cardText.includes('每小时'), '分钟/小时工资未显示')
    assert(cardText.includes('加班和周六日不计入'), '工作时段规则未显示')
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ pageLoaded: true, employeeSession: true, earningsCardVisible: true, cardText, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  cleanup()
}
