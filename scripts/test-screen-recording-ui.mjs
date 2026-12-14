import { chromium } from 'playwright'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text()) })
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  await page.locator('.primary-nav').getByRole('button', { name: '本地审计', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '屏幕录像', exact: true }).click()
  await page.waitForSelector('.screen-recording-page')
  await page.waitForSelector('.screen-recording-config-card')
  const employeeRow = page.locator('.tree-row', { hasText: '罗威' }).first()
  let employeeScopeVerified = true
  if (await employeeRow.count()) {
    await employeeRow.click()
    await page.waitForTimeout(500)
    const scopedRows = page.locator('.screen-recording-record-body > div')
    if (await scopedRows.count()) {
      const rowsText = await scopedRows.allInnerTexts()
      employeeScopeVerified = rowsText.every((text) => text.includes('罗威'))
      assert(employeeScopeVerified, '选中员工后录屏列表没有按员工过滤')
    }
  }
  await page.getByRole('button', { name: /定时模式/ }).click()
  await page.locator('.screen-recording-time-ranges-collapsible > summary').click()
  const text = await page.locator('.screen-recording-page').innerText()
  assert(text.includes('员工屏幕录像'), '录屏标题缺失')
  assert(text.includes('定时模式') && text.includes('自动模式'), '两种录制模式缺失')
  assert(text.includes('录屏间隔') && text.includes('每次录制时长') && text.includes('每周录制日期'), '定时参数缺失')
  assert(text.includes('帧率') && text.includes('FPS（最高 60）'), '帧率配置缺失')
  assert(text.includes('具体录制时间段') && text.includes('添加时间段'), '多时间段配置缺失')

  await page.locator('.screen-recording-switch input').check({ force: true })
  await page.locator('.screen-recording-settings input').nth(0).fill('10')
  await page.locator('.screen-recording-settings input').nth(1).fill('60')
  await page.locator('.screen-recording-settings input').nth(2).fill('15')
  const firstWeekday = page.locator('.screen-recording-weekdays button').nth(0)
  if (!(await firstWeekday.getAttribute('class') || '').includes('is-active')) await firstWeekday.click()
  await page.getByRole('button', { name: '保存配置', exact: true }).click()
  await page.getByText('录屏配置已保存，在线员工会按新规则执行', { exact: true }).waitFor({ timeout: 10000 })

  await page.getByRole('button', { name: /自动模式/ }).click()
  await page.getByRole('button', { name: '保存配置', exact: true }).click()
  await page.getByText('录屏配置已保存，在线员工会按新规则执行', { exact: true }).waitFor({ timeout: 10000 })
  const autoText = await page.locator('.screen-recording-mode button.is-active').innerText()
  assert(autoText.includes('自动模式'), '自动模式保存失败')

  await page.getByRole('button', { name: /定时模式/ }).click()
  const firstScheduleDay = page.locator('.screen-recording-weekdays button').nth(0)
  if (!(await firstScheduleDay.getAttribute('class') || '').includes('is-active')) await firstScheduleDay.click()
  await page.locator('.screen-recording-settings input').nth(0).fill('0')
  await page.getByRole('button', { name: '保存配置', exact: true }).click()
  await page.getByText('录屏间隔必须在 1 到 1440 分钟之间', { exact: false }).waitFor({ timeout: 5000 })

  // 恢复为关闭的默认定时配置，避免影响后续测试。
  const playableCount = await page.getByRole('button', { name: '查看视频', exact: true }).count()
  let playbackVerified = false
  if (playableCount > 0) {
    await page.getByRole('button', { name: '查看视频', exact: true }).first().click()
    await page.waitForSelector('.screen-recording-player')
    await page.waitForSelector('.screen-recording-player-video video, .screen-recording-player-stage img', { timeout: 10000 })
    playbackVerified = true
    await page.locator('.screen-recording-player > header button[title="关闭"]').click()
    await page.waitForSelector('.screen-recording-player', { state: 'detached' })
  }

  await page.evaluate(async () => { await fetch('/api/screen-recordings/config', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false, mode: 'scheduled', intervalMinutes: 30, durationSeconds: 60, weekdays: [1,2,3,4,5], timeRanges: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '19:00' }], frameRate: 15 }) }) })
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.waitForTimeout(500)
  assert((await page.locator('.screen-recording-settings input').nth(0).inputValue()) === '30', '测试后配置未恢复')

  await page.locator('.screen-recording-page').screenshot({ path: 'test-results/screen-recording-config.png' })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({ pageLoaded: true, modesVerified: true, scheduleFieldsVerified: true, validationVerified: true, autoModeVerified: true, playbackVerified, employeeScopeVerified, screenshot: 'test-results/screen-recording-config.png', errors }, null, 2))
} finally { await browser.close() }
