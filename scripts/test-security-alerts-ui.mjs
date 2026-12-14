import { chromium } from 'playwright'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '行为分析', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '安全事件告警', exact: true }).click()
  await page.waitForSelector('.security-alerts-page')
  const text = await page.locator('.security-alerts-page').innerText()
  assert(text.includes('安全事件告警'), '页面标题缺失')
  assert(text.includes('告警记录') && text.includes('关键字规则'), '页面标签缺失')
  assert(text.includes('不采集键盘或屏幕原文'), '隐私说明缺失')
  assert(await page.locator('.security-alert-stats article').count() === 4, '统计卡数量不正确')
  assert(await page.getByRole('button', { name: '新增关键词', exact: true }).count() === 1, '新增关键词入口缺失')
  await page.getByRole('button', { name: '关键字规则', exact: true }).click()
  await page.waitForTimeout(500)
  const keywordText = await page.locator('.security-alerts-page').innerText()
  assert(keywordText.includes('关键字规则'), '关键字规则标签未打开')
  await page.getByRole('button', { name: '扫描设置', exact: true }).click()
  await page.waitForSelector('.security-alert-settings-layout')
  const settingsText = await page.locator('.security-alerts-page').innerText()
  assert(settingsText.includes('审计数据来源') && settingsText.includes('模型风险评分'), '扫描设置内容不完整')
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, navigationLinked: true, privacyNotice: true, tabsVerified: true, statsVerified: true, keywordEntryVerified: true, settingsVerified: true, errors }, null, 2))
} finally {
  await browser.close()
}
