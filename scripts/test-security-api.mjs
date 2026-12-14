import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8798
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-security-'))
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let index = 0; index < 50; index += 1) {
  await sleep(120)
  try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
}
if (!ready) throw new Error('API not ready')

const login = async (password, captcha = {}) => {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' },
    body: JSON.stringify({ username: 'admin', password, ...captcha }),
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}
const out = {}
try {
  const blocked = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  })
  out.crossSiteBlocked = blocked.status

  for (let index = 0; index < 3; index += 1) await login('wrong-password')
  const requiresCaptcha = await login('admin123')
  out.captchaRequired = requiresCaptcha.status === 400 && requiresCaptcha.body?.error?.code === 'CAPTCHA_REQUIRED'

  const captchaResponse = await fetch(`${base}/api/auth/captcha`)
  const captcha = (await captchaResponse.json()).data
  const parts = captcha.question.match(/(\d+)\s*\+\s*(\d+)/)
  const answer = Number(parts[1]) + Number(parts[2])
  const success = await login('admin123', { captchaId: captcha.id, captchaAnswer: answer })
  out.captchaLogin = success.status
  out.captchaQuestion = captcha.question
  out.permissions = success.body?.data?.user?.permissions
  console.log(JSON.stringify(out, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}