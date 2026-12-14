import { chromium } from 'playwright'
import { primaryNav } from '../src/data.js'
import { moduleMenus, defaultSecondary } from '../src/navigationData.js'

const IMPLEMENTED = new Set([
  'terminal:窗口列表',
  'terminal:进程列表',
  'terminal:服务列表',
  'terminal:启动项',
  'terminal:计划任务',
  'terminal:账户列表',
  'terminal:软件列表',
  'terminal:设备列表',
  'terminal:共享列表',
  'terminal:磁盘信息',
  'terminal:远程文件',
  'terminal:实时流量',
  'terminal:通信列表',
  'toolbox:实时屏幕',
  'toolbox:远程协助',
  'toolbox:实时沟通',
  'toolbox:沟通日志',
  'toolbox:通知消息',
  'toolbox:密码重置',
  'toolbox:信息收集',
  'toolbox:问卷调查',
  'toolbox:待办任务',
  'toolbox:USB存储库',
  'toolbox:网址库',
  'toolbox:内部互联区',
  'toolbox:审批流程库',
  'toolbox:水印模板',
  'toolbox:条件库',
  'toolbox:人脸库',
  'home:基本信息', 'home:待审批事务', 'home:策略集管理', 'home:策略使用', 'home:今日一览',
  'home:远程文件', 'home:终端画像', 'home:时间画像',
  'system:Agent接入管理', 'system:系统配置', 'system:系统升级', 'system:系统授权', 'system:局域网安装', 'system:申请日志', 'system:账户管理', 'system:操作日志',
  'security:应用管控',
  'security:网站控制',
  'security:打印管理',
  'local-audit:文件操作',
  'local-audit:U盘使用',
  'local-audit:屏幕录像',
  'network-audit:浏览网站',
  'network-audit:电子邮件',
  'network-audit:网络访问',
  'network-audit:网络搜索',
  'network-audit:上传下载',
  'network-audit:AI调用程序',
  'network-audit:AI文件操作',
  'network-audit:豆包',
  'network-audit:千问',
  'network-audit:Deepseek',
  'network-audit:元宝',
  'network-audit:Mimo',
  'network-audit:钉钉',
  'network-audit:飞书',
  'behavior:工作效率',
  'behavior:离职风险',
  'behavior:员工加班',
  'behavior:终端未关机',
  'behavior:终端使用率',
  'behavior:模型分析',
  'behavior:浏览网站',
  'behavior:即时通讯',
  'behavior:邮件发送',
  'behavior:网络搜索',
  'behavior:终端打印',
  'behavior:文件操作',
  'behavior:USB文件操作',
  'behavior:AI工具使用',
  'behavior:办公应用标准',
  'behavior:自定义应用',
  'behavior:自定义网址',
])
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
let checked = 0
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  for (const primary of primaryNav) {
    await page.locator('.primary-nav').getByRole('button', { name: primary.label, exact: true }).click()
    const groups = moduleMenus[primary.id] || []
    for (const group of groups) {
      for (const item of group.items) {
        if (IMPLEMENTED.has(`${primary.id}:${item}`)) continue
        const button = page.locator('.module-nav').getByRole('button', { name: item, exact: true })
        await button.click()
        const placeholder = page.locator('.workspace-state.is-empty', { hasText: `「${item}」功能尚未接入` })
        await placeholder.waitFor({ timeout: 5000 })
        assert(await page.locator('.department-page').count() === 0, `${primary.label} / ${item} 错误展示了部门页面`)
        checked += 1
      }
    }
  }
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ primaryCount: primaryNav.length, placeholderCount: checked, allMenusCovered: true, errors }, null, 2))
} finally {
  await browser.close()
}
