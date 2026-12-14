import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { db, databaseFile } from './database.js'

const DEFAULT_MODEL = 'deepseek-v4.1-flash'
const DEFAULT_TIMEOUT_MS = 180000
const PROVIDER_SETTING_ID = 'model_analysis_provider'
const MODEL_SETTING_ID = 'model_analysis_model'
const SECRET_FILE = path.join(path.dirname(databaseFile), '.model-analysis-secret')

const normalizeText = (value, fallback = '') => String(value ?? fallback).trim()
const safeNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

let cachedSecret = null
const secretKey = () => {
  if (cachedSecret) return cachedSecret
  const envSecret = normalizeText(process.env.MODEL_ANALYSIS_SECRET)
  if (envSecret) {
    cachedSecret = crypto.createHash('sha256').update(envSecret).digest()
    return cachedSecret
  }
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const raw = fs.readFileSync(SECRET_FILE, 'utf8').trim()
      if (raw) {
        cachedSecret = Buffer.from(raw, 'base64')
        return cachedSecret
      }
    }
    const key = crypto.randomBytes(32)
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true })
    fs.writeFileSync(SECRET_FILE, key.toString('base64'), { mode: 0o600 })
    cachedSecret = key
    return cachedSecret
  } catch (error) {
    cachedSecret = null
    throw new Error(`模型密钥文件读写失败：${error.message || '未知错误'}`)
  }
}

