import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const employeeName = `人脸UI员工-${suffix}`
const username = `faceui${suffix}`
const password = 'FaceUi123!'
const name = `正脸照片-${suffix}`
const updatedName = `更新后的正脸-${suffix}`
const pngBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII=', 'base64')
let cookie = ''
let departmentId = null
let employeeId = null
let faceId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const login = async (page) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.locator('.login-input input').nth(0).fill('admin')
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
}
try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(adminLogin.status === 200, '管理员登录失败')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `人脸UI部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: employeeName, employeeNo: `FUI-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(page)
    await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await page.locator('.module-nav-toolbox').getByRole('button', { name: '人脸库', exact: true }).click()
    await page.waitForSelector('.face-library-page')
    await page.getByRole('button', { name: '新增人脸', exact: true }).click()
    await page.waitForSelector('.face-template-dialog')
    await page.locator('.face-fields select').nth(0).selectOption(employeeId)
    await page.locator('input[placeholder="例如：罗威正脸样本"]').fill(name)
    await page.locator('.face-fields textarea').fill('界面自动化测试人脸照片')
    await page.locator('.face-file-picker input').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: pngBuffer })
    await page.locator('.face-photo-preview img').waitFor({ timeout: 5000 })
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/face-library-dialog.png' })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForSelector('.face-template-dialog', { state: 'detached' })

    const list = await api('/api/face-templates')
    const created = list.body.data.items.find((item) => item.name === name)
    assert(created, '界面创建人脸样本失败')
    faceId = created.id
    let row = page.locator('.face-library-row').filter({ has: page.getByText(employeeName, { exact: true }) })
    await row.waitFor({ timeout: 10000 })
    await row.locator('img').waitFor({ timeout: 5000 })
    assert((await row.locator('.face-sample-name').innerText()).includes(name), '人脸列表没有显示样本名称')

    await row.getByRole('button', { name: '停用', exact: true }).click()
    await page.getByText(/已停用.*人脸样本/).waitFor({ timeout: 5000 })
    row = page.locator('.face-library-row').filter({ has: page.getByText(employeeName, { exact: true }) })
    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('input[placeholder="例如：罗威正脸样本"]').fill(updatedName)
    await page.locator('.face-fields textarea').fill('更新备注但保留原照片')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    try { await page.waitForSelector('.face-template-dialog', { state: 'detached', timeout: 10000 }) } catch (debugError) { console.log('FACE_EDIT_DIALOG', await page.locator('.face-template-dialog').innerText()); throw debugError }
    row = page.locator('.face-library-row', { hasText: updatedName })
    await row.waitFor({ timeout: 10000 })
    await row.locator('img').waitFor({ timeout: 5000 })
    const updatedList = await api('/api/face-templates')
    const updated = updatedList.body.data.items.find((item) => item.id === faceId)
    assert(updated?.name === updatedName && updated.imageSize > 0, '编辑人脸资料后照片丢失')

    await page.locator('.face-library-toolbar select').selectOption('disabled')
    assert(await page.locator('.face-library-row:not(.is-head)').count() >= 1, '人脸状态筛选失败')
    await page.locator('.face-library-toolbar select').selectOption('all')
    await page.locator('.face-library-toolbar input').fill(employeeName)
    assert(await page.locator('.face-library-row:not(.is-head)').count() >= 1, '人脸库搜索失败')
    await page.locator('.face-library-toolbar input').fill('')
    await page.screenshot({ path: 'test-results/face-library-page.png' })

    row = page.locator('.face-library-row').filter({ has: page.getByText(employeeName, { exact: true }) })
    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForSelector('.website-delete-dialog')
    await page.getByRole('button', { name: '确认删除', exact: true }).click()
    await row.waitFor({ state: 'detached', timeout: 5000 })
    const afterDelete = await api('/api/face-templates')
    assert(!afterDelete.body.data.items.some((item) => item.id === faceId), '删除后人脸样本仍然存在')
    faceId = null
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ pageLoaded: true, created: true, preview: true, imageLoaded: true, toggled: true, edited: true, imagePreserved: true, filtered: true, searched: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  if (faceId) await api(`/api/face-templates/${faceId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}