import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const name = `屏幕防拍照水印-${suffix}`
const updatedName = `文档红色水印-${suffix}`
let adminCookie = ''
let templateId = null
const createdIds = []
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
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
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(page)
    await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await page.locator('.module-nav-toolbox').getByRole('button', { name: '水印模板', exact: true }).click()
    await page.waitForSelector('.watermark-template-page')
    await page.getByRole('button', { name: '新增模板', exact: true }).click()
    await page.waitForSelector('.watermark-template-dialog')
    await page.locator('input[placeholder="例如：员工屏幕防拍照水印"]').fill(name)
    await page.locator('.watermark-basic-grid select').nth(0).selectOption('screen')
    await page.locator('.watermark-basic-grid select').nth(1).selectOption('diagonal')
    const content = page.locator('.watermark-content-field textarea')
    await content.fill('')
    await page.getByRole('button', { name: '${companyName}', exact: true }).click()
    await page.getByRole('button', { name: '${employeeName}', exact: true }).click()
    await page.locator('.watermark-style-grid input[type="number"]').nth(0).fill('24')
    await page.locator('.watermark-style-grid input[type="number"]').nth(1).fill('28')
    await page.locator('.watermark-style-grid input[type="number"]').nth(2).fill('-30')
    await page.locator('.watermark-style-grid input[type="number"]').nth(3).fill('4')
    assert(await page.locator('.watermark-preview-pattern span').first().textContent(), '实时预览没有显示水印文字')
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/watermark-template-dialog.png' })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForSelector('.watermark-template-dialog', { state: 'detached' })

    const list = await api('/api/watermark-templates')
    const created = list.body.data.items.find((item) => item.name === name)
    assert(created && created.opacity === 24 && created.fontSize === 28 && created.density === 4, '界面创建的水印模板参数不正确')
    templateId = created.id
    createdIds.push(templateId)
    let row = page.locator('.watermark-template-row').filter({ has: page.getByText(name, { exact: true }) })
    await row.waitFor({ timeout: 10000 })
    assert(await row.locator('.watermark-preview-pattern span').count() > 0, '列表预览没有渲染水印')

    await row.getByRole('button', { name: '停用', exact: true }).click()
    await page.getByText(new RegExp(`已停用.*${name}`)).waitFor({ timeout: 5000 })
    row = page.locator('.watermark-template-row').filter({ has: page.getByText(name, { exact: true }) })
    await row.getByText('已停用', { exact: true }).waitFor({ timeout: 5000 })
    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('input[placeholder="例如：员工屏幕防拍照水印"]').fill(updatedName)
    await page.locator('.watermark-basic-grid select').nth(0).selectOption('document')
    await page.locator('.watermark-basic-grid select').nth(1).selectOption('center')
    await page.locator('.watermark-color-control input[type="color"]').fill('#a23b32')
    await page.locator('.watermark-style-grid input[type="number"]').nth(0).fill('35')
    await page.locator('.watermark-style-grid input[type="number"]').nth(2).fill('0')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(updatedName, { exact: true }).waitFor({ timeout: 10000 })
    row = page.locator('.watermark-template-row').filter({ has: page.getByText(updatedName, { exact: true }) })

    await row.getByRole('button', { name: '克隆', exact: true }).click()
    const cloneInput = page.locator('input[placeholder="例如：员工屏幕防拍照水印"]')
    const cloneName = await cloneInput.inputValue()
    assert(cloneName === `${updatedName} - 副本`, '水印模板克隆名称不正确')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(cloneName, { exact: true }).waitFor({ timeout: 10000 })
    const listAfterClone = await api('/api/watermark-templates')
    const cloned = listAfterClone.body.data.items.find((item) => item.name === cloneName)
    assert(cloned && cloned.id !== templateId && cloned.color === '#a23b32', '水印模板克隆结果不正确')
    createdIds.push(cloned.id)

    await page.locator('.watermark-template-toolbar select').nth(0).selectOption('document')
    assert(await page.locator('.watermark-template-row:not(.is-head)').count() >= 2, '按文档水印类型筛选失败')
    await page.locator('.watermark-template-toolbar select').nth(0).selectOption('screen')
    assert(await page.locator('.watermark-template-row:not(.is-head)').count() === 0, '按屏幕水印类型筛选失败')
    await page.locator('.watermark-template-toolbar select').nth(0).selectOption('any')

    await page.locator('.watermark-template-toolbar input').fill(`不存在模板-${suffix}`)
    assert(await page.locator('.watermark-template-row:not(.is-head)').count() === 0, '水印模板搜索没有正确过滤')
    await page.locator('.watermark-template-toolbar input').fill(updatedName)
    assert(await page.locator('.watermark-template-row:not(.is-head)').count() >= 2, '水印模板搜索没有正确匹配')
    await page.locator('.watermark-template-toolbar input').fill('')
    await page.screenshot({ path: 'test-results/watermark-template-page.png' })

    row = page.locator('.watermark-template-row').filter({ has: page.getByText(updatedName, { exact: true }) })
    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForSelector('.website-delete-dialog')
    await page.getByRole('button', { name: '确认删除', exact: true }).click()
    await row.waitFor({ state: 'detached', timeout: 5000 })
    createdIds.splice(createdIds.indexOf(templateId), 1)
    templateId = null
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ pageLoaded: true, created: true, placeholders: true, preview: true, toggled: true, edited: true, cloned: true, searched: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  for (const id of createdIds) await api(`/api/watermark-templates/${id}`, { method: 'DELETE' }).catch(() => {})
}