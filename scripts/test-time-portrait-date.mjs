import { chromium } from 'playwright'
import fs from 'node:fs'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const dateKey = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const today = new Date()
const todayKey = dateKey(today)
const previous = new Date(today)
previous.setDate(previous.getDate() - 1)
const previousKey = dateKey(previous)

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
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

  const deviceRow = page.locator('.tree-row[data-node-kind="device"]').first()
  await deviceRow.waitFor({ timeout: 12000 })
  await deviceRow.click()
  await page.waitForSelector('.basic-info-page')
  await page.getByRole('button', { name: '时间画像', exact: true }).click()
  await page.waitForSelector('.portrait-date-nav')
  const dateInput = page.locator('input[aria-label="选择时间画像日期"]')
  assert(await dateInput.inputValue() === todayKey, '时间画像默认日期不是今天')
  assert(await dateInput.getAttribute('max') === todayKey, '日期选择器没有限制未来日期')
  const statusSummary = page.locator('.track-summary').first()
  assert((await statusSummary.innerText()).startsWith('在岗'), '状态累计时长没有明确标记为在岗时长')
  assert((await statusSummary.getAttribute('title')).includes('离线'), '在岗时长说明没有解释离线时间不计入')

  const previousResponse = page.waitForResponse((response) => response.url().includes('/activity?date=') && response.url().endsWith(previousKey))
  await page.getByRole('button', { name: '前一天' }).click()
  assert((await previousResponse).status() === 200, '前一天活动数据请求失败')
  await page.waitForFunction((expected) => document.querySelector('input[aria-label="选择时间画像日期"]')?.value === expected, previousKey)
  assert(await page.locator('.portrait-today').isVisible(), '历史日期没有显示“今天”快捷按钮')
  assert(await page.getByRole('button', { name: '后一天' }).isEnabled(), '历史日期不能切换到后一天')
  assert((await page.locator('.ruler-head').innerText()).includes(`${previous.getMonth() + 1}月${previous.getDate()}日`), '时间轴日期没有同步更新')

  const todayResponse = page.waitForResponse((response) => response.url().includes('/activity?date=') && response.url().endsWith(todayKey))
  await page.getByRole('button', { name: '后一天' }).click()
  assert((await todayResponse).status() === 200, '返回今天活动数据请求失败')
  await page.waitForFunction((expected) => document.querySelector('input[aria-label="选择时间画像日期"]')?.value === expected, todayKey)
  assert(await page.getByRole('button', { name: '后一天' }).isDisabled(), '今天日期仍可继续向后切换')
  assert(await page.locator('.portrait-today').count() === 0, '回到今天后仍显示“今天”快捷按钮')

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/time-portrait-date.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    datePickerVisible: true,
    defaultToday: todayKey,
    previousDaySwitch: true,
    crossDayQuery: true,
    todayShortcut: true,
    futureDateBlocked: true,
    rulerDateSynced: true,
    errors,
  }, null, 2))
} finally {
  await browser.close()
}
