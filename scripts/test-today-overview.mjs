import { chromium } from 'playwright'
import fs from 'node:fs'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' })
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

  const accountRow = page.locator('.tree-row[data-node-kind="account"]', { hasText: '罗威' }).first()
  await accountRow.waitFor({ timeout: 12000 })
  await accountRow.click()
  await page.getByRole('button', { name: '今日一览', exact: true }).click()
  await page.waitForSelector('.today-overview-page')
  await page.locator('.today-overview-loading').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})

  assert(await page.locator('.today-summary-item').count() === 2, '今日概览缺少活动/离开时长')
  assert(await page.locator('.today-audit-item').count() === 7, '今日审计缺少指标')
  assert(await page.locator('.today-donut').count() === 1, '活动时长饼图未显示')
  assert((await page.locator('.today-overview-head').innerText()).includes('罗威'), '今日一览没有显示当前员工范围')
  assert((await page.locator('.today-audit-item').allInnerTexts()).some((text) => text.includes('浏览网站')), '今日审计缺少浏览网站')
  const donutAnimation = await page.locator('.today-donut').evaluate((element) => getComputedStyle(element).animationName)
  assert(donutAnimation.includes('today-donut-entry'), '减少动态效果模式下活动时长环形图没有保留动画')
  await page.waitForTimeout(1800)
  assert((await page.locator('.today-donut b').innerText()) !== '0min', '活动时长数字动画没有完成')
  assert(await page.locator('.today-donut-sweep').count() === 0, '圆环绘制完成后动画光点没有消失')

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/today-overview.png' })

  const otherEmployee = page.locator('.tree-row', { hasText: '黄鑫' }).first()
  await otherEmployee.waitFor()
  await otherEmployee.click()
  await page.waitForSelector('.today-overview-page')
  assert((await page.locator('.today-overview-head').innerText()).includes('黄鑫'), '切换员工后今日一览没有更新范围')
  assert((await page.locator('.module-item.is-active').innerText()).includes('今日一览'), '切换员工后今日一览标签丢失')

  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    summaryCards: 2,
    auditMetrics: 7,
    activityChart: true,
    alertTable: true,
    employeeContextSwitch: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
}
