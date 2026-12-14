import { chromium } from 'playwright'
const base = 'http://127.0.0.1:8787'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('400') && !message.text().includes('401')) errors.push(message.text())
})
try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  for (let index = 0; index < 3; index += 1) {
    await page.locator('.login-input input').nth(1).fill('wrong-password')
    await page.locator('.login-submit').click()
    await page.waitForTimeout(350)
  }
  await page.locator('.login-input input').nth(0).fill('admin');
  await page.locator('.login-input input').nth(1).fill('admin123')
  await page.locator('.login-submit').click()
  await page.waitForSelector('.login-captcha')
  const question = await page.locator('.login-captcha-question b').innerText()
  const parts = question.match(/(\d+)\s*\+\s*(\d+)/)
  const answer = Number(parts[1]) + Number(parts[2])
  await page.locator('.login-captcha input').fill(String(answer))
  await page.locator('.login-submit').click()
  await page.waitForSelector('.app-shell')
  console.log(JSON.stringify({ captchaQuestion: question, captchaAnswer: answer, loginAfterCaptcha: true, errors }, null, 2))
  if (errors.length) throw new Error(`页面运行错误：${errors.join(' | ')}`)
} finally {
  await browser.close()
  const captchaResponse = await fetch(`${base}/api/auth/captcha`)
  const captcha = (await captchaResponse.json()).data
  const parts = captcha.question.match(/(\d+)\s*\+\s*(\d+)/)
  await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123', captchaId: captcha.id, captchaAnswer: Number(parts[1]) + Number(parts[2]) }),
  }).catch(() => {})
}