import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const name = `远程审批流程-${suffix}`
const updatedName = `网络访问审批-${suffix}`
const longName = `超长审批-${suffix}-${'测'.repeat(100)}`.slice(0, 100)
let adminCookie = ''
let templateId = null
let temporaryAdminId = null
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
  const approvers = await api('/api/approval-workflow-approvers')
  const adminApprover = approvers.body.data.find((item) => item.username === 'admin')
  assert(adminApprover, '缺少管理员审批人')
  const browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
    await login(page)
    await page.locator('.primary-nav').getByRole('button', { name: '工具箱', exact: true }).click()
    await page.locator('.module-nav-toolbox').getByRole('button', { name: '审批流程库', exact: true }).click()
    await page.waitForSelector('.approval-workflow-page')
    await page.getByRole('button', { name: '新增流程', exact: true }).click()
    await page.waitForSelector('.approval-workflow-dialog')
    await page.locator('input[placeholder="例如：远程协助申请审批"]').fill(name)
    await page.locator('.approval-basic-grid select').nth(0).selectOption('remote')
    await page.locator('.approval-description textarea').fill('界面自动化测试审批流程')
    await page.locator('.approval-step-card').nth(0).locator('.approval-step-fields input').nth(0).fill('部门负责人审批')
    await page.getByRole('button', { name: '添加节点', exact: true }).click()
    const secondStep = page.locator('.approval-step-card').nth(1)
    await secondStep.locator('.approval-step-fields input').nth(0).fill('指定管理员复核')
    await secondStep.locator('.approval-step-fields select').nth(0).selectOption('specified_admin')
    await secondStep.locator('.approval-step-fields select').nth(1).selectOption({ index: 1 })
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/approval-workflow-dialog.png' })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForSelector('.approval-workflow-dialog', { state: 'detached' })

    const list = await api('/api/approval-workflow-templates')
    const created = list.body.data.items.find((item) => item.name === name)
    assert(created, '界面创建审批流程未保存')
    templateId = created.id
    createdIds.push(templateId)
    assert(created.stepCount === 2 && created.steps[1].approverType === 'specified_admin', '界面审批节点未正确保存')

    let row = page.locator('.approval-workflow-row', { hasText: name })
    await row.waitFor({ timeout: 10000 })
    await row.getByRole('button', { name: '停用', exact: true }).click()
    await page.getByText(new RegExp(`已停用.*${name}`)).waitFor({ timeout: 5000 })
    row = page.locator('.approval-workflow-row', { hasText: name })
    await row.getByText('已停用', { exact: true }).waitFor({ timeout: 5000 })

    await row.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('input[placeholder="例如：远程协助申请审批"]').fill(updatedName)
    await page.locator('.approval-basic-grid select').nth(0).selectOption('network')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(updatedName, { exact: true }).waitFor({ timeout: 10000 })
    row = page.locator('.approval-workflow-row', { hasText: updatedName })

    await row.getByRole('button', { name: '克隆', exact: true }).click()
    const cloneInput = page.locator('input[placeholder="例如：远程协助申请审批"]')
    const cloneName = await cloneInput.inputValue()
    assert(cloneName === `${updatedName} - 副本`, '克隆流程名称不正确')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(cloneName, { exact: true }).waitFor({ timeout: 10000 })
    const listAfterClone = await api('/api/approval-workflow-templates')
    const cloned = listAfterClone.body.data.items.find((item) => item.name === cloneName)
    assert(cloned && cloned.id !== templateId, '克隆审批流程未创建独立记录')
    assert(cloned.steps[0].id !== created.steps[0].id, '克隆流程没有生成独立节点 ID')
    createdIds.push(cloned.id)

    const longTemplate = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: longName, category: 'other', enabled: true, steps: [{ id: 'long-source-step', name: '负责人审批', approverType: 'specified_admin', approverId: adminApprover.id, slaHours: 24 }] }) })
    assert(longTemplate.status === 201, '创建超长名称测试流程失败')
    createdIds.push(longTemplate.body.data.id)
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    const longRow = page.locator('.approval-workflow-row').filter({ has: page.getByText(longName, { exact: true }) })
    await longRow.waitFor({ timeout: 10000 })
    await longRow.getByRole('button', { name: '克隆', exact: true }).click()
    const longCloneName = await page.locator('input[placeholder="例如：远程协助申请审批"]').inputValue()
    assert(longCloneName.length === 100 && longCloneName.endsWith(' - 副本'), '超长流程克隆名称不正确: ' + longCloneName)
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByText(longCloneName, { exact: true }).waitFor({ timeout: 10000 })
    const listAfterLongClone = await api('/api/approval-workflow-templates')
    const longClone = listAfterLongClone.body.data.items.find((item) => item.name === longCloneName)
    assert(longClone && longClone.steps[0].id !== 'long-source-step', '超长流程克隆没有生成独立节点 ID')
    createdIds.push(longClone.id)

    const temporaryAdmin = await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ username: `uiappr${suffix}`, displayName: `界面临时审批人-${suffix}`, role: 'admin', password: 'UiApprover123!', allDepartments: true, allMenus: true }) })
    assert(temporaryAdmin.status === 201, '创建界面测试审批人失败')
    temporaryAdminId = temporaryAdmin.body.data.id
    const invalidName = `失效审批人流程-${suffix}`
    const invalidTemplate = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: invalidName, category: 'device', enabled: false, steps: [{ name: '指定管理员审批', approverType: 'specified_admin', approverId: temporaryAdminId, slaHours: 24 }] }) })
    assert(invalidTemplate.status === 201, '创建失效审批人测试流程失败')
    createdIds.push(invalidTemplate.body.data.id)
    await api(`/api/admin/users/${temporaryAdminId}/lock`, { method: 'PATCH', body: JSON.stringify({ locked: true }) })
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    const invalidRow = page.locator('.approval-workflow-row').filter({ has: page.getByText(invalidName, { exact: true }) })
    await invalidRow.getByText('审批人失效', { exact: true }).waitFor({ timeout: 10000 })
    assert(await invalidRow.getByRole('button', { name: '启用', exact: true }).isDisabled(), '失效审批人流程的启用按钮未禁用')

    await page.locator('.approval-workflow-toolbar input').fill(`不存在的流程-${suffix}`)
    assert(await page.locator('.approval-workflow-row:not(.is-head)').count() === 0, '审批流程搜索没有正确过滤')
    await page.locator('.approval-workflow-toolbar input').fill(updatedName)
    assert(await page.locator('.approval-workflow-row:not(.is-head)').count() >= 2, '审批流程搜索没有正确匹配')
    await page.locator('.approval-workflow-toolbar input').fill('')
    fs.mkdirSync('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/approval-workflow-page.png' })

    row = page.locator('.approval-workflow-row').filter({ has: page.getByText(updatedName, { exact: true }) })
    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForSelector('.website-delete-dialog')
    await page.getByRole('button', { name: '确认删除', exact: true }).click()
    await row.waitFor({ state: 'detached', timeout: 5000 })
    createdIds.splice(createdIds.indexOf(templateId), 1)
    templateId = null
    assert(errors.length === 0, errors.join(' | '))
    console.log(JSON.stringify({ pageLoaded: true, created: true, twoSteps: true, specifiedAdmin: true, toggled: true, edited: true, cloned: true, searched: true, deleted: true, errors }, null, 2))
  } finally {
    await browser.close()
  }
} finally {
  for (const id of createdIds) await api(`/api/approval-workflow-templates/${id}`, { method: 'DELETE' }).catch(() => {})
}