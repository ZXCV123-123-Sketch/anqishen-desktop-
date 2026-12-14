import fs from 'node:fs'
import { db } from '../server/database.js'

const envText = fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : ''
const readEnv = (name) => {
  const line = envText.split('\n').find((item) => item.startsWith(name + '='))
  return line ? line.slice(name.length + 1).trim() : ''
}
const baseUrl = readEnv('AI_ANALYSIS_BASE_URL')
const apiKey = readEnv('AI_ANALYSIS_API_KEY')
const model = readEnv('AI_ANALYSIS_MODEL') || 'deepseek-v4.1-flash'
if (!baseUrl || !apiKey) throw new Error('missing AI config in .env.local')

const base = 'http://127.0.0.1:8787'
const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
if (!login.ok) throw new Error('login failed ' + login.status)
const cookie = login.headers.get('set-cookie').split(';')[0]
const save = await fetch(`${base}/api/model-analysis/config`, { method: 'PATCH', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ baseUrl, apiKey, model, timeoutMs: 180000 }) })
const saveBody = await save.json()
if (!save.ok) throw new Error('save failed ' + save.status + ' ' + JSON.stringify(saveBody))
const stored = db.prepare("SELECT value FROM system_settings WHERE id = 'model_analysis_provider'").get()?.value || ''
const storedParsed = JSON.parse(stored)
const leaksPlaintext = stored.includes(apiKey)
const encryptedFormat = String(storedParsed.apiKeyEnc || '').startsWith('v1:')

const configRes = await fetch(`${base}/api/model-analysis/config`, { headers: { cookie } })
const config = (await configRes.json()).data
const statusRes = await fetch(`${base}/api/model-analysis/status`, { headers: { cookie } })
const status = (await statusRes.json()).data

const mod = await import('../server/modelSettings.js')
const resolved = mod.getProviderConfig()

console.log(JSON.stringify({
  saveStatus: save.status,
  configured: status.configured,
  hasApiKey: status.hasApiKey,
  baseUrlExposedForEditing: config.baseUrl === baseUrl,
  apiKeyNeverReturned: !('apiKey' in config) && !('apiKeyEnc' in config),
  storedEncrypted: encryptedFormat,
  plaintextNotStored: !leaksPlaintext,
  decryptMatches: resolved.apiKey === apiKey && resolved.baseUrl === baseUrl,
  model: resolved.model,
}, null, 2))

if (!encryptedFormat || leaksPlaintext || !status.configured || !resolved.apiKey) process.exit(1)