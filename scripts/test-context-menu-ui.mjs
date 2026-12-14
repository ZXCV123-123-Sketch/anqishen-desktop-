import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const deptName = `右键测试岗位-${suffix}`
const renamedDeptName = `已重命名岗位-${suffix}`
const targetDeptName = `移动目标岗位-${suffix}`
const employeeName = `右键测试员工-${suffix}`
const domesticEmployeeName = `信创测试员工-${suffix}`
const renamedEmployeeName = `已重命名员工-${suffix}`
const renamedComputerName = `PC-${suffix}`
let cookie = ''

const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {}),
    },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const findNode = (nodes, id) => {
  for (const node of nodes) {
    if (node.id === id) return node
    const nested = findNode(node.children || [], id)
    if (nested) return nested
  }
  return null
}

await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const dept = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: deptName, parentId: 'company' }) })
const targetDept = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: targetDeptName, parentId: 'company' }) })
const employee = await api('/api/devices', {
  method: 'POST',
  body: JSON.stringify({
    name: employeeName,
    departmentId: dept.body.data.id,
    ip: '10.88.88.88',
    os: 'Windows 11 Professional',
    online: true,
    computerName: `OLD-PC-${suffix}`,
  }),
})
const domesticEmployee = await api('/api/devices', {
  method: 'POST',
  body: JSON.stringify({
    name: domesticEmployeeName,
    departmentId: dept.body.data.id,
    ip: '10.88.88.89',
    os: 'Kylin V10 SP3',
    online: true,
    computerName: `KYLIN-PC-${suffix}`,
  }),
})

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
let employeeConfirmText = ''
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })

