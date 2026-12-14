import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, AppWindow, CheckCircle2, Clock3, ExternalLink, LoaderCircle,
  Monitor, RefreshCw, ShieldCheck, ShieldOff,
} from 'lucide-react'
import { fetchPolicies, fetchPolicyEvents } from './api'
import './application-control.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const parsePatterns = (value) => String(value || '').split(/[\r\n,;]+/).map((item) => item.trim()).filter(Boolean)
const eventLabel = (eventType) => ({ applied: '策略已应用', blocked: '已拦截', failed: '拦截失败' }[eventType] || eventType)
const modeLabel = (mode) => mode === 'allowlist' ? '白名单' : mode === 'blocklist' ? '黑名单' : '未启用'
const syncText = (policy) => {
  const summary = policy.syncSummary || {}
  if (!summary.total) return '等待首次同步'
  if (summary.failed) return `执行失败 ${summary.failed} 台`
  if (summary.queued) return `待回传 ${summary.queued} 台`
  return `已执行 ${summary.succeeded || 0} 台`
}

export default function ApplicationControlPage({ onOpenPolicyManager }) {
  const [policies, setPolicies] = useState([])
  const [events, setEvents] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError('')
    Promise.all([fetchPolicies(), fetchPolicyEvents(300)])
      .then(([policyData, eventData]) => {
        if (!active) return
        setPolicies(policyData)
        setEvents(eventData)
        setStatus('success')
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError.message || '应用管控数据加载失败')
        setStatus('error')
      })
    return () => { active = false }
  }, [reloadKey])

  const appPolicies = useMemo(() => policies.filter((policy) => ['blocklist', 'allowlist'].includes(policy.rules?.appMode)), [policies])
  const appEvents = useMemo(() => events.filter((event) => event.ruleType === 'app'), [events])
  const stats = useMemo(() => ({
    rules: appPolicies.filter((policy) => policy.enabled).length,
    devices: new Set(appPolicies.filter((policy) => policy.enabled).flatMap((policy) => policy.targetDeviceIds || [])).size,
    blocked: appEvents.filter((event) => event.eventType === 'blocked').length,
    failed: appEvents.filter((event) => event.eventType === 'failed').length,
  }), [appPolicies, appEvents])

  return (
    <section className="application-control-page">
      <header className="app-control-head">
        <div><span><AppWindow size={19} /></span><div><h2>应用管控</h2><p>查看终端应用黑名单、策略同步状态和违规拦截记录。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={onOpenPolicyManager}><ExternalLink size={14} />前往策略集管理</button></div>
      </header>

      <div className="app-control-stats">
        <article><span className="is-blue"><ShieldCheck size={17} /></span><div><small>启用规则</small><b>{stats.rules}</b></div></article>
        <article><span className="is-cyan"><Monitor size={17} /></span><div><small>覆盖终端</small><b>{stats.devices}</b></div></article>
        <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已拦截</small><b>{stats.blocked}</b></div></article>
        <article><span className="is-red"><AlertTriangle size={17} /></span><div><small>拦截失败</small><b>{stats.failed}</b></div></article>
      </div>

      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载应用管控数据...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : (
        <div className="app-control-grid">
          <section className="app-policy-panel">
            <header><div><ShieldCheck size={16} /><strong>应用策略</strong><small>黑名单规则由策略中心统一下发</small></div><em>{appPolicies.length} 条</em></header>
            {appPolicies.length ? <div className="app-policy-list">{appPolicies.map((policy) => <article key={policy.id}><div className="app-policy-icon"><AppWindow size={16} /></div><div className="app-policy-main"><header><b>{policy.name}</b><span className={policy.enabled ? 'is-on' : 'is-off'}>{policy.enabled ? modeLabel(policy.rules?.appMode) : '已停用'}</span></header><div className="app-pattern-list">{parsePatterns(policy.rules?.appList).slice(0, 8).map((pattern) => <code key={pattern}>{pattern}</code>)}{parsePatterns(policy.rules?.appList).length > 8 && <span>+{parsePatterns(policy.rules?.appList).length - 8}</span>}</div><small>{policy.targetDeviceCount || 0} 台终端 · {syncText(policy)}</small></div></article>)}</div> : <div className="app-control-empty"><ShieldOff size={25} /><strong>暂无应用管控策略</strong><span>前往策略集管理创建黑名单规则。</span></div>}
          </section>

          <section className="app-event-panel">
            <header><div><Clock3 size={16} /><strong>拦截记录</strong><small>Agent 最近回传的应用违规事件</small></div><em>{appEvents.length} 条</em></header>
            {appEvents.length ? <div className="app-event-list">{appEvents.slice(0, 30).map((event) => <article key={event.id}><span className={`app-event-state ${event.eventType}`}>{event.eventType === 'failed' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}</span><div><b>{eventLabel(event.eventType)} · {event.detail?.processName || event.target || '未知程序'}</b><small>{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div><span className="app-event-time">{formatTime(event.createdAt)}</span></article>)}</div> : <div className="app-control-empty"><AppWindow size={25} /><strong>暂无应用拦截记录</strong><span>黑名单程序被检测后会自动在这里显示。</span></div>}
          </section>
        </div>
      )}
    </section>
  )
}
