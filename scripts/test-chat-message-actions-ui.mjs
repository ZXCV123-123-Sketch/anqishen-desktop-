import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `聊天操作UI部门-${suffix}`
const employeeAName = `聊天操作员工A-${suffix}`
const employeeBName = `聊天操作员工B-${suffix}`
const usernameA = `chatuiA${suffix}`
const usernameB = `chatuiB${suffix}`
const password = 'ChatUiTest123!'
let adminCookie = ''
let departmentId = null
let employeeAId = null
let employeeBId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(adminCookie ? { Cookie: adminCookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) adminCookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const loginPage = async (page, account, secret) => {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill(account)
  await page.locator('.login-input input').nth(1).fill(secret)
  await page.locator('.login-submit').click()
}

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
departmentId = department.body.data.id
const employeeA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameA, displayName: employeeAName, employeeNo: `CUA-${suffix}`, departmentId, password }) })
const employeeB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: usernameB, displayName: employeeBName, employeeNo: `CUB-${suffix}`, departmentId, password }) })
employeeAId = employeeA.body.data.id
employeeBId = employeeB.body.data.id

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const employeeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const employeePage = await employeeContext.newPage()
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error.message}`))
  employeePage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employee console: ${message.text()}`) })
  await loginPage(employeePage, usernameA, password)
  await employeePage.waitForSelector('.employee-portal', { timeout: 15000 })
  await employeePage.locator('.employee-portal-nav').getByRole('button', { name: /实时沟通/ }).click()
  await employeePage.waitForSelector('.employee-chat-modal')
  await employeePage.locator('.employee-chat-head-state', { hasText: '在线' }).waitFor({ timeout: 5000 })

  const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })
  const adminPage = await adminContext.newPage()
  adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
  adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin console: ${message.text()}`) })
  await loginPage(adminPage, 'admin', 'admin123')
  await adminPage.waitForSelector('.app-shell')
  await adminPage.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
  await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '实时沟通', exact: true }).click()
  await adminPage.waitForSelector('.realtime-chat-page')
  await adminPage.locator('.tree-row[data-node-kind="account"]', { hasText: employeeAName }).first().click()
  await adminPage.locator('.realtime-chat-connection', { hasText: '实时连接正常' }).waitFor({ timeout: 5000 })

  const copyMessage = `右键复制消息-${suffix}`
  await adminPage.locator('.realtime-chat-composer textarea').fill(copyMessage)
  await adminPage.getByRole('button', { name: '发送', exact: true }).click()
  const copyBubble = adminPage.locator('.realtime-chat-message', { hasText: copyMessage })
  await copyBubble.waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-chat-bubble', { hasText: copyMessage }).waitFor({ timeout: 5000 })

  await copyBubble.click({ button: 'right' })
  const contextMenu = adminPage.locator('.chat-message-context-menu')
  await contextMenu.waitFor({ timeout: 5000 })
  const menuText = await contextMenu.innerText()
  ;['复制消息', '查找消息', '多选消息', '转发消息', '翻译消息', '删除消息', '撤回消息'].forEach((label) => assert(menuText.includes(label), `右键菜单缺少 ${label}`))
  await contextMenu.getByRole('menuitem', { name: '复制消息' }).click()
  await adminPage.locator('.chat-action-toast', { hasText: '消息内容已复制' }).waitFor({ timeout: 5000 })
  const copied = await adminPage.evaluate(() => navigator.clipboard.readText())
  assert(copied === copyMessage, '复制消息内容不正确')

  await adminPage.locator('.realtime-chat-toolbar.is-compact').getByRole('button', { name: '查找消息', exact: true }).click()
  await adminPage.locator('.chat-search-dialog').waitFor({ timeout: 5000 })
  assert(await adminPage.locator('.chat-search-dialog-input input').inputValue() === '', '工具栏查找没有打开独立查找窗口')
  await adminPage.locator('.chat-search-dialog').getByRole('button', { name: '关闭查找窗口', exact: true }).click()

  await copyBubble.click({ button: 'right' })
  await contextMenu.getByRole('menuitem', { name: '查找消息' }).click()
  const searchDialog = adminPage.locator('.chat-search-dialog')
  const searchInput = searchDialog.locator('.chat-search-dialog-input input')
  await searchDialog.waitFor({ timeout: 5000 })
  assert(await searchInput.inputValue() === copyMessage, '查找消息没有带入当前消息关键词')
  await searchDialog.locator('.chat-search-result', { hasText: copyMessage }).waitFor({ timeout: 5000 })
  await adminPage.screenshot({ path: 'test-results/chat-message-search-dialog.png' })
  await searchDialog.getByRole('button', { name: '关闭查找窗口', exact: true }).click()

  await copyBubble.click({ button: 'right' })
  await contextMenu.getByRole('menuitem', { name: '翻译消息' }).click()
  const translationDialog = adminPage.locator('.chat-translation-dialog')
  await translationDialog.waitFor({ timeout: 5000 })
  await translationDialog.locator('.chat-translation-section.is-result p').waitFor({ timeout: 5000 })
  assert((await translationDialog.innerText()).includes('基础词典') || (await translationDialog.innerText()).includes('AI 翻译'), '翻译结果没有显示引擎说明')
  await adminPage.screenshot({ path: 'test-results/chat-message-actions-translation.png' })
  await translationDialog.getByRole('button', { name: '关闭', exact: true }).click()

  await employeePage.locator('.employee-chat-bubble', { hasText: copyMessage }).click({ button: 'right' })
  const employeeMenu = employeePage.locator('.chat-message-context-menu')
  await employeeMenu.waitFor({ timeout: 5000 })
  assert((await employeeMenu.innerText()).includes('多选消息'), '员工端右键菜单缺少多选消息')
  assert(await employeeMenu.getByRole('menuitem', { name: /撤回消息/ }).isDisabled(), '员工端允许撤回管理员发送的消息')
  await employeePage.keyboard.press('Escape')
  await employeeMenu.waitFor({ state: 'detached', timeout: 5000 })

  await copyBubble.click({ button: 'right' })
  await contextMenu.getByRole('menuitem', { name: '删除消息' }).click()
  const deleteDialog = adminPage.locator('.chat-delete-dialog')
  await deleteDialog.waitFor({ timeout: 5000 })
  await deleteDialog.getByRole('button', { name: '确认删除', exact: true }).click()
  await copyBubble.waitFor({ state: 'detached', timeout: 5000 })
  await employeePage.locator('.employee-chat-bubble', { hasText: copyMessage }).waitFor({ timeout: 5000 })

  const recallMessage = `右键撤回消息-${suffix}`
  await adminPage.locator('.realtime-chat-composer textarea').fill(recallMessage)
  await adminPage.getByRole('button', { name: '发送', exact: true }).click()
  const recallBubble = adminPage.locator('.realtime-chat-message', { hasText: recallMessage })
  await recallBubble.waitFor({ timeout: 5000 })
  await recallBubble.click({ button: 'right' })
  await contextMenu.getByRole('menuitem', { name: '撤回消息' }).click()
  await adminPage.locator('.realtime-chat-message.is-recalled', { hasText: '你撤回了一条消息' }).waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-chat-message.is-recalled', { hasText: '撤回了一条消息' }).waitFor({ timeout: 5000 })

  const forwardOne = `多选转发一-${suffix}`
  const forwardTwo = `多选转发二-${suffix}`
  for (const message of [forwardOne, forwardTwo]) {
    await adminPage.locator('.realtime-chat-composer textarea').fill(message)
    await adminPage.getByRole('button', { name: '发送', exact: true }).click()
    await adminPage.locator('.realtime-chat-bubble', { hasText: message }).waitFor({ timeout: 5000 })
  }
  await adminPage.locator('.realtime-chat-message', { hasText: forwardOne }).click({ button: 'right' })
  await contextMenu.getByRole('menuitem', { name: '多选消息' }).click()
  await adminPage.locator('.realtime-chat-message', { hasText: forwardTwo }).locator('.realtime-chat-message-check').click()
  await adminPage.locator('.realtime-chat-selection-bar', { hasText: '已选择 2 条消息' }).waitFor({ timeout: 5000 })
  await adminPage.screenshot({ path: 'test-results/chat-message-actions-multiselect.png' })
  await adminPage.locator('.realtime-chat-selection-bar').getByRole('button', { name: '转发', exact: true }).click()
  const forwardDialog = adminPage.locator('.chat-forward-dialog')
  await forwardDialog.waitFor({ timeout: 5000 })
  await forwardDialog.locator('.chat-forward-target', { hasText: employeeBName }).click()
  await forwardDialog.getByRole('button', { name: /确认转发/ }).click()
  await forwardDialog.waitFor({ state: 'detached', timeout: 5000 })

  await adminPage.locator('.tree-row[data-node-kind="account"]', { hasText: employeeBName }).first().click()
  await adminPage.locator('.realtime-chat-bubble', { hasText: forwardOne }).waitFor({ timeout: 5000 })
  await adminPage.locator('.realtime-chat-bubble', { hasText: forwardTwo }).waitFor({ timeout: 5000 })
  assert(await adminPage.locator('.realtime-chat-forwarded', { hasText: '转发消息' }).count() >= 2, '转发到员工 B 的消息没有转发标识')

  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    rightClickMenu: true,
    copyMessage: true,
    findMessage: true,
    searchDialogResults: true,
    translateMessage: true,
    independentDelete: true,
    recallWithinThreeMinutes: true,
    employeeRecallPermission: true,
    multiSelect: true,
    multiSelectFromContextMenu: true,
    batchForward: true,
    forwardedLabel: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
  if (employeeAId) await api(`/api/admin/employees/${employeeAId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeBId) await api(`/api/admin/employees/${employeeBId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
