import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, ExternalLink, Globe2, LoaderCircle, Monitor, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react'
import { fetchPolicies, fetchPolicyEvents } from './api'
import './application-control.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const parseDomains = (value) => String(value || '').split(/[\r\n,;]+/).map((item) => item.trim()).filter(Boolean)
const eventLabel = (eventType) => ({ applied: '策略已应用', blocked: '已阻断访问', failed: '执行失败' }[eventType] || eventType)
const syncText = (policy) => {
  const summary = policy.syncSummary || {}
  if (!summary.total) return '等待首次同步'
  if (summary.failed) return `执行失败 ${summary.failed} 台`
  if (summary.queued) return `待回传 ${summary.queued} 台`
  return `已执行 ${summary.succeeded || 0} 台`
}

export default function WebsiteControlPage({ onOpenPolicyManager }) {
  const [policies, setPolicies] = useState([])
  const [events, setEvents] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError('')
    Promise.all([fetchPolicies(), fetchPolicyEvents(300)]).then(([policyData, eventData]) => {
      if (!active) return
      setPolicies(policyData)
      setEvents(eventData)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '网站控制数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const websitePolicies = useMemo(() => policies.filter((policy) => ['blocklist', 'allowlist'].includes(policy.rules?.websiteMode)), [policies])
  const websiteEvents = useMemo(() => events.filter((event) => event.ruleType === 'website'), [events])
  const stats = useMemo(() => ({
    rules: websitePolicies.filter((policy) => policy.enabled).length,
    devices: new Set(websitePolicies.filter((policy) => policy.enabled).flatMap((policy) => policy.targetDeviceIds || [])).size,
    domains: new Set(websitePolicies.filter((policy) => policy.enabled).flatMap((policy) => parseDomains(policy.rules?.websiteList))).size,
    failed: websiteEvents.filter((event) => event.eventType === 'failed').length,
  }), [websitePolicies, websiteEvents])

  return (
    <section className="application-control-page website-control-page">
      <header className="app-control-head">
        <div><span><Globe2 size={19} /></span><div><h2>网站控制</h2><p>查看终端网站黑名单、策略同步状态和 hosts 执行记录。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={onOpenPolicyManager}><ExternalLink size={14} />前往策略集管理</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><ShieldCheck size={17} /></span><div><small>启用规则</small><b>{stats.rules}</b></div></article>
        <article><span className="is-cyan"><Monitor size={17} /></span><div><small>覆盖终端</small><b>{stats.devices}</b></div></article>
        <article><span className="is-green"><Globe2 size={17} /></span><div><small>受限域名</small><b>{stats.domains}</b></div></article>
        <article><span className="is-red"><AlertTriangle size={17} /></span><div><small>执行失败</small><b>{stats.failed}</b></div></article>
      </div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载网站控制数据...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : (
        <div className="app-control-grid">
          <section className="app-policy-panel">
            <header><div><ShieldCheck size={16} /><strong>网站策略</strong><small>黑名单通过 Windows hosts 文件执行</small></div><em>{websitePolicies.length} 条</em></header>
            {websitePolicies.length ? <div className="app-policy-list">{websitePolicies.map((policy) => <article key={policy.id}><div className="app-policy-icon"><Globe2 size={16} /></div><div className="app-policy-main"><header><b>{policy.name}</b><span className={policy.enabled ? 'is-on' : 'is-off'}>{policy.enabled ? (policy.rules?.websiteMode === 'allowlist' ? '白名单' : '黑名单') : '已停用'}</span></header><div className="app-pattern-list">{parseDomains(policy.rules?.websiteList).slice(0, 8).map((domain) => <code key={domain}>{domain}</code>)}{parseDomains(policy.rules?.websiteList).length > 8 && <span>+{parseDomains(policy.rules?.websiteList).length - 8}</span>}</div><small>{policy.targetDeviceCount || 0} 台终端 · {syncText(policy)}</small></div></article>)}</div> : <div className="app-control-empty"><ShieldOff size={25} /><strong>暂无网站管控策略</strong><span>前往策略集管理创建域名黑名单。</span></div>}
          </section>
          <section className="app-event-panel">
            <header><div><Clock3 size={16} /><strong>执行记录</strong><small>Agent 最近回传的网站策略事件</small></div><em>{websiteEvents.length} 条</em></header>
            {websiteEvents.length ? <div className="app-event-list">{websiteEvents.slice(0, 30).map((event) => <article key={event.id}><span className={`app-event-state ${event.eventType}`}>{event.eventType === 'failed' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}</span><div><b>{eventLabel(event.eventType)} · {event.target || '域名策略'}</b><small>{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div><span className="app-event-time">{formatTime(event.createdAt)}</span></article>)}</div> : <div className="app-control-empty"><Globe2 size={25} /><strong>暂无网站策略执行记录</strong><span>策略同步后，执行结果会显示在这里。</span></div>}
          </section>
        </div>
      )}
    </section>
  )
}
