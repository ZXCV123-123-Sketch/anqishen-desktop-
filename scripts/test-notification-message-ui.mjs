import { chromium } from 'playwright'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `通知测试部门-${suffix}`
const employeeName = `通知员工-${suffix}`
const username = `notify${suffix}`
const password = 'NotifyTest123'
const title = `系统维护通知-${suffix}`
const content = `请于今天 18:00 前保存工作内容，系统将进行维护-${suffix}`
let cookie = ''
let departmentId = null
let employeeId = null
const createdNotificationIds = []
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
const employee = await api('/api/admin/employees', {
  method: 'POST',
  body: JSON.stringify({ username, displayName: employeeName, employeeNo: `NT-${suffix}`, departmentId, password }),
})
employeeId = employee.body.data.id

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const employeeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const employeePage = await employeeContext.newPage()
  employeePage.on('pageerror', (error) => errors.push(`employee: ${error.message}`))
  employeePage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`employee console: ${message.text()}`) })
  await loginPage(employeePage, username, password)
  await employeePage.waitForSelector('.employee-portal', { timeout: 15000 })
  await employeePage.evaluate(() => {
    window.__notificationSounds = []
    window.addEventListener('anqishen:notification-sound', (event) => window.__notificationSounds.push(event.detail.kind))
  })
  await employeePage.waitForTimeout(700)

  const adminContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  const adminPage = await adminContext.newPage()
  adminPage.on('pageerror', (error) => errors.push(`admin: ${error.message}`))
  adminPage.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`admin console: ${message.text()}`) })
  await loginPage(adminPage, 'admin', 'admin123')
  await adminPage.waitForSelector('.app-shell')
  await adminPage.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
  await adminPage.locator('.module-nav-toolbox').getByRole('button', { name: '通知消息', exact: true }).click()
  await adminPage.waitForSelector('.notification-message-page')
  await adminPage.getByRole('button', { name: '发送通知', exact: true }).click()
  await adminPage.waitForSelector('.notification-composer')
  await adminPage.locator('.notification-compose-form input').fill(title)
  await adminPage.locator('.notification-compose-form textarea').fill(content)
  const recipientRow = adminPage.locator('.notification-recipient-card .file-recipient-row', { hasText: employeeName }).first()
  await recipientRow.locator('input').check()
  await adminPage.getByRole('button', { name: '确认发送', exact: true }).click()
  await adminPage.waitForSelector('.notification-composer', { state: 'detached', timeout: 5000 })
  await adminPage.locator('.notification-history-card', { hasText: title }).waitFor({ timeout: 5000 })

  const importantTitle = `重要通知-${suffix}`
  const urgentTitle = `紧急通知-${suffix}`
  const expiredTitle = `超时撤回通知-${suffix}`
  await api('/api/notifications', { method: 'POST', body: JSON.stringify({ title: importantTitle, content: '这是重要级别通知', priority: 'important', departmentIds: [], employeeIds: [employeeId] }) })
  await api('/api/notifications', { method: 'POST', body: JSON.stringify({ title: urgentTitle, content: '这是紧急级别通知', priority: 'urgent', departmentIds: [], employeeIds: [employeeId] }) })
  await api('/api/notifications', { method: 'POST', body: JSON.stringify({ title: expiredTitle, content: '这条通知用于验证超过三分钟不能撤回', priority: 'normal', departmentIds: [], employeeIds: [employeeId] }) })
  db.prepare('UPDATE notifications SET created_at = ? WHERE title = ?').run(new Date(Date.now() - 4 * 60 * 1000).toISOString(), expiredTitle)
  await adminPage.getByRole('button', { name: '刷新', exact: true }).click()
  await adminPage.locator('.notification-history-card.is-important', { hasText: importantTitle }).waitFor({ timeout: 5000 })
  await adminPage.locator('.notification-history-card.is-urgent', { hasText: urgentTitle }).waitFor({ timeout: 5000 })
  await adminPage.locator('.notification-history-card', { hasText: expiredTitle }).waitFor({ timeout: 5000 })
  const notificationButton = employeePage.locator('.employee-portal-nav').getByRole('button', { name: /通知消息/ })
  await notificationButton.click()
  await employeePage.waitForSelector('.employee-notification-modal')
  await employeePage.locator('.employee-notification-card', { hasText: title }).waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-notification-modal > header em', { hasText: '4 条未读' }).waitFor({ timeout: 5000 })
  const normalCard = employeePage.locator('.employee-notification-card.is-normal', { hasText: title })
  assert(await normalCard.locator('p').count() === 0, '员工通知未展开时不应直接显示正文')
  await normalCard.getByRole('button', { name: '展开', exact: true }).click()
  assert(await normalCard.locator('p.is-expanded').count() === 1, '员工通知内容没有展开')
  await normalCard.getByRole('button', { name: '收起', exact: true }).click()
  assert(await normalCard.locator('p.is-expanded').count() === 0, '员工通知内容没有收起')
  await employeePage.locator('.employee-notification-card.is-important', { hasText: importantTitle }).waitFor({ timeout: 5000 })
  await employeePage.locator('.employee-notification-card.is-urgent', { hasText: urgentTitle }).waitFor({ timeout: 5000 })
  await normalCard.getByRole('button', { name: '标记已读', exact: true }).click()
  await normalCard.getByText('已读', { exact: true }).waitFor({ timeout: 5000 })

  const notificationsAfterSend = await api('/api/notifications')
  ;[title, importantTitle, urgentTitle, expiredTitle].forEach((notificationTitle) => {
    const notification = notificationsAfterSend.body.data.find((item) => item.title === notificationTitle)
    if (notification) createdNotificationIds.push(notification.id)
  })
  assert(createdNotificationIds.length === 4, '测试通知没有完整创建')
  const expiredNotificationId = notificationsAfterSend.body.data.find((item) => item.title === expiredTitle)?.id

  await normalCard.getByRole('button', { name: '删除', exact: true }).click()
  const employeeDeleteConfirm = normalCard.locator('.employee-notification-delete-confirm')
  await employeeDeleteConfirm.waitFor({ timeout: 5000 })
  await employeeDeleteConfirm.getByRole('button', { name: '确认删除', exact: true }).click()
  await normalCard.waitFor({ state: 'detached', timeout: 5000 })

  const notificationsAfterEmployeeDelete = await api('/api/notifications')
  const normalNotificationAfterDelete = notificationsAfterEmployeeDelete.body.data.find((item) => item.title === title)
  assert(Boolean(normalNotificationAfterDelete?.recipients[0]?.deletedAt), '员工删除后管理端没有记录删除状态')
  assert(notificationsAfterEmployeeDelete.body.data.some((item) => item.title === importantTitle), '员工删除自己的通知时错误删除了管理端整条通知')

  await api('/api/file-distributions', {
    method: 'POST',
    body: JSON.stringify({ fileName: `提示音测试-${suffix}.txt`, mimeType: 'text/plain', contentBase64: Buffer.from(`file-${suffix}`).toString('base64'), departmentIds: [], employeeIds: [employeeId] }),
  })
  await employeePage.waitForFunction(() => window.__notificationSounds.includes('file'), null, { timeout: 5000 })
  const sounds = await employeePage.evaluate(() => window.__notificationSounds)
  assert(sounds.includes('notification'), '收到通知消息时没有触发通知提示音')
  assert(sounds.includes('file'), '收到文件时没有触发文件提示音')
  assert(errors.length === 0, errors.join(' | '))

  await employeePage.screenshot({ path: 'test-results/employee-notification.png' })
  await adminPage.getByRole('button', { name: '刷新', exact: true }).click()
  const survivingNormalCard = adminPage.locator('.notification-history-card', { hasText: title })
  const deletedStat = survivingNormalCard.locator('.notification-card-stats span').filter({ hasText: '员工已删除' })
  assert(await deletedStat.locator('b').innerText() === '1', '管理端员工删除人数统计不正确')
  await survivingNormalCard.getByRole('button', { name: '接收人', exact: true }).click()
  await survivingNormalCard.getByText('员工已删除', { exact: true }).waitFor({ timeout: 5000 })

  const importantCardAdmin = adminPage.locator('.notification-history-card', { hasText: importantTitle })
  await importantCardAdmin.getByRole('button', { name: '删除', exact: true }).click()
  await adminPage.waitForSelector('.notification-delete-modal')
  await adminPage.getByRole('button', { name: '确认删除', exact: true }).click()
  await importantCardAdmin.waitFor({ state: 'detached', timeout: 5000 })
  const notificationsAfterAdminDelete = await api('/api/notifications')
  assert(!notificationsAfterAdminDelete.body.data.some((item) => item.title === importantTitle), '管理端删除后管理端通知仍然存在')

  await employeePage.getByRole('button', { name: '关闭通知消息', exact: true }).click()
  await employeePage.waitForSelector('.employee-notification-modal', { state: 'detached' })
  await notificationButton.click()
  await employeePage.waitForSelector('.employee-notification-modal')
  assert(await employeePage.locator('.employee-notification-card', { hasText: importantTitle }).count() === 0, '管理端删除后员工端仍然能看到通知')
  await employeePage.locator('.employee-notification-card', { hasText: urgentTitle }).waitFor({ timeout: 5000 })

  const expiredCardAdmin = adminPage.locator('.notification-history-card', { hasText: expiredTitle })
  assert(await expiredCardAdmin.getByRole('button', { name: '撤回', exact: true }).isDisabled(), '超过 3 分钟的通知撤回按钮仍可点击')
  const expiredRevoke = await api(`/api/notifications/${expiredNotificationId}/revoke`, { method: 'POST', body: '{}' })
  assert(expiredRevoke.status === 409 && expiredRevoke.body?.error?.code === 'REVOKE_WINDOW_EXPIRED', '后端没有拦截超过 3 分钟的撤回操作')

  const urgentCardAdmin = adminPage.locator('.notification-history-card', { hasText: urgentTitle })
  await urgentCardAdmin.getByRole('button', { name: '撤回', exact: true }).click()
  await adminPage.waitForSelector('.notification-revoke-modal')
  await adminPage.getByRole('button', { name: '确认撤回', exact: true }).click()
  await urgentCardAdmin.locator('.notification-revoked-badge', { hasText: '已撤回' }).waitFor({ timeout: 5000 })
  const notificationsAfterRevoke = await api('/api/notifications')
  const revokedUrgent = notificationsAfterRevoke.body.data.find((item) => item.title === urgentTitle)
  assert(Boolean(revokedUrgent?.revokedAt), '撤回后管理端没有保留撤回状态')

  await employeePage.getByRole('button', { name: '关闭通知消息', exact: true }).click()
  await employeePage.waitForSelector('.employee-notification-modal', { state: 'detached' })
  await notificationButton.click()
  await employeePage.waitForSelector('.employee-notification-modal')
  assert(await employeePage.locator('.employee-notification-card', { hasText: importantTitle }).count() === 0, '管理端删除后员工端仍然能看到通知')
  assert(await employeePage.locator('.employee-notification-card', { hasText: urgentTitle }).count() === 0, '撤回后员工端仍然能看到通知')
  await adminPage.screenshot({ path: 'test-results/notification-message-admin.png' })
  console.log(JSON.stringify({ notificationSent: true, employeeInbox: true, unreadBadge: true, markRead: true, employeeDelete: true, adminDeleteCascades: true, revoke: true, revokeWindowEnforced: true, notificationSound: true, fileSound: true, expandCollapse: true, priorityColors: true, sounds, errors }, null, 2))
} finally {
  await browser.close()
  for (const notificationId of createdNotificationIds) db.prepare('DELETE FROM notifications WHERE id = ?').run(notificationId)
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}
