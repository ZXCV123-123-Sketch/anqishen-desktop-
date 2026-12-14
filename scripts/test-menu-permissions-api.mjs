import { chromium } from 'playwright'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const username = `menutest${suffix}`
const password = 'MenuTest12345'
const displayName = `菜单权限测试-${suffix}`
let superCookie = ''
let restrictedCookie = ''
let createdId = null

const api = async (path, options = {}, cookie = '') => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {}),
    },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return {
    status: response.status,
    body: await response.json().catch(() => null),
    cookie: setCookie?.split(';')[0] || '',
  }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const login = async (account, accountPassword) => api('/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username: account, password: accountPassword }),
})

try {
  const superLogin = await login('admin', 'admin123')
  assert(superLogin.status === 200, '超级管理员登录失败')
  superCookie = superLogin.cookie

  const created = await api('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      username,
      displayName,
      role: 'admin',
      password,
      allDepartments: true,
      managedDepartments: [],
      allMenus: false,
      menuPermissions: ['home:基本信息'],
      mustChangePassword: false,
    }),
  }, superCookie)
  assert(created.status === 201, `受限管理员创建失败：${created.body?.error?.message || created.status}`)
  createdId = created.body.data.id

  const restrictedLogin = await login(username, password)
  assert(restrictedLogin.status === 200, '受限管理员登录失败')
  restrictedCookie = restrictedLogin.cookie

  const me = await api('/api/auth/me', {}, restrictedCookie)
  assert(me.body.data.user.allMenus === false, '刷新会话后丢失全部功能标记')
  assert(me.body.data.user.menuPermissions.includes('home:基本信息'), '刷新会话后丢失菜单权限')

  assert((await api('/api/organizations/tree', {}, restrictedCookie)).status === 200, '基础组织树不应被菜单权限拦截')
  assert((await api('/api/devices?q=', {}, restrictedCookie)).status === 200, '基本信息菜单无法读取终端列表')
  assert((await api('/api/devices/unknown/activity?date=2026-12-01', {}, restrictedCookie)).status === 403, '未授权时间画像仍可访问活动接口')
  assert((await api('/api/audit/logs', {}, restrictedCookie)).status === 403, '未授权操作日志仍可访问审计接口')
  assert((await api('/api/admin/employees', {}, restrictedCookie)).status === 403, '未授权账户管理仍可读取员工账号')

  const updated = await api(`/api/admin/users/${createdId}`, {
    method: 'PATCH',
    body: JSON.stringify({ allMenus: false, menuPermissions: ['system:操作日志'] }),
  }, superCookie)
  assert(updated.status === 200, '更新受限管理员权限失败')

  const refreshedMe = await api('/api/auth/me', {}, restrictedCookie)
  assert(refreshedMe.body.data.user.menuPermissions.includes('system:操作日志'), '权限修改后当前会话未及时生效')
  assert((await api('/api/audit/logs', {}, restrictedCookie)).status === 200, '授权操作日志后仍无法访问审计接口')
  assert((await api('/api/devices?q=', {}, restrictedCookie)).status === 403, '取消基本信息权限后仍可读取终端列表')

  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await page.locator('.login-input input').nth(0).fill(username)
    await page.locator('.login-input input').nth(1).fill(password)
    await page.locator('.login-submit').click()
    await page.waitForSelector('.app-shell')
    const primaryLabels = await page.locator('.primary-tab span').allTextContents()
    assert(primaryLabels.length === 1 && primaryLabels[0] === '系统管理', `一级菜单过滤错误：${primaryLabels.join(',')}`)
    const moduleLabels = await page.locator('.module-nav .module-item span:last-child').allTextContents()
    assert(moduleLabels.includes('操作日志') && !moduleLabels.includes('账户管理'), `二级菜单过滤错误：${moduleLabels.join(',')}`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.app-shell')
    assert((await page.locator('.primary-tab span').allTextContents()).join(',') === '系统管理', '刷新后菜单权限丢失')
    assert(errors.length === 0, `页面运行错误：${errors.join(' | ')}`)
  } finally {
    await browser.close()
  }

  console.log(JSON.stringify({
    sessionPermissionsPersisted: true,
    apiMenuGuards: true,
    permissionChangesImmediate: true,
    primaryNavigationFiltered: true,
    secondaryNavigationFiltered: true,
    refreshKeepsPermissions: true,
  }, null, 2))
} finally {
  if (createdId && superCookie) {
    await api(`/api/admin/users/${createdId}`, { method: 'DELETE' }, superCookie).catch(() => {})
  }
}