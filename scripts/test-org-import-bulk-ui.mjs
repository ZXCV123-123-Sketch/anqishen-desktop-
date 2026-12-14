import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const importRootName = `UI导入部门-${suffix}`
const importChildName = `UI研发组-${suffix}`
const targetName = `批量目标部门-${suffix}`
const userA = `UI导入用户甲-${suffix}`
const userB = `UI导入用户乙-${suffix}`
let cookie = ''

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
const findNode = (nodes, predicate) => {
  for (const node of nodes) {
    if (predicate(node)) return node
    const nested = findNode(node.children || [], predicate)
    if (nested) return nested
  }
  return null
}

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const target = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: targetName, parentId: 'company' }) })
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
const row = (name) => page.locator('.tree-row', { hasText: name })

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  const companyRow = page.locator('.tree-row').first()
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '导入组织架构' }).click()
  await page.waitForSelector('.organization-import')
  const templateDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载模板' }).click()
  const templateFile = await templateDownload
  assert(templateFile.suggestedFilename() === '组织架构导入模板.csv', '组织架构模板下载失败')

  const csv = [
    '部门路径,客户端名称,IP地址,计算机名,操作系统',
    `${importRootName},,,,`,
    `${importRootName}/${importChildName},${userA},10.70.1.21,UI-A,Windows 11`,
    `${importRootName}/${importChildName},${userB},10.70.1.22,UI-B,macOS`,
  ].join('\r\n')
  await page.locator('.organization-import-file input[type=file]').setInputFiles({
    name: 'organization.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  })
  await page.waitForSelector('.organization-import-preview')
  await page.getByRole('button', { name: '开始导入' }).click()
  await page.waitForSelector('.organization-import-result')
  const importResult = await page.locator('.organization-import-result').innerText()
  assert(importResult.includes('新增岗位'), '导入结果未显示新增岗位')
  assert(importResult.includes('新增用户'), '导入结果未显示新增用户')
  await page.getByRole('button', { name: '完成' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForSelector(`.tree-row:has-text("${importRootName}")`)

  await row(importRootName).click()
  await page.waitForSelector('.department-table-row')
  assert(await page.locator('.department-table-row').count() === 2, '导入后的客户端没有显示在部门表格中')
  await page.getByLabel(`选择用户 ${userA}`).check()
  await page.getByLabel(`选择用户 ${userB}`).check()
  const bulkText = await page.locator('.department-bulk-bar').innerText()
  assert(bulkText.includes('2'), '批量选择数量不正确')
  await page.getByRole('button', { name: '批量移动' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal select').selectOption(target.body.data.id)
  await page.getByRole('button', { name: '确认移动' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(700)

  await row(targetName).click()
  await page.waitForSelector('.department-table-row')
  await page.waitForTimeout(300)
  assert(await page.locator('.department-table-row').count() === 2, '批量移动后目标部门客户端数量不正确')
  await page.getByLabel('选择全部用户').check()
  await page.getByRole('button', { name: '批量删除' }).click()
  await page.waitForSelector('.management-modal')
  const deleteText = await page.locator('.delete-dialog-content').innerText()
  assert(deleteText.includes(userA) && deleteText.includes(userB), '批量删除确认框未显示用户名称')
  await page.locator('.management-modal').getByRole('button', { name: '取消', exact: true }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  assert(await page.locator('.department-table-row').count() === 2, '取消批量删除后用户消失')
  await page.getByRole('button', { name: '批量删除' }).click()
  await page.getByRole('button', { name: '确认批量删除' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(700)
  assert(await page.locator('.department-table-row').count() === 0, '确认批量删除后用户仍然存在')

  console.log(JSON.stringify({
    importTemplate: templateFile.suggestedFilename(),
    importResult,
    batchSelection: true,
    batchMove: true,
    batchDeleteConfirmation: true,
    batchDelete: true,
    errors,
  }, null, 2))
  assert(errors.length === 0, `页面运行错误：${errors.join(' | ')}`)
} finally {
  await browser.close()
  const tree = (await api('/api/organizations/tree')).body?.data || []
  const testDevices = []
  const collectTestDevices = (nodes) => nodes.forEach((node) => {
    if ((node.kind === 'employee' || node.kind === 'device') && [userA, userB].includes(node.name)) testDevices.push(node)
    collectTestDevices(node.children || [])
  })
  collectTestDevices(tree)
  for (const device of testDevices) await api(`/api/devices/${device.id}`, { method: 'DELETE' }).catch(() => {})
  const importedRoot = findNode(tree, (node) => node.name === importRootName)
  const importedChild = findNode(tree, (node) => node.name === importChildName)
  if (importedChild) await api(`/api/departments/${importedChild.id}`, { method: 'DELETE' }).catch(() => {})
  if (importedRoot) await api(`/api/departments/${importedRoot.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/departments/${target.body.data.id}`, { method: 'DELETE' }).catch(() => {})
}