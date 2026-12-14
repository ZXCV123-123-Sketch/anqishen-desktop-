import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const name = `非工作时间设计软件-${suffix}`
const updatedName = `下班后设计软件-${suffix}`
let cookie = ''
let templateId = null
const createdIds = []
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
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(page)
    await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await page.locator('.module-nav-toolbox').getByRole('button', { name: '条件库', exact: true }).click()
    await page.waitForSelector('.condition-library-page')
    await page.getByRole('button', { name: '新增条件', exact: true }).click()
    await page.waitForSelector('.condition-template-dialog')
    await page.locator('input[placeholder="例如：非工作时间运行设计软件"]').fill(name)
    await page.locator('.condition-basic-grid select').nth(0).selectOption('application')
    await page.locator('.condition-basic-grid select').nth(1).selectOption('any')
    await page.locator('.condition-description textarea').fill('界面自动化测试条件模板')
    const first = page.locator('.condition-item').nth(0)
    await first.locator('select').nth(0).selectOption('appName')
    await first.locator('select').nth(1).selectOption('contains')
    await first.locator('input').fill('Photoshop')
    await page.getByRole('button', { name: '添加条件', exact: true }).click()
    const second = page.locator('.condition-item').nth(1)
    await second.locator('select').nth(0).selectOption('timeRange')
    await second.locator('select').nth(1).selectOption('between')
    await second.locator('input').fill('19:00-23:59')
    const previewText = await page.locator('.condition-preview').innerText()
    assert(previewText.includes('应用名称') && previewText.includes('或') && previewText.includes('时间范围'), '条件预览不正确')
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/condition-library-dialog.png' })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForSelector('.condition-template-dialog', { state: 'detached' })

    const list = await api('/api/condition-templates')
    const created = list.body.data.items.find((item) => item.name === name)
    assert(created && created.conditionCount === 2 && created.matchMode === 'any', '界面创建条件模板失败')
    templateId = created.id
    createdIds.push(templateId)
    let row = page.locator('.condition-library-row').filter({ has: page.getByText(name, { exact: true }) })
    await row.waitFor({ timeout: 10000 })
    assert((await row.innerText()).includes('Photoshop'), '条件列表没有显示条件预览')

    await row.getByRole('button', { name: '停用', exact: true }).click()
    await page.getByText(new RegExp(`已停用.*${name}`)).waitFor({ timeout: 5000 })
    row = page.locator('.condition-library-row').filter({ has: page.getByText(name, { exact: true }) })
    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('input[placeholder="例如：非工作时间运行设计软件"]').fill(updatedName)
    await page.locator('.condition-basic-grid select').nth(0).selectOption('time')
    await page.locator('.condition-basic-grid select').nth(1).selectOption('all')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(updatedName, { exact: true }).waitFor({ timeout: 10000 })
    row = page.locator('.condition-library-row').filter({ has: page.getByText(updatedName, { exact: true }) })

    await row.getByRole('button', { name: '克隆', exact: true }).click()
    const cloneInput = page.locator('input[placeholder="例如：非工作时间运行设计软件"]')
    const cloneName = await cloneInput.inputValue()
    assert(cloneName === `${updatedName} - 副本`, '条件模板克隆名称不正确')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(cloneName, { exact: true }).waitFor({ timeout: 10000 })
    const afterClone = await api('/api/condition-templates')
    const cloned = afterClone.body.data.items.find((item) => item.name === cloneName)
    assert(cloned && cloned.id !== templateId && cloned.conditions[0].id !== created.conditions[0].id, '条件模板克隆没有生成独立条件 ID')
    createdIds.push(cloned.id)

    await page.locator('.condition-library-toolbar select').nth(0).selectOption('time')
    assert(await page.locator('.condition-library-row:not(.is-head)').count() >= 2, '按条件分类筛选失败')
    await page.locator('.condition-library-toolbar select').nth(0).selectOption('all')
    await page.locator('.condition-library-toolbar select').nth(1).selectOption('all')
    assert(await page.locator('.condition-library-row:not(.is-head)').count() >= 2, '按匹配方式筛选失败')
    await page.locator('.condition-library-toolbar select').nth(1).selectOption('all-values')
    await page.locator('.condition-library-toolbar input').fill(`不存在条件-${suffix}`)
    assert(await page.locator('.condition-library-row:not(.is-head)').count() === 0, '条件库搜索没有正确过滤')
    await page.locator('.condition-library-toolbar input').fill('')
    await page.screenshot({ path: 'test-results/condition-library-page.png' })

    row = page.locator('.condition-library-row').filter({ has: page.getByText(updatedName, { exact: true }) })
    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForSelector('.website-delete-dialog')
    await page.getByRole('button', { name: '确认删除', exact: true }).click()
    await row.waitFor({ state: 'detached', timeout: 5000 })
    createdIds.splice(createdIds.indexOf(templateId), 1)
    templateId = null
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ pageLoaded: true, created: true, conditionsOrdered: true, matchAny: true, toggled: true, edited: true, cloned: true, filtered: true, searched: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  for (const id of createdIds) await api(`/api/condition-templates/${id}`, { method: 'DELETE' }).catch(() => {})
}