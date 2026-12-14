import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const departmentName = `权限测试部门-${suffix}`
const departmentBName = `权限测试部门B-${suffix}`
const deviceName = `权限测试用户-${suffix}`
const employeeName = `权限测试员工-${suffix}`
const employeeUsername = `uiemp${suffix}`
const adminUsername = `uiadmin${suffix}`
const adminDisplayName = `界面管理员-${suffix}`
const adminPassword = 'UiAdmin12345'
const resetPassword = 'UiAdmin67890'
const externalIdentity = `feishu-${suffix}`
let cookie = ''

const api = async (url, options = {}, requestCookie = cookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(requestCookie ? { Cookie: requestCookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie && requestCookie === cookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie?.split(';')[0] || '' }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentName, parentId: 'company' }) })
const departmentB = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: departmentBName, parentId: 'company' }) })
const device = await api('/api/devices', { method: 'POST', body: JSON.stringify({ name: deviceName, departmentId: department.body.data.id, ip: '10.91.1.10', os: 'Windows 11' }) })
const employeeAccount = await api('/api/admin/employees', {
  method: 'POST',
  body: JSON.stringify({ username: employeeUsername, displayName: employeeName, employeeNo: `UI-${suffix}`, departmentId: department.body.data.id, password: 'UiEmployee12345' }),
})

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
let createdAdminId = null
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  await page.getByRole('button', { name: '系统管理', exact: true }).click()
  await page.waitForSelector('.module-nav-system')
  await page.locator('.module-nav-system .module-item', { hasText: '账户管理' }).click()
  await page.waitForSelector('.admin-management-page')
  await page.waitForSelector('.admin-table-row')
  assert(await page.locator('.admin-table-row').count() >= 1, '管理员列表未加载')

  await page.getByRole('button', { name: '新增管理员' }).click()
  let modal = page.locator('.management-modal')
  const scopePicker = modal.locator('.admin-scope-multiselect').nth(0)
  await scopePicker.locator('summary').click()
  const departmentOptions = await scopePicker.locator('.admin-scope-options label').allTextContents()
  assert(departmentOptions.some((text) => text.includes('所有部门')), '管辖部门缺少所有部门选项')
  assert(departmentOptions.some((text) => text.includes(departmentName)), '管辖部门与左侧组织树不一致')
  await modal.locator('input').nth(0).fill(adminDisplayName)
  await modal.locator('input').nth(1).fill(adminUsername)
  await modal.locator('input').nth(2).fill(adminPassword)
  await scopePicker.locator('.admin-scope-options label', { hasText: departmentName }).locator('input').check()
  await scopePicker.locator('.admin-scope-options label', { hasText: departmentBName }).locator('input').check()
  assert((await scopePicker.locator('summary').innerText()).includes('2 个部门'), '多选部门数量未回显')
  await scopePicker.getByRole('button', { name: '完成选择' }).click()
  const employeeScopePicker = modal.locator('.admin-scope-multiselect').nth(1)
  await employeeScopePicker.locator('summary').click()
  await employeeScopePicker.locator('.admin-scope-options label', { hasText: employeeName }).locator('input').check()
  assert((await employeeScopePicker.locator('summary').innerText()).includes('1 名员工'), '个人管辖员工数量未回显')
  await employeeScopePicker.getByRole('button', { name: '完成选择' }).click()
  const deviceScopePicker = modal.locator('.admin-scope-multiselect').nth(2)
  await deviceScopePicker.locator('summary').click()
  await deviceScopePicker.locator('.admin-scope-options label', { hasText: deviceName }).locator('input').check()
  assert((await deviceScopePicker.locator('summary').innerText()).includes('1 台电脑'), '个人管辖员工电脑数量未回显')
  await deviceScopePicker.getByRole('button', { name: '完成选择' }).click()
  await modal.locator('.account-permission-picker').click()
  const permissionModal = page.locator('.permission-tree-modal')
  await permissionModal.waitFor()
  assert(await permissionModal.locator('.permission-tree-group').count() === 12, '功能权限树未完整展示')
  await permissionModal.getByLabel('允许使用所有功能').uncheck()
  await permissionModal.locator('.permission-tree-children .permission-tree-row').filter({ hasText: '基本信息' }).locator('input').check()
  await permissionModal.getByRole('button', { name: '确定', exact: true }).click()
  await page.waitForSelector('.permission-tree-modal', { state: 'detached' })
  assert((await modal.locator('.account-permission-picker').innerText()).includes('1 项功能'), '功能权限选择结果未回显')
  await modal.getByRole('button', { name: '创建管理员' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForSelector(`.admin-table-row:has-text("${adminUsername}")`)
  const users = await api('/api/admin/users')
  const createdAdmin = users.body.data.find((admin) => admin.username === adminUsername)
  createdAdminId = createdAdmin?.id
  assert(createdAdminId, '新增管理员未写入数据库')
  assert(createdAdmin.allDepartments === false && createdAdmin.managedDepartments.length === 2 && createdAdmin.managedDepartments.includes(department.body.data.id) && createdAdmin.managedDepartments.includes(departmentB.body.data.id), '多部门管辖范围未正确保存')
  assert(createdAdmin.managedEmployees?.length === 1 && createdAdmin.managedEmployees[0] === employeeAccount.body.data.id, '个人管辖员工范围未正确保存')
  assert(createdAdmin.managedDevices?.length === 1 && createdAdmin.managedDevices[0] === device.body.data.id, '个人管辖员工电脑范围未正确保存')
  assert(createdAdmin.allMenus === false && createdAdmin.menuPermissions.includes('home:基本信息'), '功能权限未正确保存')
  assert((await page.locator('.admin-table-row', { hasText: adminUsername }).innerText()).includes('1 项功能'), '管理员列表未显示已授权功能数量')

  await page.getByRole('button', { name: '角色权限' }).click()
  await page.locator('.admin-role-list > button').nth(1).click()
  const clientPermission = page.locator('.admin-permission-grid label', { hasText: '客户端管理' }).locator('input')
  assert(await clientPermission.isChecked(), '管理员默认缺少客户端管理权限')
  await clientPermission.uncheck()
  await page.getByRole('button', { name: '保存权限' }).click()
  await page.waitForTimeout(400)
  assert(!(await clientPermission.isChecked()), '角色权限取消勾选后未保存')
  await clientPermission.check()
  await page.getByRole('button', { name: '保存权限' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: '管理员账号', exact: true }).click()

  const adminRow = page.locator('.admin-table-row', { hasText: adminUsername })
  await adminRow.getByTitle('重置密码').click()
  modal = page.locator('.management-modal')
  await modal.locator('input').nth(0).fill(resetPassword)
  await modal.locator('input').nth(1).fill(resetPassword)
  await modal.getByRole('button', { name: '确认重置' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  const resetLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: adminUsername, password: resetPassword }) }, '')
  assert(resetLogin.status === 200, '重置后的管理员密码无法登录')

  await adminRow.getByTitle('删除').click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(400)
  assert(await page.locator('.admin-table-row', { hasText: adminUsername }).count() === 0, '删除管理员后列表仍存在')
  createdAdminId = null

  await page.getByRole('button', { name: '首页', exact: true }).click()
  await page.waitForTimeout(500)
  const deviceRow = page.locator('.tree-row', { hasText: deviceName })
  await deviceRow.click({ button: 'right' })
  await page.getByRole('button', { name: '绑定外部身份' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal select').selectOption('feishu')
  await page.locator('.management-modal input').fill(externalIdentity)
  await page.getByRole('button', { name: '保存绑定' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(500)
  await deviceRow.click({ button: 'right' })
  await page.getByRole('button', { name: '绑定外部身份' }).click()
  await page.waitForSelector('.management-modal')
  const boundValue = await page.locator('.management-modal input').inputValue()
  assert(boundValue === externalIdentity, '重新打开绑定窗口后没有回显外部身份')
  const boundDetail = await api(`/api/devices/${device.body.data.id}`)
  assert(boundDetail.body.data.externalIdentity === externalIdentity, '外部身份未保存到设备详情')
  await page.getByRole('button', { name: '解绑' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(400)
  const unboundDetail = await api(`/api/devices/${device.body.data.id}`)
  assert(unboundDetail.body.data.externalIdentity === null, '解绑后外部身份仍然存在')

  console.log(JSON.stringify({
    adminList: true,
    adminCreate: true,
    rolePermissionSave: true,
    passwordReset: true,
    adminDelete: true,
    externalIdentityBind: true,
    externalIdentityPrefill: true,
    externalIdentityUnbind: true,
    errors,
  }, null, 2))
  assert(errors.length === 0, `页面运行错误：${errors.join(' | ')}`)
} finally {
  await browser.close()
  await api('/api/admin/roles/admin', {
    method: 'PATCH',
    body: JSON.stringify({ permissions: ['organization:manage', 'client:manage', 'agent:manage', 'employee:manage', 'audit:view'] }),
  }).catch(() => {})
  if (createdAdminId) await api(`/api/admin/users/${createdAdminId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeAccount?.body?.data?.id) await api(`/api/admin/employees/${employeeAccount.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/devices/${device.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/departments/${department.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/departments/${departmentB.body.data.id}`, { method: 'DELETE' }).catch(() => {})
}
