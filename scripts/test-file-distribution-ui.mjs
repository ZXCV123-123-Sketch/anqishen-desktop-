import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `文件分发页面-${suffix}`
const employeeAName = `分发员工A-${suffix}`
const employeeBName = `分发员工B-${suffix}`
const usernameA = `distA${suffix}`
const usernameB = `distB${suffix}`
const password = 'FileDist123'
const fileName = `分发页面测试-${suffix}.txt`
const content = `file-distribution-ui-${suffix}`
let cookie = ''
let departmentId = null
let employeeAId = null
let employeeBId = null
let distributionId = null
let deviceId = null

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
  const employeeA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameA, displayName: employeeAName, employeeNo: `FD-A-${suffix}`, departmentId, password }) })
  const employeeB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameB, displayName: employeeBName, employeeNo: `FD-B-${suffix}`, departmentId, password }) })
  employeeAId = employeeA.body.data.id
  employeeBId = employeeB.body.data.id
  const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: `分发员工电脑-${suffix}`, departmentId, ip: '10.250.0.40', os: 'Windows 11', online: true }) })
  deviceId = device.body.data.id

  const admin = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
  admin.on('pageerror', (error) => errors.push(`admin: ${error}`))
  admin.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin: ${message.text()}`) })
  await admin.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await admin.waitForTimeout(500)
  await admin.locator('.login-input input').nth(1).fill('admin123')
  await admin.locator('.login-submit').click()
  await admin.waitForSelector('.app-shell')
  const departmentRow = admin.locator('.tree-row', { hasText: departmentName }).first()
  await departmentRow.waitFor({ timeout: 12000 })
  await departmentRow.click({ button: 'right' })
  await admin.locator('.org-context-menu').waitFor()
  await admin.locator('.org-context-menu').getByRole('button', { name: '文件分发', exact: true }).click()
  const dialog = admin.locator('.file-distribution-dialog')
  await dialog.waitFor({ timeout: 8000 })
  await dialog.locator('.file-distribution-loading').waitFor({ state: 'detached', timeout: 10000 })
  await dialog.locator('.file-recipient-row.is-department').first().waitFor({ timeout: 10000 })
  assert(await dialog.locator('.file-recipient-row.is-department').count() >= 4, '文件分发没有显示岗位树')
  assert(await dialog.locator('.file-recipient-row.is-account').count() >= 3, '文件分发没有显示全部员工项')
  assert(await dialog.locator('.file-recipient-row.is-account', { hasText: `分发员工电脑-${suffix}` }).count() === 1, '文件分发没有显示员工电脑')
  assert(await dialog.locator('.file-recipient-row', { hasText: employeeAName }).count() === 1, '文件分发没有显示测试员工')
  const recipientDepartmentRow = dialog.locator('.file-recipient-row.is-department', { hasText: departmentName }).first()
  const recipientEmployeeRow = dialog.locator('.file-recipient-row.is-account', { hasText: employeeAName }).first()
  assert(await recipientDepartmentRow.locator('input').isChecked(), '右键部门打开文件分发后没有预选该岗位')
  await recipientDepartmentRow.locator('input').uncheck()
  assert(!(await recipientDepartmentRow.locator('input').isChecked()), '文件分发岗位无法取消选择')
  await recipientDepartmentRow.locator('input').check()
  await recipientEmployeeRow.locator('input').check()
  assert(await recipientEmployeeRow.locator('input').isChecked(), '文件分发员工无法勾选')
  await recipientEmployeeRow.locator('input').uncheck()
  fs.mkdirSync('test-results', { recursive: true })
  await admin.screenshot({ path: 'test-results/file-distribution-recipients.png' })
  const uploadFile = path.join(os.tmpdir(), fileName)
  fs.writeFileSync(uploadFile, content, 'utf8')
  await dialog.locator('.file-distribution-upload-card input[type=file]').setInputFiles(uploadFile)
  const responsePromise = admin.waitForResponse((response) => response.url().endsWith('/api/file-distributions') && response.request().method() === 'POST')
  await dialog.getByRole('button', { name: '确认分发' }).click()
  const createdResponse = await responsePromise
  assert(createdResponse.status() === 201, `页面文件分发失败：HTTP ${createdResponse.status()}`)
  const createdBody = await createdResponse.json()
  distributionId = createdBody.data.id
  assert(createdBody.data.recipientCount === 3, '部门分发没有展开为全部员工')
  const historyCard = dialog.locator('.file-distribution-history-card', { hasText: fileName }).first()
  await historyCard.waitFor({ timeout: 10000 })
  await historyCard.getByRole('button', { name: '收件人' }).click()
  const recipientText = await historyCard.locator('.file-history-recipients').innerText()
  assert(recipientText.includes(employeeAName) && recipientText.includes(employeeBName) && recipientText.includes(`分发员工电脑-${suffix}`), '管理端收件人列表不完整')
  await admin.screenshot({ path: 'test-results/file-distribution-admin.png' })

  const employeePage = await browser.newPage({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true })
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error}`))
  await employeePage.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await employeePage.waitForTimeout(500)
  await employeePage.locator('.login-input input').nth(0).fill(usernameA)
  await employeePage.locator('.login-input input').nth(1).fill(password)
  await employeePage.locator('.login-submit').click()
  await employeePage.waitForSelector('.employee-portal')
  await employeePage.getByRole('button', { name: /收到文件/ }).click()
  const receivedDialog = employeePage.locator('.employee-file-modal')
  await receivedDialog.waitFor({ timeout: 8000 })
  const receivedFile = receivedDialog.locator('.employee-received-file', { hasText: fileName }).first()
  await receivedFile.waitFor({ timeout: 10000 })
  await employeePage.screenshot({ path: 'test-results/employee-received-files-modal.png' })
  const downloadPromise = employeePage.waitForEvent('download')
  await receivedFile.getByRole('link', { name: '下载' }).click()
  const download = await downloadPromise
  const downloadedPath = path.join(os.tmpdir(), `downloaded-${fileName}`)
  await download.saveAs(downloadedPath)
  assert(fs.readFileSync(downloadedPath, 'utf8') === content, '员工页面下载内容不正确')
  fs.rmSync(downloadedPath, { force: true })
  await receivedFile.getByRole('button', { name: '删除' }).click()
  const deleteConfirm = receivedFile.locator('.employee-file-delete-confirm')
  await deleteConfirm.waitFor({ state: 'visible' })
  const modalBox = await receivedDialog.boundingBox()
  const confirmBox = await deleteConfirm.boundingBox()
  assert(modalBox && modalBox.height >= 600, '收到文件窗口高度不足')
  assert(confirmBox && confirmBox.y + confirmBox.height <= 1000, '删除确认框超出可视窗口')
  const modalBodyOverflow = await receivedDialog.locator('.employee-file-modal-body').evaluate((element) => getComputedStyle(element).overflowY)
  assert(modalBodyOverflow === 'auto', '收到文件窗口不支持纵向滚动')
  await employeePage.screenshot({ path: 'test-results/employee-received-files-delete-confirm.png' })
  await receivedFile.getByRole('button', { name: '确认删除' }).click()
  await receivedFile.waitFor({ state: 'detached', timeout: 8000 })
  await receivedDialog.getByText('暂无收到文件', { exact: true }).waitFor({ timeout: 8000 })
  await receivedDialog.getByRole('button', { name: '关闭收到文件窗口' }).click()
  await receivedDialog.waitFor({ state: 'detached' })
  await employeePage.getByRole('button', { name: '退出', exact: true }).click()
  await employeePage.locator('.login-input').first().waitFor({ timeout: 8000 })

  await admin.reload({ waitUntil: 'domcontentloaded' })
  await admin.waitForSelector('.app-shell')
  const departmentRowAgain = admin.locator('.tree-row', { hasText: departmentName }).first()
  await departmentRowAgain.waitFor({ timeout: 12000 })
  await departmentRowAgain.click({ button: 'right' })
  await admin.locator('.org-context-menu').getByRole('button', { name: '文件分发', exact: true }).click()
  const dialogAgain = admin.locator('.file-distribution-dialog')
  await dialogAgain.waitFor()
  await dialogAgain.locator('.file-distribution-tabs button', { hasText: '发送历史' }).click()
  const historyCardAgain = dialogAgain.locator('.file-distribution-history-card', { hasText: fileName }).first()
  await historyCardAgain.waitFor({ timeout: 10000 })
  await historyCardAgain.getByRole('button', { name: '收件人' }).click()
  assert((await historyCardAgain.locator('.file-history-recipients').innerText()).includes('已删除接收记录'), '管理端没有显示员工删除状态')
  await historyCardAgain.getByRole('button', { name: '删除' }).click()
  await dialogAgain.getByRole('button', { name: '确认删除' }).click()
  await historyCardAgain.waitFor({ state: 'detached', timeout: 8000 })
  fs.rmSync(uploadFile, { force: true })
  assert(errors.length === 0, errors.join(' | '))

  console.log(JSON.stringify({
    adminFileDistribution: true,
    departmentExpandedRecipients: 3,
    recipientsVisible: true,
    employeeComputerVisible: true,
    employeeDownload: true,
    employeeDelete: true,
    adminDeleteStatusVisible: true,
    adminDeleteDistribution: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (distributionId) await api(`/api/file-distributions/${distributionId}`, { method: 'DELETE' }).catch(() => {})
  if (deviceId) await api(`/api/devices/${deviceId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeAId) await api(`/api/admin/employees/${employeeAId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeBId) await api(`/api/admin/employees/${employeeBId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