const encryptText = (text) => {
  const value = String(text || '')
  if (!value) return ''
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', secretKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

const decryptText = (payload) => {
  const value = String(payload || '')
  if (!value) return ''
  if (!value.startsWith('v1:')) return value
  const parts = value.split(':')
  if (parts.length !== 4) return ''
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(parts[1], 'base64'))
    decipher.setAuthTag(Buffer.from(parts[2], 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64')), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}

const readSetting = (id) => {
  try { return db.prepare('SELECT value FROM system_settings WHERE id = ?').get(id)?.value || '' } catch { return '' }
}
const writeSetting = (id, value) => {
  db.prepare(`INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(id, value, new Date().toISOString())
}

export const getStoredModel = () => {
  const raw = readSetting(MODEL_SETTING_ID)
  if (!raw) return ''
  try { return normalizeText(JSON.parse(raw)) } catch { return normalizeText(raw) }
}

export const getStoredProvider = () => {
  const raw = readSetting(PROVIDER_SETTING_ID)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return {
      baseUrl: normalizeText(parsed.baseUrl).replace(/\/+$/, ''),
      apiKey: decryptText(parsed.apiKeyEnc || parsed.apiKey || ''),
      model: normalizeText(parsed.model),
      timeoutMs: clamp(safeNumber(parsed.timeoutMs) || DEFAULT_TIMEOUT_MS, 5000, 180000),
    }
  } catch {
    return null
  }
}

export const resolveModel = () => getStoredProvider()?.model || getStoredModel() || normalizeText(process.env.AI_ANALYSIS_MODEL, DEFAULT_MODEL)

export const getProviderConfig = () => {
  const stored = getStoredProvider()
  const baseUrl = (stored?.baseUrl || normalizeText(process.env.AI_ANALYSIS_BASE_URL)).replace(/\/+$/, '')
  const apiKey = stored?.apiKey || normalizeText(process.env.AI_ANALYSIS_API_KEY)
  const model = stored?.model || resolveModel()
  const timeoutMs = stored?.timeoutMs || clamp(safeNumber(process.env.AI_ANALYSIS_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 5000, 180000)
  return { baseUrl, apiKey, model, timeoutMs, source: stored ? 'app' : 'env' }
}

export const getModelAnalysisStatus = () => {
  const config = getProviderConfig()
  return {
    configured: Boolean(config.baseUrl && config.apiKey && config.model),
    model: config.model,
    baseUrl: config.baseUrl ? config.baseUrl.replace(/\/[^/]*$/, '/...') : '',
    timeoutMs: config.timeoutMs,
    hasApiKey: Boolean(config.apiKey),
    source: config.source,
  }
}

export const saveProviderConfig = ({ baseUrl, apiKey, model, timeoutMs, clearApiKey = false } = {}) => {
  const existing = getStoredProvider()
  const nextBaseUrl = normalizeText(baseUrl).replace(/\/+$/, '') || existing?.baseUrl || ''
  let nextApiKey = existing?.apiKey || ''
  if (clearApiKey) nextApiKey = ''
  else if (apiKey !== undefined && normalizeText(apiKey)) nextApiKey = normalizeText(apiKey)
  const nextModel = normalizeText(model) || existing?.model || resolveModel()
  const nextTimeout = clamp(safeNumber(timeoutMs) || existing?.timeoutMs || DEFAULT_TIMEOUT_MS, 5000, 180000)
  writeSetting(PROVIDER_SETTING_ID, JSON.stringify({
    baseUrl: nextBaseUrl,
    apiKeyEnc: encryptText(nextApiKey),
    model: nextModel,
    timeoutMs: nextTimeout,
    updatedAt: new Date().toISOString(),
  }))
  return getModelAnalysisStatus()
}

const modelProviderEndpoint = (baseUrl) => (/\/chat\/completions$/.test(baseUrl))
  ? baseUrl.replace(/\/chat\/completions$/, '/models')
  : `${baseUrl}/models`

export async function listAvailableModels() {
  const config = getProviderConfig()
  if (!config.baseUrl || !config.apiKey) {
    const error = new Error('模型服务尚未配置，请在“模型分析”页面填写接口地址和 API Key')
    error.status = 503
    error.code = 'MODEL_ANALYSIS_NOT_CONFIGURED'
    throw error
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await fetch(modelProviderEndpoint(config.baseUrl), {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      const error = new Error(payload?.error?.message || payload?.message || `模型列表获取失败（HTTP ${response.status}）`)
      error.status = response.status >= 400 && response.status < 500 ? response.status : 502
      error.code = 'MODEL_LIST_UNAVAILABLE'
      throw error
    }
    const models = (Array.isArray(payload?.data) ? payload.data : [])
      .filter((model) => String(model?.id || '').trim())
      .filter((model) => !model.model_type || model.model_type === 'language')
      .filter((model) => !model.mode || model.mode === 'chat')
      .filter((model) => !['reader', 'apiSearchBrave', 'NanoBanana2', 'glm-asr-2512'].includes(String(model.id)))
      .map((model) => ({
        id: String(model.id),
        provider: normalizeText(model.provider || model.owned_by, '未知'),
        maxContextTokens: safeNumber(model.max_context_tokens || model.max_input_tokens),
        maxOutputTokens: safeNumber(model.max_output_tokens),
        supportsReasoning: Boolean(model.supports_reasoning),
        supportsVision: Boolean(model.supports_vision),
      }))
      .sort((left, right) => {
        const priority = (id) => id === config.model ? 0 : id === DEFAULT_MODEL ? 1 : id.startsWith('deepseek') ? 2 : id.startsWith('qwen') ? 3 : id.startsWith('glm') ? 4 : id.startsWith('kimi') ? 5 : 9
        return priority(left.id) - priority(right.id) || left.id.localeCompare(right.id)
      })
    return { models, currentModel: config.model }
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('获取模型列表超时，请稍后重试')
      timeoutError.status = 504
      timeoutError.code = 'MODEL_LIST_TIMEOUT'
      throw timeoutError
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export async function setModelAnalysisModel(modelId) {
  const model = normalizeText(modelId)
  if (!model) {
    const error = new Error('请选择要使用的模型')
    error.status = 400
    error.code = 'MODEL_REQUIRED'
    throw error
  }
  const available = await listAvailableModels()
  if (!available.models.some((item) => item.id === model)) {
    const error = new Error('所选模型不在当前接口的可用模型列表中')
    error.status = 400
    error.code = 'MODEL_NOT_AVAILABLE'
    throw error
  }
  writeSetting(MODEL_SETTING_ID, model)
  const existing = getStoredProvider()
  if (existing) {
    writeSetting(PROVIDER_SETTING_ID, JSON.stringify({
      baseUrl: existing.baseUrl,
      apiKeyEnc: encryptText(existing.apiKey),
      model,
      timeoutMs: existing.timeoutMs,
      updatedAt: new Date().toISOString(),
    }))
  }
  return getModelAnalysisStatus()
}