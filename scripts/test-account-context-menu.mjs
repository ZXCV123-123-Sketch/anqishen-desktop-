import { chromium } from 'playwright'
import fs from 'node:fs'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(600)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  let accountRow = page.locator('.tree-row[data-node-kind="account"]').filter({ hasText: '罗威' }).first()
  if (await accountRow.count() === 0) {
    accountRow = page.locator('.tree-row[data-node-kind="account"]').first()
  }
  await accountRow.waitFor()
  const employeeName = (await accountRow.locator('.tree-name').innerText()).trim()
  await accountRow.click({ button: 'right' })
  await page.waitForSelector('.org-context-menu')

  const menu = page.locator('.org-context-menu')
  const menuText = await menu.innerText()
  const expectedItems = [
    '查看员工账号', '管理员工账号', '查看防护策略', '实时沟通', '通知消息',
    '远程文件管理', '远程协助', '打开 SSH', '其他操作', '修改客户端名',
    '修改计算机名', '绑定外部身份', '移动到', '删除客户端', '显示 IP 地址',
    '仅显示在线客户端', '显示指定平台客户端', '折叠到顶层', '刷新',
  ]
  for (const label of expectedItems) assert(menuText.includes(label), `右键菜单缺少：${label}`)

  await menu.getByRole('button', { name: /其他操作/ }).click()
  const submenu = menu.locator('.org-menu-submenu')
  await submenu.waitFor()
  const submenuText = await submenu.innerText()
  for (const label of ['关机', '重启', '锁定计算机', '解锁计算机', '批量操作']) {
    assert(submenuText.includes(label), `其他操作子菜单缺少：${label}`)
  }

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/account-context-menu.png' })

  await menu.getByRole('button', { name: '查看员工账号', exact: true }).click()
  await page.waitForSelector('.account-detail-page')
  assert((await page.locator('.account-detail-page').innerText()).includes(employeeName), '查看员工账号没有打开对应员工')

  await accountRow.click()
  await page.waitForFunction(() => document.querySelector('.basic-info-page') || document.querySelector('.workspace-state.is-empty'))
  assert(await page.locator('.account-detail-page').count() === 0, '普通点击员工仍错误停留在账号详情页')
  if (await page.locator('.basic-info-page').count()) {
    assert((await page.locator('.basic-info-page').innerText()).includes(employeeName), '普通点击员工没有打开当前电脑基本信息')
  }
  assert(errors.length === 0, errors.join(' | '))

  console.log(JSON.stringify({
    employeeName,
    accountMenuItems: expectedItems.length,
    otherActionsAvailable: true,
    viewAccountWorks: true,
    normalClickLeavesAccountDetail: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
}