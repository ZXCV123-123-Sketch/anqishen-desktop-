import crypto from 'node:crypto'
import { db, getActivityData, getDepartmentById, getDevicePresence } from './database.js'
import { getProviderConfig, resolveModel } from './modelSettings.js'

const MAX_ANALYSIS_DAYS = 31
const DEFAULT_TIMEOUT_MS = 180000

const analysisTypeLabels = {
  daily: '今日概览',
  weekly: '周度总结',
  anomaly: '异常解释',
  custom: '自定义问答',
}

const sourceLabels = {
  portrait: '时间画像',
  apps: '应用使用',
  network: '网站访问',
  files: '文件操作',
  tasks: '审批待办',
  terminal: '终端状态',
}

const normalizeText = (value, fallback = '') => String(value ?? fallback).trim()
const normalizeId = (value) => normalizeText(value, '').slice(0, 120)
const safeNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
const now = () => new Date().toISOString()

const createModelAnalysisTable = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_analysis_records (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'company',
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
      employee_name TEXT,
      analysis_type TEXT NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      data_sources TEXT NOT NULL DEFAULT '[]',
      model TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      summary TEXT,
      result_json TEXT,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_model_analysis_records_time ON model_analysis_records(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_model_analysis_records_device ON model_analysis_records(device_id, created_at DESC);
  `)
}

createModelAnalysisTable()

const ensureConfig = () => {
  const config = getProviderConfig()
  if (!config.baseUrl || !config.apiKey) {
    const error = new Error('模型分析服务尚未配置，请在“模型分析”页面填写接口地址和 API Key')
    error.status = 503
    error.code = 'MODEL_ANALYSIS_NOT_CONFIGURED'
    throw error
  }
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model || resolveModel(),
    timeoutMs: config.timeoutMs || DEFAULT_TIMEOUT_MS,
  }
}

const dateToTimestamp = (dateText) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return null
  const value = new Date(`${dateText}T00:00:00+08:00`)
  return Number.isNaN(value.getTime()) ? null : value.getTime()
}

const dateKeysBetween = (from, to) => {
  const start = dateToTimestamp(from)
  const end = dateToTimestamp(to)
  if (start === null || end === null || start > end) {
    const error = new Error('分析日期范围无效')
    error.status = 400
    error.code = 'INVALID_DATE_RANGE'
    throw error
  }
  const days = Math.floor((end - start) / (24 * 60 * 60 * 1000)) + 1
  if (days > MAX_ANALYSIS_DAYS) {
    const error = new Error(`单次最多分析 ${MAX_ANALYSIS_DAYS} 天`)
    error.status = 400
    error.code = 'DATE_RANGE_TOO_LARGE'
    throw error
  }
  return Array.from({ length: days }, (_, index) => dateKeyFromShanghai(start + index * 24 * 60 * 60 * 1000))
}

const dateKeyFromShanghai = (timestamp) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(timestamp))
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

const dateRangeIso = (from, to) => {
  const start = new Date(`${from}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${to}T00:00:00+08:00`).getTime() + 24 * 60 * 60 * 1000).toISOString()
  return { start, end }
}

const parseList = (value) => {
  if (!Array.isArray(value)) return []
  return value.slice(0, 8).map((item) => {
    if (typeof item === 'string') return { title: '', detail: item, severity: 'info' }
    const source = item && typeof item === 'object' ? item : {}
    return {
      title: normalizeText(source.title || source.name || source.label),
      detail: normalizeText(source.detail || source.description || source.reason || source.summary),
      severity: normalizeText(source.severity || source.level || 'info').toLowerCase(),
    }
  }).filter((item) => item.title || item.detail)
}

const repairTruncatedJson = (value) => {
  const start = value.indexOf("{")
  if (start < 0) return null
  let text = value.slice(start).trim()
  const stack = []
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === String.fromCharCode(34)) inString = false
      continue
    }
    if (char === String.fromCharCode(34)) inString = true
    else if (char === "{" || char === "[") stack.push(char)
    else if (char === "}" && stack.at(-1) === "{") stack.pop()
    else if (char === "]" && stack.at(-1) === "[") stack.pop()
  }
  if (inString) text += String.fromCharCode(34)
  text = text.replace(/[,:]\s*$/, "")
  for (let index = stack.length - 1; index >= 0; index -= 1) text += stack[index] === "{" ? "}" : "]"
  try { return JSON.parse(text) } catch { return null }
}

const tryParseJsonObject = (value) => {
  if (!value) return null
  const cleaned = value.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()
  try { return JSON.parse(cleaned) } catch {}
  const start = cleaned.indexOf("{")
  const end = cleaned.lastIndexOf("}")
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)) } catch {}
  }
  return repairTruncatedJson(cleaned)
}


const formatChineseDate = (dateText) => {
  const match = String(dateText || "").match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? Number(match[1]) + "年" + Number(match[2]) + "月" + Number(match[3]) + "日" : String(dateText || "")
}

const normalizeTimeReferences = (analysis, context) => {
  const from = context?.request?.dateFrom || ""
  const to = context?.request?.dateTo || ""
  if (!from || !to) return analysis
  const singleDay = from === to
  const dateLabel = singleDay ? formatChineseDate(from) : formatChineseDate(from) + "至" + formatChineseDate(to)
  const replaceText = (value) => {
    let text = String(value || "")
    if (singleDay) text = text.replace(/今日|今天|当天|昨日|昨天/g, dateLabel)
    else text = text.replace(/本周|这一周|最近(?:一周|7天)?/g, dateLabel)
    return text
  }
  const replaceItems = (items) => Array.isArray(items) ? items.map((item) => ({ ...item, title: replaceText(item?.title), detail: replaceText(item?.detail) })) : items
  return {
    ...analysis,
    headline: replaceText(analysis.headline),
    summary: replaceText(analysis.summary),
    observations: replaceItems(analysis.observations),
    anomalies: replaceItems(analysis.anomalies),
    recommendations: replaceItems(analysis.recommendations),
    evidence: replaceItems(analysis.evidence),
    limitations: replaceItems(analysis.limitations),
  }
}

const parseModelResult = (content, context) => {
  const raw = normalizeText(content)
  if (!raw) return { headline: "分析未返回内容", summary: "模型没有返回可展示的分析内容。", observations: [], anomalies: [], recommendations: [], evidence: [], limitations: [] }
  const parsed = tryParseJsonObject(raw)
  if (!parsed || typeof parsed !== "object") {
    return {
      headline: "模型分析结果",
      summary: raw.slice(0, 4000),
      observations: [],
      anomalies: [],
      recommendations: [],
      evidence: [],
      limitations: ["模型返回内容未能完整解析，页面仅展示可读取部分，请人工复核。"],
    }
  }
  return {
    headline: normalizeText(parsed.headline || parsed.title, "模型分析结果").slice(0, 120),
    summary: normalizeText(parsed.summary || parsed.overview || parsed.conclusion).slice(0, 5000),
    observations: parseList(parsed.observations || parsed.findings || parsed.keyFindings),
    anomalies: parseList(parsed.anomalies || parsed.risks || parsed.changes),
    recommendations: parseList(parsed.recommendations || parsed.suggestions || parsed.actions),
    evidence: parseList(parsed.evidence || parsed.dataEvidence),
    limitations: parseList(parsed.limitations || parsed.caveats || parsed.notes),
  }
}
const WORK_SCHEDULE_LABEL = '周一至周五 09:00-12:00、14:00-19:00'
const WORK_WEEKDAYS = new Set([1, 2, 3, 4, 5])
const WORK_PERIODS = [{ start: 9 * 60, end: 12 * 60 }, { start: 14 * 60, end: 19 * 60 }]
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const minuteLabel = (minutes) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
const shanghaiTimeParts = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    dateKey: values.year + '-' + values.month + '-' + values.day,
    weekday: WEEKDAY_INDEX[values.weekday],
    minutes: Number(values.hour) * 60 + Number(values.minute),
  }
}
const workPeriodBounds = (dateKey) => WORK_PERIODS.map((period) => ({
  start: new Date(dateKey + 'T' + minuteLabel(period.start) + ':00+08:00').getTime(),
  end: new Date(dateKey + 'T' + minuteLabel(period.end) + ':00+08:00').getTime(),
}))
const overlapWorkSeconds = (startValue, endValue, durationSeconds, dateKeys) => {
  const start = new Date(startValue).getTime()
  if (Number.isNaN(start)) return 0
  const endFromValue = endValue ? new Date(endValue).getTime() : NaN
  const end = Number.isNaN(endFromValue) ? start + Math.max(0, safeNumber(durationSeconds)) * 1000 : endFromValue
  if (Number.isNaN(end) || end <= start) return 0
  let overlapMs = 0
  for (const dateKey of dateKeys) {
    for (const period of workPeriodBounds(dateKey)) {
      overlapMs += Math.max(0, Math.min(end, period.end) - Math.max(start, period.start))
    }
  }
  return Math.round(overlapMs / 1000)
}
const isWithinWorkSchedule = (value) => {
  const parts = shanghaiTimeParts(value)
  if (!parts || !WORK_WEEKDAYS.has(parts.weekday)) return false
  return WORK_PERIODS.some((period) => parts.minutes >= period.start && parts.minutes < period.end)
}

const collectActivitySummary = (deviceId, dateKeys) => {
  const apps = new Map()
  const categories = new Map()
  const daily = []
  let totalDurationSeconds = 0
  let activeDurationSeconds = 0
  let idleDurationSeconds = 0
  let eventCount = 0
  let firstActivityAt = null
  let lastActivityAt = null

  for (const date of dateKeys) {
    const data = getActivityData(deviceId, date)
    const activities = Array.isArray(data.activities) ? data.activities : []
    const heartbeats = Array.isArray(data.heartbeats) ? data.heartbeats : []
    let dayDuration = 0
    let dayActiveDuration = 0
    let dayIdleDuration = 0
    let dayHeartbeats = 0
    let dayIdleHeartbeats = 0
    for (const item of heartbeats) {
      if (!isWithinWorkSchedule(item.receivedAt)) continue
      dayHeartbeats += 1
      if (safeNumber(item.idleSeconds) > 0) dayIdleHeartbeats += 1
    }
    for (const item of activities) {
      const duration = overlapWorkSeconds(item.startedAt, item.endedAt, item.durationSeconds, dateKeys)
      if (duration <= 0) continue
      const idle = Math.min(duration, Math.max(0, safeNumber(item.idleSeconds)))
      const active = item.active ? duration : Math.max(0, duration - idle)
      const appName = normalizeText(item.appName || item.processName, '未知应用')
      const category = normalizeText(item.category, 'other')
      const app = apps.get(appName) || { appName, category, events: 0, durationSeconds: 0, activeSeconds: 0 }
      app.events += 1
      app.durationSeconds += duration
      app.activeSeconds += active
      apps.set(appName, app)
      categories.set(category, (categories.get(category) || 0) + duration)
      totalDurationSeconds += duration
      activeDurationSeconds += active
      idleDurationSeconds += idle
      dayDuration += duration
      dayActiveDuration += active
      dayIdleDuration += idle
      eventCount += 1
      if (item.startedAt && (!firstActivityAt || item.startedAt < firstActivityAt)) firstActivityAt = item.startedAt
      const endedAt = item.endedAt || item.startedAt
      if (endedAt && (!lastActivityAt || endedAt > lastActivityAt)) lastActivityAt = endedAt
    }
    daily.push({
      date,
      events: activities.length,
      durationSeconds: dayDuration,
      activeSeconds: dayActiveDuration,
      idleSeconds: dayIdleDuration,
      heartbeats: dayHeartbeats,
      idleHeartbeats: dayIdleHeartbeats,
    })
  }

  return {
    daily,
    eventCount,
    totalDurationSeconds,
    activeDurationSeconds,
    idleDurationSeconds,
    firstActivityAt,
    lastActivityAt,
    topApplications: [...apps.values()].sort((left, right) => right.durationSeconds - left.durationSeconds).slice(0, 12),
    categorySummary: [...categories.entries()].map(([category, durationSeconds]) => ({ category, durationSeconds })).sort((left, right) => right.durationSeconds - left.durationSeconds).slice(0, 8),
  }
}

const collectNetworkSummary = (deviceId, start, end, dateKeys) => {
  const rows = db.prepare("SELECT category, app_name AS appName, started_at AS startedAt, ended_at AS endedAt, duration_seconds AS durationSeconds FROM activity_events WHERE device_id = ? AND started_at >= ? AND started_at < ? AND category IN ('browser', 'communication', 'network') LIMIT 5000").all(deviceId, start, end)
  const summary = new Map()
  for (const row of rows) {
    const durationSeconds = overlapWorkSeconds(row.startedAt, row.endedAt, row.durationSeconds, dateKeys)
    if (durationSeconds <= 0) continue
    const key = row.category + '|' + (row.appName || '未知应用')
    const item = summary.get(key) || { category: normalizeText(row.category, 'other'), appName: normalizeText(row.appName, '未知应用'), events: 0, durationSeconds: 0 }
    item.events += 1
    item.durationSeconds += durationSeconds
    summary.set(key, item)
  }
  return [...summary.values()].sort((left, right) => right.durationSeconds - left.durationSeconds).slice(0, 15)
}

const collectFileSummary = (deviceId, start, end, dateKeys) => {
  const rows = db.prepare("SELECT rule_type AS ruleType, event_type AS eventType, COALESCE(action, '') AS action, created_at AS createdAt FROM policy_events WHERE device_id = ? AND created_at >= ? AND created_at < ? AND rule_type IN ('file', 'file-transfer', 'print', 'usb', 'device') LIMIT 5000").all(deviceId, start, end)
  const summary = new Map()
  for (const row of rows) {
    if (!isWithinWorkSchedule(row.createdAt)) continue
    const key = row.ruleType + '|' + row.eventType + '|' + (row.action || '')
    const item = summary.get(key) || { ruleType: normalizeText(row.ruleType, 'unknown'), eventType: normalizeText(row.eventType, 'unknown'), action: normalizeText(row.action), events: 0 }
    item.events += 1
    summary.set(key, item)
  }
  return [...summary.values()].sort((left, right) => right.events - left.events).slice(0, 15)
}

const collectTaskSummary = (employeeUserId, start, end, dateKeys) => {
  if (!employeeUserId) return { available: false, note: '当前设备未绑定登录员工，无法关联审批待办摘要。', items: [] }
  const queries = [
    ['审批申请', 'approval_requests', 'requester_user_id'],
    ['待办任务', 'todo_task_recipients', 'employee_user_id'],
    ['信息收集', 'information_collection_recipients', 'employee_user_id'],
    ['问卷调查', 'questionnaire_recipients', 'employee_user_id'],
  ]
  const items = []
  for (const [label, table, userColumn] of queries) {
    try {
      const rows = db.prepare('SELECT status, created_at AS createdAt FROM ' + table + ' WHERE ' + userColumn + ' = ? AND created_at >= ? AND created_at < ? LIMIT 5000').all(employeeUserId, start, end)
      const counts = new Map()
      for (const row of rows) {
        if (!isWithinWorkSchedule(row.createdAt)) continue
        const status = normalizeText(row.status, 'unknown')
        counts.set(status, (counts.get(status) || 0) + 1)
      }
      for (const [status, events] of counts) items.push({ label, status, events })
    } catch {}
  }
  return { available: items.length > 0, items }
}

const buildAnalysisContext = ({ device, employee, dateKeys, analysisType, question, sources }) => {
  const department = device.departmentId ? getDepartmentById(device.departmentId) : null
  const from = dateKeys[0]
  const to = dateKeys.at(-1)
  const { start, end } = dateRangeIso(from, to)
  const selected = new Set(sources)
  const activity = selected.has('portrait') || selected.has('apps') || selected.has('network') ? collectActivitySummary(device.id, dateKeys) : null
  return {
    request: {
      analysisType,
      analysisTypeLabel: analysisTypeLabels[analysisType] || analysisType,
      dateFrom: from,
      dateTo: to,
      question: analysisType === 'custom' ? question.slice(0, 1200) : '',
      dataSources: [...selected].map((id) => sourceLabels[id] || id),
      workSchedule: WORK_SCHEDULE_LABEL,
    },
    employee: {
      displayName: normalizeText(employee?.displayName || device.employeeName, '未绑定员工'),
      department: normalizeText(device.department, '未分组'),
      departmentDescription: normalizeText(department?.description, '未填写部门介绍'),
      computerName: normalizeText(device.computerName || device.name, device.name),
      operatingSystem: normalizeText(device.os, '未知'),
      online: Boolean(device.online),
    },
    portrait: activity ? {
      daily: activity.daily,
      firstActivityAt: activity.firstActivityAt,
      lastActivityAt: activity.lastActivityAt,
      totalDurationSeconds: activity.totalDurationSeconds,
      activeDurationSeconds: activity.activeDurationSeconds,
      idleDurationSeconds: activity.idleDurationSeconds,
    } : null,
    applications: activity ? activity.topApplications.map((item) => ({
      appName: item.appName,
      category: item.category,
      events: item.events,
      durationSeconds: item.durationSeconds,
      activeSeconds: item.activeSeconds,
    })) : null,
    categories: activity ? activity.categorySummary : null,
    network: selected.has('network') ? collectNetworkSummary(device.id, start, end, dateKeys) : null,
    files: selected.has('files') ? collectFileSummary(device.id, start, end, dateKeys) : null,
    tasks: selected.has('tasks') ? collectTaskSummary(employee?.id, start, end, dateKeys) : null,
    terminal: selected.has('terminal') ? {
      deviceName: device.name,
      computerName: device.computerName,
      operatingSystem: device.os,
      clientVersion: device.clientVersion,
      online: Boolean(device.online),
      lastSeenAt: device.lastSeenAt,
      presenceActive: employee?.active ?? null,
      presenceLastSeenAt: employee?.lastSeenAt || null,
    } : null,
    privacy: '仅使用聚合统计和必要设备元数据；不包含窗口标题、文件路径、聊天内容、截图或原始记录。',
    dataCoverage: {
      requestedDays: dateKeys.length,
      activityEvents: activity?.eventCount || 0,
    },
  }
}

const buildMessages = (context) => [
  {
    role: 'system',
    content: [
      '你是企业终端行为分析助手。',
      '只能依据输入 JSON 中的统计摘要进行分析，不得推断输入中没有的事实。',
      '不得把应用名称直接等同于工作内容，不得把空闲时间直接判定为未工作。',
      '只分析工作日09:00-12:00、14:00-19:00的数据；非工作时间、午休和周末的数据不参与判断。',
      '必须严格按请求中的 dateFrom 和 dateTo 覆盖 dataCoverage.requestedDays 天，不要只分析最后一天。',
      '如果范围内某一天没有数据，要明确写出该日期无数据；不要跳过或把多天结论只写成某一天。',
      '如果提供了 departmentDescription，要把它作为该部门或岗位职责背景，不同部门不要套用同一判断标准；部门介绍缺失时要明确说明。',
      '如果数据不足，必须明确说明“数据不足”，不要编造结论。',
      '输出面向管理员，使用自然中文；不要把输入中的英文字段名逐字写进结论。',
      '摘要要像给领导口头汇报：先用一句话说结论，再用2到3句话说明依据和不确定性；不要堆砌大量秒数、编号和英文缩写。',
      '时间统一换算成分钟或小时，例如 127125 秒写成约35.3小时；不要写 events、durationSeconds、activeSeconds、heartbeat 等字段名。',
      '禁止使用“今日”“今天”“当天”“昨天”“本周”等相对时间词，必须写具体日期，格式如2026年12月6日。',
      '关键发现、异常变化和管理建议也使用大白话，先讲发生了什么，再讲为什么和需要怎么核实。',
      'summary 最多350个中文字符；不要为了覆盖所有明细而把摘要写成长报告。',
      '分析结果仅供管理员参考，不直接作为绩效、处罚或人事决定依据。',
      '请只返回一个合法 JSON 对象，不要输出 Markdown。',
      'JSON 字段固定为：headline(string)、summary(string)、observations(array)、anomalies(array)、recommendations(array)、evidence(array)、limitations(array)。',
      '数组项使用 {title, detail, severity}，severity 只能用 info、low、medium、high。',
    ].join('\n'),
  },
  { role: 'user', content: JSON.stringify(context) },
]

const callModel = async (context, config) => {
  const endpoint = /\/chat\/completions$/.test(config.baseUrl)
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: buildMessages(context),
        temperature: 0.15,
        max_tokens: 3000,
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      const detail = payload?.error?.message || payload?.message || `HTTP ${response.status}`
      const error = new Error(`模型服务调用失败：${detail}`)
      error.status = response.status >= 400 && response.status < 500 ? response.status : 502
      error.code = 'MODEL_PROVIDER_ERROR'
      throw error
    }
    const content = payload?.choices?.[0]?.message?.content
    return {
      analysis: normalizeTimeReferences(parseModelResult(content, context), context),
      usage: payload?.usage || {},
      finishReason: payload?.choices?.[0]?.finish_reason || null,
    }
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('模型分析超时，请稍后重试或缩小时间范围')
      timeoutError.status = 504
      timeoutError.code = 'MODEL_ANALYSIS_TIMEOUT'
      throw timeoutError
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

const createRecord = ({ userId, tenantId, device, employeeName, analysisType, dateFrom, dateTo, sources, model }) => {
  const id = crypto.randomUUID()
  const createdAt = now()
  db.prepare(`INSERT INTO model_analysis_records (
    id, tenant_id, user_id, device_id, employee_name, analysis_type, date_from, date_to,
    data_sources, model, status, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?)`).run(
    id, tenantId || 'company', userId || null, device.id, employeeName || null, analysisType,
    dateFrom, dateTo, JSON.stringify(sources), model, createdAt,
  )
  return id
}

const updateRecordSuccess = (id, analysis, usage) => {
  db.prepare(`UPDATE model_analysis_records SET status = 'completed', summary = ?, result_json = ?,
    prompt_tokens = ?, completion_tokens = ?, total_tokens = ?, completed_at = ? WHERE id = ?`).run(
    analysis.summary || '', JSON.stringify(analysis), safeNumber(usage.prompt_tokens), safeNumber(usage.completion_tokens),
    safeNumber(usage.total_tokens), now(), id,
  )
}

const updateRecordFailure = (id, error) => {
  db.prepare(`UPDATE model_analysis_records SET status = 'failed', error_message = ?, completed_at = ? WHERE id = ?`).run(
    normalizeText(error?.message, '模型分析失败').slice(0, 2000), now(), id,
  )
}

export function listModelAnalysisHistory({ limit = 100 } = {}) {
  const safeLimit = clamp(safeNumber(limit) || 100, 1, 300)
  return db.prepare(`SELECT id, device_id AS deviceId, employee_name AS employeeName, analysis_type AS analysisType,
      date_from AS dateFrom, date_to AS dateTo, data_sources AS dataSources, model, status, summary, result_json AS resultJson,
      prompt_tokens AS promptTokens, completion_tokens AS completionTokens, total_tokens AS totalTokens,
      error_message AS errorMessage, created_at AS createdAt, completed_at AS completedAt
    FROM model_analysis_records ORDER BY created_at DESC LIMIT ?`).all(safeLimit).map((row) => {
    let result = null
    try { result = row.resultJson ? JSON.parse(row.resultJson) : null } catch {}
    return {
      id: row.id,
      deviceId: row.deviceId,
      employeeName: row.employeeName,
      analysisType: row.analysisType,
      analysisTypeLabel: analysisTypeLabels[row.analysisType] || row.analysisType,
      dateFrom: row.dateFrom,
      dateTo: row.dateTo,
      model: row.model,
      status: row.status,
      summary: row.summary || '',
      errorMessage: row.errorMessage || '',
      promptTokens: safeNumber(row.promptTokens),
      completionTokens: safeNumber(row.completionTokens),
      totalTokens: safeNumber(row.totalTokens),
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      result,
    }
  })
}

export async function runModelAnalysis({ user, device, analysisType, dateFrom, dateTo, sources = [], question = '' }) {
  const config = ensureConfig()
  let normalizedType = Object.hasOwn(analysisTypeLabels, analysisType) ? analysisType : 'daily'
  const normalizedSources = Array.isArray(sources)
    ? [...new Set(sources.map(String).filter((id) => Object.hasOwn(sourceLabels, id)))]
    : []
  if (!normalizedSources.length) {
    const error = new Error('请至少选择一个分析数据源')
    error.status = 400
    error.code = 'NO_DATA_SOURCE'
    throw error
  }
  let dateKeys = dateKeysBetween(dateFrom, dateTo)
  if (normalizedType === 'daily') dateKeys = dateKeys.slice(-1)
  if (normalizedType === 'weekly') dateKeys = dateKeys.slice(-7)
  const presence = getDevicePresence(device.id)
  const employee = presence ? { id: presence.userId, displayName: presence.displayName, active: presence.active, lastSeenAt: presence.lastSeenAt } : null
  const employeeName = employee?.displayName || device.employeeName || null
  const recordId = createRecord({
    userId: user?.id,
    tenantId: user?.tenantId || device.tenantId,
    device,
    employeeName,
    analysisType: normalizedType,
    dateFrom: dateKeys[0],
    dateTo: dateKeys.at(-1),
    sources: normalizedSources,
    model: config.model,
  })

  try {
    const context = buildAnalysisContext({ device, employee, dateKeys, analysisType: normalizedType, question, sources: normalizedSources })
    const modelResult = await callModel(context, config)
    updateRecordSuccess(recordId, modelResult.analysis, modelResult.usage)
    return {
      id: recordId,
      model: config.model,
      generatedAt: now(),
      headline: modelResult.analysis.headline,
      summary: modelResult.analysis.summary,
      observations: modelResult.analysis.observations,
      anomalies: modelResult.analysis.anomalies,
      recommendations: modelResult.analysis.recommendations,
      evidence: modelResult.analysis.evidence,
      limitations: modelResult.analysis.limitations,
      usage: {
        promptTokens: safeNumber(modelResult.usage.prompt_tokens),
        completionTokens: safeNumber(modelResult.usage.completion_tokens),
        totalTokens: safeNumber(modelResult.usage.total_tokens),
      },
      context: {
        analysisType: normalizedType,
        dateFrom: dateKeys[0],
        dateTo: dateKeys.at(-1),
        sources: normalizedSources,
        activityEvents: context.dataCoverage.activityEvents,
      },
    }
  } catch (error) {
    updateRecordFailure(recordId, error)
    throw error
  }
}

export function deleteModelAnalysisRecord(id) {
  const result = db.prepare('DELETE FROM model_analysis_records WHERE id = ?').run(String(id || ''))
  return result.changes
}