const labels = () => page.locator('.org-context-menu .org-menu-label').allInnerTexts()
const row = (name) => page.locator('.tree-row', { hasText: name })
const openContext = async (name) => {
  await row(name).click({ button: 'right' })
  await page.waitForSelector('.org-context-menu')
}
const waitForTree = async (predicate) => {
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    const response = await api('/api/organizations/tree')
    if (predicate(response.body.data)) return response.body.data
    await page.waitForTimeout(100)
  }
  throw new Error('组织树状态未在预期时间内更新')
}

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  const companyRow = page.locator('.tree-row').first()
  await companyRow.click({ button: 'right' })
  await page.waitForSelector('.org-context-menu')
  const companyLabels = await labels()
  assert(!companyLabels.includes('删除部门'), '公司菜单不应出现删除部门')
  const companyDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出部门信息' }).click()
  const download = await companyDownload
  assert(download.suggestedFilename().startsWith('组织架构-'), '部门信息导出文件名不正确')
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '新建部门' }).click()
  await page.waitForSelector('.management-modal')
  await page.getByRole('button', { name: '取消' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })

  await openContext(deptName)
  const departmentLabels = await labels()
  assert(departmentLabels.includes('修改部门名') && departmentLabels.includes('删除部门'), '岗位菜单缺少核心操作')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.org-context-menu', { state: 'detached' })
  await openContext(deptName)
  await page.mouse.click(1300, 800)
  await page.waitForSelector('.org-context-menu', { state: 'detached' })

  await openContext(deptName)
  await page.getByRole('button', { name: '新建部门' }).click()
  await page.waitForSelector('.management-modal')
  assert(await page.locator('.management-modal select').inputValue() === dept.body.data.id, '岗位菜单新建部门未默认选中当前岗位')
  await page.getByRole('button', { name: '取消' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })

  await openContext(deptName)
  await page.getByRole('button', { name: '修改部门名' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal input').fill(renamedDeptName)
  await page.getByRole('button', { name: '保存修改' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForSelector(`.tree-row:has-text("${renamedDeptName}")`)

  await openContext(renamedDeptName)
  await page.getByRole('button', { name: '移动到' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal select').selectOption(targetDept.body.data.id)
  await page.getByRole('button', { name: '确认移动' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await waitForTree((tree) => findNode(tree, dept.body.data.id)?.parentId === targetDept.body.data.id)

  await openContext(targetDeptName)
  await page.getByRole('button', { name: '移动到' }).click()
  await page.waitForSelector('.management-modal')
  const moveLabels = await page.locator('.management-modal select option').allInnerTexts()
  assert(!moveLabels.some((label) => label.includes(renamedDeptName)), '移动岗位时不应允许选择自己的下级岗位')
  await page.getByRole('button', { name: '取消' }).click()

  await openContext(renamedDeptName)
  await page.getByRole('button', { name: '显示 IP 地址' }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).locator('.tree-ip').count() === 0, '关闭 IP 显示后仍显示 IP')
  await openContext(renamedDeptName)
  await page.getByRole('button', { name: '显示 IP 地址' }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).locator('.tree-ip').innerText() === '10.88.88.88', '重新开启 IP 显示失败')

  await api(`/api/devices/${employee.body.data.id}`, { method: 'PATCH', body: JSON.stringify({ online: false }) })
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '刷新' }).click()
  await page.waitForTimeout(500)
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '仅显示在线客户端' }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 0, '仅显示在线客户端筛选未生效')
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '仅显示在线客户端' }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 1, '关闭在线筛选后员工未恢复')

  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '显示指定平台客户端' }).click()
  const platformLabels = await page.locator('.org-menu-submenu .org-menu-label').allInnerTexts()
  assert(JSON.stringify(platformLabels) === JSON.stringify(['全部平台', 'Windows', '信创', 'macOS', 'Android', 'Linux']), '平台筛选子菜单内容或顺序不正确')
  assert(await page.locator('.org-menu-submenu .org-menu-check.is-checkbox').count() === 6, '平台菜单没有显示方形复选框')
  await page.getByRole('button', { name: '信创', exact: true }).click()
  await page.waitForTimeout(300)
  assert(await row(domesticEmployeeName).count() === 1, '信创筛选未显示信创客户端')
  assert(await row(employeeName).count() === 0, '信创筛选未隐藏 Windows 客户端')
  await page.getByRole('button', { name: 'Windows', exact: true }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 1 && await row(domesticEmployeeName).count() === 1, 'Windows + 信创多选筛选未同时生效')
  assert(await page.locator('.org-menu-submenu .org-menu-check.is-checkbox.is-on').count() === 2, '多选平台复选框勾选状态不正确')
  await page.getByRole('button', { name: '全部平台', exact: true }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 1 && await row(domesticEmployeeName).count() === 1, '恢复全部平台后客户端未显示')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.org-context-menu', { state: 'detached' })
  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '显示指定平台客户端' }).click()
  await page.getByRole('button', { name: 'Linux', exact: true }).click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 0 && await row(domesticEmployeeName).count() === 0, 'Linux 筛选未隐藏非 Linux 客户端')
  await page.getByRole('button', { name: '全部平台', exact: true }).click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForSelector('.org-context-menu', { state: 'detached' })

  await companyRow.click({ button: 'right' })
  await page.getByRole('button', { name: '折叠到顶层' }).click()
  await page.waitForTimeout(300)
  assert(await row(renamedDeptName).count() === 0, '折叠到顶层后下级岗位仍然显示')
  await companyRow.locator('.tree-caret').click()
  await page.waitForTimeout(300)
  assert(await row(targetDeptName).count() === 1, '展开公司后顶级岗位未恢复')
  await row(targetDeptName).locator('.tree-caret').click()
  await page.waitForTimeout(300)
  assert(await row(renamedDeptName).count() === 1, '展开岗位后下级岗位未恢复')
  await row(renamedDeptName).locator('.tree-caret').click()
  await page.waitForTimeout(300)
  assert(await row(employeeName).count() === 1, '展开下级岗位后员工未恢复')

  await openContext(employeeName)
  const employeeLabels = await labels()
  assert(employeeLabels.includes('修改客户端名') && employeeLabels.includes('删除客户端'), '员工菜单缺少核心操作')
  await page.getByRole('button', { name: '其他操作' }).click()
  const otherActionLabels = await page.locator('.org-menu-submenu .org-menu-label').allInnerTexts()
  const expectedOtherActions = ['关机', '重启', '提醒', '尝试开机', '锁定计算机', '解锁计算机', '卸载客户端', '临时管理密码', '下发管理密码', '提取日志', '上机码', '开放上机', '立即下机', '批量操作']
  assert(JSON.stringify(otherActionLabels) === JSON.stringify(expectedOtherActions), '其他操作子菜单内容不完整')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.org-context-menu', { state: 'detached' })
  await openContext(employeeName)
  await page.getByRole('button', { name: '修改客户端名' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal input').fill(renamedEmployeeName)
  await page.getByRole('button', { name: '保存修改' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForSelector(`.tree-row:has-text("${renamedEmployeeName}")`)

  await openContext(renamedEmployeeName)
  await page.getByRole('button', { name: '修改计算机名' }).click()
  await page.waitForSelector('.management-modal')
  await page.locator('.management-modal input').fill(renamedComputerName)
  await page.getByRole('button', { name: '保存修改' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await waitForTree((tree) => findNode(tree, employee.body.data.id)?.computerName === renamedComputerName)

  await openContext(targetDeptName)
  await page.getByRole('button', { name: '删除部门' }).click()
  await page.waitForSelector('.management-modal')
  const confirmText = await page.locator('.delete-dialog-content').innerText()
  assert(confirmText.includes(targetDeptName), '删除确认框未显示岗位名称')
  await page.getByRole('button', { name: '取消' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  assert(await row(targetDeptName).count() === 1, '取消删除后岗位消失')
  await openContext(targetDeptName)
  await page.getByRole('button', { name: '删除部门' }).click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await waitForTree((tree) => findNode(tree, dept.body.data.id)?.parentId === 'ungrouped')
  await waitForTree((tree) => !findNode(tree, targetDept.body.data.id))
  await page.waitForTimeout(500)
  assert(await row('未分组').count() === 1, '删除岗位后未分组节点不存在')
  await row('未分组').locator('.tree-caret').click()
  await page.waitForTimeout(300)
  assert(await row(renamedEmployeeName).count() === 1, '删除岗位后员工没有移动到未分组')

  await openContext(renamedEmployeeName)
  await page.getByRole('button', { name: '删除客户端' }).click()
  await page.waitForSelector('.management-modal')
  employeeConfirmText = await page.locator('.delete-dialog-content').innerText()
  assert(employeeConfirmText.includes(renamedEmployeeName), '删除用户确认框未显示当前用户名')
  await page.getByRole('button', { name: '取消' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  assert(await row(renamedEmployeeName).count() === 1, '取消删除后用户消失')
  await openContext(renamedEmployeeName)
  await page.getByRole('button', { name: '删除客户端' }).click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await page.waitForSelector('.management-modal', { state: 'detached' })
  await page.waitForTimeout(700)
  assert(await row(renamedEmployeeName).count() === 0, '确认删除后用户仍然存在')
  await waitForTree((tree) => !findNode(tree, employee.body.data.id))

  console.log(JSON.stringify({
    companyLabels,
    departmentLabels,
    employeeLabels,
    otherActionLabels,
    platformLabels,
    xinchuangFilter: true,
    download: download.suggestedFilename(),
    departmentRename: true,
    departmentMove: true,
    moveDescendantBlocked: true,
    ipToggle: true,
    onlineFilter: true,
    platformMultiSelect: true,
    collapseAll: true,
    employeeRename: true,
    computerRename: true,
    departmentDeleteConfirmation: true,
    departmentDeleteReassign: true,
    employeeDeleteConfirmation: true,
    employeeConfirmText,
    errors,
  }, null, 2))
  assert(errors.length === 0, `页面运行错误：${errors.join(' | ')}`)
} finally {
  await browser.close()
  await api(`/api/devices/${employee.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/devices/${domesticEmployee.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/departments/${dept.body.data.id}`, { method: 'DELETE' }).catch(() => {})
  await api(`/api/departments/${targetDept.body.data.id}`, { method: 'DELETE' }).catch(() => {})
}