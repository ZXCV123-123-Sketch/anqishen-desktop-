import { chromium } from 'playwright'
import fs from 'node:fs'

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')

  await page.locator('.primary-nav').getByRole('button', { name: '行为分析', exact: true }).click()
  await page.locator('.module-nav').getByRole('button', { name: '模型分析', exact: true }).click()
  await page.waitForSelector('.model-analysis-page')

  const pageText = await page.locator('.model-analysis-page').innerText()
  assert(pageText.includes('模型分析'), '页面标题缺失')
  assert(pageText.includes('可分析终端') && pageText.includes('在线终端') && pageText.includes('已选数据源') && pageText.includes('模型状态'), '统计卡不完整')
  assert(pageText.includes('创建分析任务') && pageText.includes('参考数据源') && pageText.includes('当前分析范围'), '分析工作台内容不完整')
  await page.waitForSelector('.model-analysis-service-state.is-ready', { timeout: 10000 })
  const configuredText = await page.locator('.model-analysis-service-state').innerText()
  assert(configuredText.includes('模型已配置'), '模型服务未配置或状态检测失败')
  assert(pageText.includes('分析结果仅供管理参考'), '安全边界说明缺失')
  assert(await page.locator('.model-analysis-stats article').count() === 4, '统计卡数量不正确')
  assert(await page.locator('.model-analysis-compact-field select option').count() === 4, '分析类型下拉数量不正确')
  await page.locator('.model-analysis-source-dropdown > summary').click()
  await page.waitForSelector('.model-analysis-source-menu')
  assert(await page.locator('.model-analysis-source-menu button').count() >= 6, '参考数据源下拉内容不完整')
  await page.locator('.model-analysis-source-dropdown > summary').click()

  await page.getByRole('button', { name: '近7天', exact: true }).click()
  assert(await page.locator('.model-analysis-compact-field select').inputValue() === 'weekly', '近7天没有自动切换到周度分析')

  await page.getByRole('button', { name: '模型配置', exact: true }).click()
  await page.waitForSelector('.model-analysis-modal', { timeout: 10000 })
  await page.waitForSelector('.model-analysis-model-option', { timeout: 10000 })
  const modelListText = await page.locator('.model-analysis-model-list').innerText()
  assert(modelListText.includes('deepseek-v4.1-flash'), '模型列表未展示当前模型')
  assert(await page.locator('.model-analysis-model-option').count() > 1, '可用模型列表为空')
  await page.locator('.model-analysis-modal-close').click()
  await page.waitForSelector('.model-analysis-modal', { state: 'detached' })

  await page.locator('.model-analysis-compact-field select').selectOption('custom')
  await page.locator('.model-analysis-question textarea').fill('请分析这名员工本周的主要工作内容和异常时间。')
  await page.getByRole('button', { name: '开始分析', exact: true }).click()
  await page.waitForSelector('.model-analysis-result-content', { timeout: 90000 })
  const resultText = await page.locator('.model-analysis-result-content').innerText()
  assert(resultText.includes('关键发现') && resultText.includes('异常与变化') && resultText.includes('管理建议'), '分析结果结构不完整')

  await page.getByRole('button', { name: '分析记录', exact: true }).click()
  await page.waitForSelector('.model-analysis-history-row', { timeout: 10000 })
  const historyText = await page.locator('.model-analysis-history').innerText()
  assert(historyText.includes('已完成') && historyText.includes('deepseek-v4.1-flash'), '分析记录未保存或模型信息不正确')
  await page.getByRole('button', { name: '分析工作台', exact: true }).click()
  await page.waitForSelector('.model-analysis-layout')

  fs.mkdirSync('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/model-analysis.png', fullPage: true })
  assert(errors.length === 0, errors.join(' | '))
  console.log(JSON.stringify({
    pageLoaded: true,
    navigationLinked: true,
    statsVerified: true,
    analysisTypesVerified: true,
    dataSourcesVerified: true,
    modelListVerified: true,
    sevenDayRangeVerified: true,
    tabsVerified: true,
    screenshot: 'test-results/model-analysis.png',
    errors,
  }, null, 2))
} finally {
  await browser.close()
}
