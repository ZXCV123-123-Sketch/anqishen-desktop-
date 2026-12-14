import { chromium } from 'playwright'
import fs from 'node:fs'

const base = 'http://127.0.0.1:5173/'
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(600)
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  let employeeRow = page.locator('.tree-row', { hasText: '罗威' }).first()
  if (await employeeRow.count() === 0) {
    employeeRow = page.locator('.tree-row').filter({ has: page.locator('.tree-node-os') }).first()
  }
  await employeeRow.waitFor()
  await employeeRow.click()
  await page.getByRole('button', { name: '时间画像', exact: true }).click()
  await page.waitForSelector('.portrait')

  const timeline = page.locator('.timeline-scroll')
  const zoomControl = page.locator('.portrait-zoom')
  const zoomIn = zoomControl.getByTitle('放大')
  const zoomOut = zoomControl.getByTitle('缩小')
  const zoomRange = zoomControl.locator('input[type="range"]')
  const before = await zoomControl.boundingBox()
  assert(before, '缩放控件不可见')

  for (let index = 0; index < 10; index += 1) await zoomIn.click()
  await page.waitForTimeout(200)
  assert(await zoomRange.inputValue() === '3', '放大未达到最大值')
  const dimensions = await timeline.evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }))
  assert(dimensions.scrollWidth > dimensions.clientWidth, '放大后时间轴没有产生横向滚动')
  await timeline.evaluate((element) => { element.scrollLeft = element.scrollWidth })
  await page.waitForTimeout(100)
  const afterZoom = await zoomControl.boundingBox()
  assert(afterZoom, '放大后缩放控件不可见')

  for (let index = 0; index < 10; index += 1) await zoomOut.click()
  await page.waitForTimeout(200)
  assert(await zoomRange.inputValue() === '1', '缩小未恢复到默认值')
  const afterReset = await zoomControl.boundingBox()
  assert(afterReset, '缩小后缩放控件不可见')

  const viewport = page.viewportSize()
  for (const [label, box] of [['放大后', afterZoom], ['缩小后', afterReset]]) {
    assert(box.x >= 0 && box.x + box.width <= viewport.width, `${label}缩放控件超出可视化区域`)
    assert(Math.abs(box.x - before.x) <= 2, `${label}缩放控件位置发生移动`)
  }

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/time-portrait-zoom.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    zoomControlStable: true,
    maximumZoom: 3,
    minimumZoom: 1,
    horizontalScrollable: dimensions.scrollWidth > dimensions.clientWidth,
    controlBefore: before,
    controlAfterZoom: afterZoom,
    controlAfterReset: afterReset,
    errors,
  }, null, 2))
} finally {
  await browser.close()
}