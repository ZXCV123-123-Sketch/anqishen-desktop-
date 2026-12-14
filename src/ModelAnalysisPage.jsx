import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Bot,
  ChevronDown,
  CheckCircle2,
  Clock3,
  Cpu,
  Database,
  FileText,
  Globe,
  History,
  Layers,
  Monitor,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { analyzeWithModel, fetchModelAnalysisConfig, fetchModelAnalysisHistory, fetchModelAnalysisModels, fetchModelAnalysisStatus, updateModelAnalysisModel, updateModelAnalysisProvider } from './api'
import './application-control.css'
import './model-analysis.css'

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const dateKeyOffset = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return localDateKey(date) }
const dateKeyAdd = (dateKey, days) => { const date = new Date(dateKey + 'T12:00:00'); date.setDate(date.getDate() + days); return localDateKey(date) }
const dateKeySpanDays = (from, to) => { if (!from || !to) return 0; return Math.max(1, Math.round((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / (24 * 60 * 60 * 1000)) + 1) }

const ANALYSIS_TYPES = [
  { id: 'daily', title: '单日概览', description: '总结指定一天的主要工作、活跃时段和异常变化', icon: Activity },
  { id: 'weekly', title: '周度总结', description: '对比一周工作节奏、应用分布和加班情况', icon: Layers },
  { id: 'anomaly', title: '异常解释', description: '解释长时间空闲、频繁切换或风险事件', icon: AlertTriangle },
  { id: 'custom', title: '自定义问答', description: '用自然语言询问指定员工和时间范围', icon: Search },
]

const DATA_SOURCES = [
  { id: 'portrait', label: '时间画像', description: '活跃、空闲、专注时段', icon: Clock3 },
  { id: 'apps', label: '应用使用', description: '前台应用与窗口变化', icon: Monitor },
  { id: 'network', label: '网站访问', description: '域名、搜索与网络事件', icon: Globe },
  { id: 'files', label: '文件操作', description: '文件、U 盘与打印记录', icon: FileText },
  { id: 'tasks', label: '审批待办', description: '审批、待办与信息收集', icon: CheckCircle2 },
  { id: 'terminal', label: '终端状态', description: '在线、离线与心跳信息', icon: Database },
]

const severityLabels = { info: '信息', low: '低', medium: '中', high: '高' }
const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatTokenCount = (value) => {
  const number = Number(value || 0)
  if (!number) return '未知'
  if (number >= 1000000) return `${(number / 1000000).toFixed(1)}M`
  if (number >= 1000) return `${(number / 1000).toFixed(0)}K`
  return String(number)
}
const itemText = (item, field, fallback = '') => !item || typeof item !== 'object' ? fallback : String(item[field] || fallback)

const repairTruncatedJson = (value) => {
  const start = value.indexOf('{')
  if (start < 0) return null
  let text = value.slice(start).trim()
  const stack = []
  let inString = false
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{' || char === '[') stack.push(char)
    else if (char === '}' && stack.at(-1) === '{') stack.pop()
    else if (char === ']' && stack.at(-1) === '[') stack.pop()
  }
  if (inString) text += '"'
  text = text.replace(/[,:]\s*$/, '')
  for (let index = stack.length - 1; index >= 0; index -= 1) text += stack[index] === '{' ? '}' : ']'
  try { return JSON.parse(text) } catch { return null }
}

const normalizeResultPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return payload
  const summary = typeof payload.summary === 'string' ? payload.summary.trim() : ''
  if (!summary.startsWith('{')) return payload
  let parsed = null
  try { parsed = JSON.parse(summary) } catch { parsed = repairTruncatedJson(summary) }
  return parsed && typeof parsed === 'object' ? { ...payload, ...parsed } : payload
}

function ResultList({ items, emptyText }) {
  if (!Array.isArray(items) || !items.length) return <span className="model-analysis-result-none">{emptyText}</span>
  return (
    <div className="model-analysis-result-list">
      {items.map((item, index) => {
        const title = itemText(item, 'title', itemText(item, 'detail', '分析项'))
        const detail = itemText(item, 'detail')
        const severity = itemText(item, 'severity', 'info').toLowerCase()
        return (
          <div className="model-analysis-result-item" key={`${index}-${title}`}>
            <div>
              <strong>{title}</strong>
              {detail && <small>{detail}</small>}
            </div>
            <em className={`is-${severity}`}>{severityLabels[severity] || '信息'}</em>
          </div>
        )
      })}
    </div>
  )
}

export default function ModelAnalysisPage({ devices = [], scopeName = '' }) {
  const [tab, setTab] = useState('workspace')
  const [targetId, setTargetId] = useState('')
  const [from, setFrom] = useState(dateKeyOffset(-7))
  const [to, setTo] = useState(dateKeyOffset(-1))
  const [analysisType, setAnalysisType] = useState('daily')
  const [question, setQuestion] = useState('')
  const [sources, setSources] = useState(DATA_SOURCES.map((source) => source.id))
  const [notice, setNotice] = useState('')
  const [modelStatus, setModelStatus] = useState({ checking: true, configured: false, model: '' })
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [result, setResult] = useState(null)
  const [history, setHistory] = useState([])
  const [historyStatus, setHistoryStatus] = useState('idle')
  const [isModelDialogOpen, setIsModelDialogOpen] = useState(false)
  const [models, setModels] = useState([])
  const [modelsStatus, setModelsStatus] = useState('idle')
  const [modelSearch, setModelSearch] = useState('')
  const [configuringModel, setConfiguringModel] = useState('')
  const [modelDialogNotice, setModelDialogNotice] = useState('')
  const [providerForm, setProviderForm] = useState({ baseUrl: '', apiKey: '', timeoutMs: '180000' })
  const [providerSaving, setProviderSaving] = useState(false)
  const [providerNotice, setProviderNotice] = useState('')

  const targets = useMemo(() => devices.map((device) => ({ ...device, displayName: device.employeeName || device.name || '未命名终端', department: device.departmentName || scopeName || '未分组' })), [devices, scopeName])
  const filteredModels = useMemo(() => {
    const keyword = modelSearch.trim().toLowerCase()
    return keyword ? models.filter((model) => `${model.id} ${model.provider}`.toLowerCase().includes(keyword)) : models
  }, [models, modelSearch])

  useEffect(() => { setTargetId((current) => targets.some((target) => target.id === current) ? current : targets[0]?.id || '') }, [targets])
  useEffect(() => {
    let active = true
    fetchModelAnalysisStatus().then((status) => { if (active) setModelStatus({ ...status, checking: false }) }).catch((error) => { if (active) setModelStatus({ checking: false, configured: false, model: '', error: error.message }) })
    fetchModelAnalysisConfig().then((config) => { if (active) setProviderForm({ baseUrl: config.baseUrl || '', apiKey: '', timeoutMs: String(config.timeoutMs || 180000) }) }).catch(() => {})
    return () => { active = false }
  }, [])
  useEffect(() => { if (!notice) return undefined; const timer = window.setTimeout(() => setNotice(''), 5000); return () => window.clearTimeout(timer) }, [notice])
  useEffect(() => { if (tab === 'history') loadHistory() }, [tab])

  const loadHistory = async () => {
    setHistoryStatus('loading')
    try { const data = await fetchModelAnalysisHistory(); setHistory(Array.isArray(data.items) ? data.items : []); setHistoryStatus('success') }
    catch (error) { setHistory([]); setHistoryStatus('error'); setNotice(error.message || '分析记录加载失败') }
  }

  const openModelDialog = async () => {
    setIsModelDialogOpen(true)
    setModelDialogNotice('')
    setModelsStatus('loading')
    try {
      const data = await fetchModelAnalysisModels()
      setModels(Array.isArray(data.models) ? data.models : [])
      setModelsStatus('success')
    } catch (error) {
      setModelsStatus('error')
      setModelDialogNotice(error.message || '模型列表获取失败')
    }
  }

  const chooseModel = async (modelId) => {
    if (modelId === modelStatus.model) { setIsModelDialogOpen(false); return }
    setConfiguringModel(modelId)
    setModelDialogNotice('')
    try {
      const status = await updateModelAnalysisModel(modelId)
      setModelStatus({ ...status, checking: false })
      setIsModelDialogOpen(false)
      setNotice(`模型已切换为 ${status.model}`)
    } catch (error) {
      setModelDialogNotice(error.message || '模型切换失败')
    } finally { setConfiguringModel('') }
  }

  const saveProvider = async (clearApiKey = false) => {
    setProviderSaving(true)
    setProviderNotice('')
    try {
      const status = await updateModelAnalysisProvider({ baseUrl: providerForm.baseUrl, apiKey: providerForm.apiKey, timeoutMs: Number(providerForm.timeoutMs) || undefined, clearApiKey })
      setModelStatus({ ...status, checking: false })
      setProviderNotice(clearApiKey ? '已清除 API Key' : '模型服务配置已保存')
      setProviderForm((current) => ({ ...current, apiKey: '' }))
    } catch (error) {
      setProviderNotice(error.message || '模型服务配置保存失败')
    } finally {
      setProviderSaving(false)
    }
  }

  const selectedTarget = targets.find((target) => target.id === targetId) || null
  const selectedType = ANALYSIS_TYPES.find((type) => type.id === analysisType) || ANALYSIS_TYPES[0]
  const onlineCount = targets.filter((target) => target.online).length
  const serviceState = modelStatus.checking ? '检测中' : modelStatus.configured ? '模型已配置' : '模型未配置'
  const effectiveFrom = analysisType === 'daily' ? to : analysisType === 'weekly' ? (from > dateKeyAdd(to, -6) ? from : dateKeyAdd(to, -6)) : from
  const setQuickDateRange = (preset) => {
    if (preset === 'yesterday') { setFrom(dateKeyOffset(-1)); setTo(dateKeyOffset(-1)); setAnalysisType('daily'); return }
    if (preset === 'today') { setFrom(dateKeyOffset(0)); setTo(dateKeyOffset(0)); setAnalysisType('daily'); return }
    setFrom(dateKeyOffset(-7)); setTo(dateKeyOffset(-1)); setAnalysisType('weekly')
  }
  const handleFromChange = (value) => { setFrom(value); if (analysisType === 'daily') setAnalysisType(value === to ? 'daily' : 'weekly') }
  const handleToChange = (value) => { setTo(value); if (analysisType === 'daily') setAnalysisType(from === value ? 'daily' : 'weekly') }
  const toggleSource = (sourceId) => setSources((current) => current.includes(sourceId) ? current.filter((id) => id !== sourceId) : [...current, sourceId])

  const startAnalysis = async () => {
    if (!selectedTarget) return setNotice('请选择一个可分析的员工或终端')
    if (!sources.length) return setNotice('请至少选择一个分析数据源')
    if (analysisType === 'custom' && !question.trim()) return setNotice('请输入要分析的问题')
    setIsAnalyzing(true)
    setNotice('')
    try {
      const data = await analyzeWithModel({ deviceId: selectedTarget.id, analysisType, dateFrom: effectiveFrom, dateTo: to, sources, question })
      setResult(normalizeResultPayload(data))
      setNotice('分析完成，结果已保存到分析记录')
      setHistoryStatus('idle')
    } catch (error) {
      setResult(null)
      setNotice(error.message || '模型分析失败，请稍后重试')
    } finally { setIsAnalyzing(false) }
  }

  const selectHistoryResult = (record) => {
    if (!record.result) return
    setResult(normalizeResultPayload(record.result))
    setTab('workspace')
  }

  return (
    <>
      <section className="application-control-page model-analysis-page">
        <header className="app-control-head model-analysis-head">
          <div><span><Bot size={19} /></span><div><h2>模型分析</h2><p>{scopeName || '当前范围'} · 结合时间画像、应用、网络和文件行为生成可解释分析</p></div></div>
          <div className="model-analysis-head-actions">
            <span className={`model-analysis-service-state ${modelStatus.configured ? 'is-ready' : modelStatus.checking ? 'is-checking' : 'is-offline'}`}><i />{serviceState}</span>
            <button type="button" className="secondary" onClick={openModelDialog}><Settings2 size={14} />模型配置</button>
          </div>
        </header>

        {notice && <div className={`model-analysis-notice ${(notice.includes('失败') || notice.includes('超时')) ? 'is-error' : ''}`}><AlertTriangle size={14} />{notice}</div>}

        <div className="model-analysis-stats">
          <article><span className="is-blue"><Monitor size={17} /></span><div><small>可分析终端</small><b>{targets.length}</b></div></article>
          <article><span className="is-green"><Activity size={17} /></span><div><small>在线终端</small><b>{onlineCount}</b></div></article>
          <article><span className="is-purple"><Database size={17} /></span><div><small>已选数据源</small><b>{sources.length}</b></div></article>
          <article><span className="is-orange"><Sparkles size={17} /></span><div><small>模型状态</small><b className="is-text">{modelStatus.configured ? modelStatus.model : '待配置'}</b></div></article>
        </div>

        <div className="model-analysis-tabs">
          <button type="button" className={tab === 'workspace' ? 'is-active' : ''} onClick={() => setTab('workspace')}><Sparkles size={13} />分析工作台</button>
          <button type="button" className={tab === 'history' ? 'is-active' : ''} onClick={() => setTab('history')}><History size={13} />分析记录</button>
        </div>

        {tab === 'workspace' ? (
          <div className="model-analysis-layout">
            <div className="model-analysis-main">
              <section className="model-analysis-card model-analysis-composer">
                <header><span><Sparkles size={16} /></span><div><strong>创建分析任务</strong><small>先选择员工、时间范围和需要参考的数据模块</small></div></header>
                <div className="model-analysis-form">
                  <label><span>分析对象</span><select value={targetId} onChange={(event) => setTargetId(event.target.value)} disabled={!targets.length}><option value="">{targets.length ? '请选择员工或终端' : '当前范围暂无终端'}</option>{targets.map((target) => <option value={target.id} key={target.id}>{target.displayName} · {target.department}{target.online ? ' · 在线' : ''}</option>)}</select></label>
                  <label><span>开始日期</span><input type="date" value={from} max={to} onChange={(event) => handleFromChange(event.target.value)} /></label>
                  <label><span>结束日期</span><input type="date" value={to} min={from} max={localDateKey()} onChange={(event) => handleToChange(event.target.value)} /></label>
                </div>
                <div className="model-analysis-date-presets"><span>快捷范围</span><button type="button" className={from === dateKeyOffset(-1) && to === dateKeyOffset(-1) ? 'is-active' : ''} onClick={() => setQuickDateRange('yesterday')}>昨天</button><button type="button" className={from === dateKeyOffset(0) && to === dateKeyOffset(0) ? 'is-active' : ''} onClick={() => setQuickDateRange('today')}>今天</button><button type="button" className={from === dateKeyOffset(-7) && to === dateKeyOffset(-1) ? 'is-active' : ''} onClick={() => setQuickDateRange('last7')}>近7天</button><small>实际分析：{effectiveFrom} 至 {to}{effectiveFrom === to ? '（单日）' : ''}；仅统计工作日 09:00-12:00、14:00-19:00</small></div>
                <div className="model-analysis-compact-options">
                  <label className="model-analysis-compact-field">
                    <span>分析类型</span>
                    <select value={analysisType} onChange={(event) => setAnalysisType(event.target.value)}>{ANALYSIS_TYPES.map((type) => <option key={type.id} value={type.id}>{type.title}</option>)}</select>
                  </label>
                  <div className="model-analysis-compact-field">
                    <span>参考数据源</span>
                    <details className="model-analysis-source-dropdown">
                    <summary><div><strong>{sources.length} 个已选</strong><small>{sources.map((id) => DATA_SOURCES.find((source) => source.id === id)?.label).filter(Boolean).join("、")}</small></div><ChevronDown size={15} /></summary>
                    <div className="model-analysis-source-menu">
                      {DATA_SOURCES.map((source) => { const Icon = source.icon; const active = sources.includes(source.id); return <button type="button" key={source.id} className={active ? "is-active" : ""} onClick={() => toggleSource(source.id)}><span><Icon size={15} /></span><div><strong>{source.label}</strong><small>{source.description}</small></div>{active ? <CheckCircle2 size={15} /> : <span className="model-analysis-source-empty" />}</button> })}
                      <div className="model-analysis-source-actions"><button type="button" onClick={() => setSources(DATA_SOURCES.map((source) => source.id))}>全选</button><button type="button" onClick={() => setSources([])}>清空</button></div>
                    </div>
                    </details>
                  </div>
                </div>
                {analysisType === 'custom' && <label className="model-analysis-question"><span>分析问题</span><textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="例如：请分析这名员工本周的主要工作内容、加班原因和异常时间。" maxLength={1000} /></label>}
                <footer className="model-analysis-composer-footer"><span><ShieldCheck size={13} />分析结果仅供管理参考，不直接生成绩效或处罚结论</span><button type="button" onClick={startAnalysis} disabled={isAnalyzing || !modelStatus.configured}><RefreshCw size={14} className={isAnalyzing ? 'is-spinning' : ''} />{isAnalyzing ? '分析中...' : '开始分析'}</button></footer>
              </section>

              <section className="model-analysis-card model-analysis-result">
                <header><span><Bot size={16} /></span><div><strong>分析结果</strong><small>模型输出将附带数据依据和时间范围</small></div><em>{isAnalyzing ? '分析中' : result ? '已完成' : '暂无结果'}</em></header>
                {isAnalyzing ? <div className="model-analysis-result-empty"><RefreshCw size={28} className="is-spinning" /><strong>正在读取行为摘要并调用模型</strong><p>分析通常需要几秒钟，请不要重复点击。</p></div> : result ? (
                  <div className="model-analysis-result-content">
                    <div className="model-analysis-result-summary"><strong>{result.headline || '模型分析结果'}</strong><p>{result.summary || '模型没有返回摘要。'}</p><small>{result.model} · {result.context?.dateFrom ? (result.context.dateFrom === result.context.dateTo ? `实际分析 ${result.context.dateFrom}（1天）` : `实际分析 ${result.context.dateFrom} 至 ${result.context.dateTo}（${dateKeySpanDays(result.context.dateFrom, result.context.dateTo)}天）`) : ''} · {result.generatedAt ? formatDateTime(result.generatedAt) : ''} · {result.usage?.totalTokens || 0} Tokens</small></div>
                    <div className="model-analysis-result-columns">
                      <article><h4><Activity size={13} />关键发现</h4><ResultList items={result.observations} emptyText="本次没有返回关键发现。" /></article>
                      <article><h4><AlertTriangle size={13} />异常与变化</h4><ResultList items={result.anomalies} emptyText="未发现明确异常，或数据不足。" /></article>
                      <article><h4><Sparkles size={13} />管理建议</h4><ResultList items={result.recommendations} emptyText="本次没有返回管理建议。" /></article>
                    </div>
                    {(result.evidence?.length > 0 || result.limitations?.length > 0) && <details className="model-analysis-result-details"><summary>查看数据依据与限制</summary>{result.evidence?.length > 0 && <ResultList items={result.evidence} emptyText="暂无数据依据" />}{result.limitations?.length > 0 && <div className="model-analysis-result-note"><ShieldCheck size={13} />{result.limitations.map((item) => item.detail || item.title).filter(Boolean).join('；')}</div>}</details>}
                  </div>
                ) : <div className="model-analysis-result-empty"><span><Bot size={30} /></span><strong>还没有生成模型分析</strong><p>选择分析对象、时间范围和数据源后，点击“开始分析”。</p></div>}
              </section>
            </div>

            <aside className="model-analysis-sidebar">
              <section className="model-analysis-card model-analysis-scope">
                <header><span><Monitor size={16} /></span><div><strong>当前分析范围</strong><small>模型上下文范围预览</small></div></header>
                <div className="model-analysis-scope-profile"><span>{selectedTarget?.displayName?.slice(0, 1) || '模'}</span><div><strong>{selectedTarget?.displayName || '未选择对象'}</strong><small>{selectedTarget?.department || scopeName || '等待选择部门'}</small></div><em className={selectedTarget?.online ? 'is-online' : 'is-offline'}><i />{selectedTarget?.online ? '在线' : '离线'}</em></div>
                <div className="model-analysis-scope-list"><div><span><Clock3 size={12} />分析时间</span><b>{effectiveFrom} 至 {to}{effectiveFrom === to ? '（单日）' : ''}</b></div><div><span><Layers size={12} />分析类型</span><b>{selectedType.title}</b></div><div><span><Database size={12} />数据源</span><b>{sources.length} 个模块</b></div><div><span><Monitor size={12} />终端名称</span><b>{selectedTarget?.name || '—'}</b></div></div>
              </section>
              <details className="model-analysis-sidebar-dropdown model-analysis-model-card">
                <summary><span><Bot size={16} /></span><div><strong>模型服务</strong><small>{modelStatus.configured ? modelStatus.model : '等待服务端配置'}</small></div><em>{modelStatus.configured ? '已连接' : '未配置'}</em></summary>
                <div className="model-analysis-sidebar-dropdown-body">
                  <div className="model-analysis-model-status"><span><Settings2 size={17} /></span><div><strong>{modelStatus.configured ? modelStatus.model : '未配置模型'}</strong><small>{modelStatus.configured ? `超时 ${modelStatus.timeoutMs || 60000} ms` : '请在服务端配置接口地址和 API Key'}</small></div></div>
                  <div className="model-analysis-provider-form">
                    <label><span>接口地址</span><input value={providerForm.baseUrl} onChange={(event) => setProviderForm((current) => ({ ...current, baseUrl: event.target.value }))} placeholder="例如 https://api.example.com/v1" /></label>
                    <label><span>API Key</span><input type="password" value={providerForm.apiKey} onChange={(event) => setProviderForm((current) => ({ ...current, apiKey: event.target.value }))} placeholder={modelStatus.hasApiKey ? '已保存，留空保持不变' : '请输入 API Key'} /></label>
                    <label><span>超时（毫秒）</span><input type="number" min="5000" max="180000" value={providerForm.timeoutMs} onChange={(event) => setProviderForm((current) => ({ ...current, timeoutMs: event.target.value }))} /></label>
                    <div className="model-analysis-provider-actions"><button type="button" onClick={() => saveProvider(false)} disabled={providerSaving}>{providerSaving ? '保存中...' : '保存配置'}</button><button type="button" className="secondary" onClick={() => saveProvider(true)} disabled={providerSaving || !modelStatus.hasApiKey}>清除 Key</button><span>{providerNotice}</span></div>
                  </div>
                  <p>模型只读取经过权限过滤和脱敏的结构化摘要，不直接连接数据库，也不会自动修改员工数据。</p>
                </div>
              </details>
              <details className="model-analysis-sidebar-dropdown model-analysis-tips">
                <summary><span><ShieldCheck size={16} /></span><div><strong>分析边界</strong><small>避免过度推断</small></div><em>展开</em></summary>
                <div className="model-analysis-sidebar-dropdown-body"><span><i>1</i>不把应用名称直接等同于工作内容</span><span><i>2</i>不把空闲时间直接判定为未工作</span><span><i>3</i>所有结论必须能回查原始记录</span><span><i>4</i>重要结果需要管理员人工复核</span></div>
              </details>
            </aside>
          </div>
        ) : (
          <section className="model-analysis-card model-analysis-history">
            <header><span><History size={16} /></span><div><strong>分析记录</strong><small>保存模型分析请求、Token 消耗和结果状态</small></div><button type="button" className="secondary" onClick={loadHistory} disabled={historyStatus === 'loading'}><RefreshCw size={13} className={historyStatus === 'loading' ? 'is-spinning' : ''} />刷新</button></header>
            <div className="model-analysis-history-head"><span>分析对象</span><span>分析类型</span><span>时间范围</span><span>模型</span><span>状态</span><span>创建时间</span><span>操作</span></div>
            {historyStatus === 'loading' ? <div className="model-analysis-history-empty"><RefreshCw size={28} className="is-spinning" /><strong>正在加载分析记录</strong></div> : historyStatus === 'error' ? <div className="model-analysis-history-empty"><AlertTriangle size={28} /><strong>分析记录加载失败</strong><span>请检查登录状态或稍后重试。</span></div> : history.length ? <div className="model-analysis-history-body">{history.map((record) => <div className="model-analysis-history-row" key={record.id}><span>{record.employeeName || record.deviceId || '未命名终端'}</span><span>{record.analysisTypeLabel}</span><span>{record.dateFrom} 至 {record.dateTo}</span><span>{record.model}</span><span className={`is-${record.status}`}>{record.status === 'completed' ? '已完成' : record.status === 'failed' ? '失败' : '处理中'}</span><span>{formatDateTime(record.createdAt)}</span><button type="button" disabled={!record.result} onClick={() => selectHistoryResult(record)}>查看结果</button></div>)}</div> : <div className="model-analysis-history-empty"><History size={28} /><strong>还没有分析记录</strong><span>完成第一次模型分析后，记录会显示在这里。</span></div>}
          </section>
        )}
      </section>

      {isModelDialogOpen && (
        <div className="model-analysis-modal-backdrop" onMouseDown={() => setIsModelDialogOpen(false)}>
          <section className="model-analysis-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <header><div><span><Cpu size={17} /></span><div><strong>选择分析模型</strong><small>点击模型后立即切换，下次分析自动使用</small></div></div><button type="button" className="model-analysis-modal-close" onClick={() => setIsModelDialogOpen(false)}><X size={16} /></button></header>
            <div className="model-analysis-modal-search"><Search size={14} /><input value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} placeholder="搜索模型名称或厂商" /> <span>{filteredModels.length} 个可用模型</span></div>
            {modelDialogNotice && <div className="model-analysis-modal-notice"><AlertTriangle size={13} />{modelDialogNotice}</div>}
            {modelsStatus === 'loading' ? <div className="model-analysis-modal-state"><RefreshCw size={24} className="is-spinning" /><span>正在读取可用模型...</span></div> : modelsStatus === 'error' ? <div className="model-analysis-modal-state"><AlertTriangle size={24} /><span>模型列表加载失败</span></div> : <div className="model-analysis-model-list">{filteredModels.map((model) => <button type="button" key={model.id} className={`model-analysis-model-option ${modelStatus.model === model.id ? 'is-active' : ''}`} onClick={() => chooseModel(model.id)} disabled={Boolean(configuringModel)}><span className="model-analysis-model-option-icon"><Cpu size={15} /></span><div><strong>{model.id}</strong><small>{model.provider} · 上下文 {formatTokenCount(model.maxContextTokens)} · 输出 {formatTokenCount(model.maxOutputTokens)}{model.supportsReasoning ? ' · 支持推理' : ''}{model.supportsVision ? ' · 支持视觉' : ''}</small></div>{configuringModel === model.id ? <RefreshCw size={15} className="is-spinning" /> : modelStatus.model === model.id ? <CheckCircle2 size={16} /> : <span className="model-analysis-model-option-action">选择</span>}</button>)}</div>}
            <footer>当前模型：<strong>{modelStatus.model || '未配置'}</strong><span>切换后只影响模型分析模块</span></footer>
          </section>
        </div>
      )}
    </>
  )
}
