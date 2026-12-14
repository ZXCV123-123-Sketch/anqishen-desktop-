import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `文件管理测试-${suffix}`
const employeeName = `文件员工-${suffix}`
const username = `fileuser${suffix}`
const password = 'FileUser123'
const fileName = `remote-file-test-${suffix}.txt`
const remoteFilePath = path.join('C:\\Users\\Public', fileName)
const content = `remote-file-content-${suffix}`
let cookie = ''
let departmentId = null
let employeeId = null

const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `FILE-${suffix}`, departmentId, password }) })
  assert(employee.status === 201, '测试员工创建失败')
  employeeId = employee.body.data.id

  const employeePage = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error}`))
  await employeePage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await employeePage.waitForTimeout(500)
  await employeePage.locator('.login-input input').nth(0).fill(username)
  await employeePage.locator('.login-input input').nth(1).fill(password)
  await employeePage.locator('.login-submit').click()
  await employeePage.waitForSelector('.employee-portal')
  await employeePage.waitForSelector('.employee-local-detection.is-success')

  const admin = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
  admin.on('pageerror', (error) => errors.push(`admin: ${error}`))
  admin.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin: ${message.text()}`)
  })
  await admin.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await admin.waitForTimeout(500)
  await admin.locator('.login-input input').nth(1).fill('admin123')
  await admin.locator('.login-submit').click()
  await admin.waitForSelector('.app-shell')
  const accountRow = admin.locator('.tree-row').filter({ has: admin.locator('.tree-node-os') }).filter({ hasText: employeeName }).first()
  await accountRow.waitFor({ timeout: 12000 })
  await accountRow.click({ button: 'right' })
  const menu = admin.locator('.org-context-menu')
  await menu.waitFor()
  await menu.getByRole('button', { name: '远程文件管理', exact: true }).click()
  const dialog = admin.locator('.remote-file-dialog')
  await dialog.waitFor({ timeout: 8000 })
  await dialog.locator('.remote-file-row').first().waitFor({ timeout: 12000 })
  assert((await dialog.locator('.remote-file-path').innerText()).includes('C:\\Users\\Public'), '文件管理没有打开默认目录')

  const uploadFile = path.join(os.tmpdir(), fileName)
  fs.writeFileSync(uploadFile, content, 'utf8')
  await dialog.locator('input[type=file]').setInputFiles(uploadFile)
  const uploadedRow = dialog.locator('.remote-file-row', { hasText: fileName }).first()
  await uploadedRow.waitFor({ timeout: 12000 })
  assert(fs.readFileSync(remoteFilePath, 'utf8') === content, '远程上传文件内容不正确')

  const downloadPromise = admin.waitForEvent('download')
  await uploadedRow.getByRole('button', { name: '下载' }).click()
  const download = await downloadPromise
  const downloadedPath = path.join(os.tmpdir(), `downloaded-${fileName}`)
  await download.saveAs(downloadedPath)
  assert(fs.readFileSync(downloadedPath, 'utf8') === content, '远程下载文件内容不正确')
  fs.rmSync(downloadedPath, { force: true })
  fs.rmSync(uploadFile, { force: true })
  await admin.screenshot({ path: 'test-results/remote-file-manager.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    fileManagerOpened: true,
    directoryListing: true,
    upload: true,
    download: true,
    uploadedFilePath: remoteFilePath,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
  fs.rmSync(remoteFilePath, { force: true })
}