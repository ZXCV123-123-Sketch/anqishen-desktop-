import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, ExternalLink, FileText, LoaderCircle, Monitor, Printer, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react'
import { fetchPolicies, fetchPolicyEvents } from './api'
import './application-control.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const modeLabel = (mode) => mode === 'blocked' ? '禁止打印' : mode === 'audit' ? '仅审计' : '允许'
const eventLabel = (eventType) => ({ applied: '策略已应用', detected: '打印已记录', blocked: '打印已阻止', failed: '执行失败' }[eventType] || eventType)
const syncText = (policy) => {
  const summary = policy.syncSummary || {}
  if (!summary.total) return '等待首次同步'
  if (summary.failed) return `执行失败 ${summary.failed} 台`
  if (summary.queued) return `待回传 ${summary.queued} 台`
  return `已执行 ${summary.succeeded || 0} 台`
}

export default function PrintControlPage({ onOpenPolicyManager }) {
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
      setError(loadError.message || '打印管控数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const printPolicies = useMemo(() => policies.filter((policy) => ['audit', 'blocked'].includes(policy.rules?.printMode)), [policies])
  const printEvents = useMemo(() => events.filter((event) => event.ruleType === 'print'), [events])
  const stats = useMemo(() => ({
    rules: printPolicies.filter((policy) => policy.enabled).length,
    devices: new Set(printPolicies.filter((policy) => policy.enabled).flatMap((policy) => policy.targetDeviceIds || [])).size,
    audited: printEvents.filter((event) => event.eventType === 'detected').length,
    blocked: printEvents.filter((event) => event.eventType === 'blocked').length,
    failed: printEvents.filter((event) => event.eventType === 'failed').length,
  }), [printPolicies, printEvents])

  return (
    <section className="application-control-page print-control-page">
      <header className="app-control-head">
        <div><span><Printer size={19} /></span><div><h2>打印管理</h2><p>查看终端打印策略、打印审计记录和阻止结果。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={onOpenPolicyManager}><ExternalLink size={14} />前往策略集管理</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><ShieldCheck size={17} /></span><div><small>启用规则</small><b>{stats.rules}</b></div></article>
        <article><span className="is-cyan"><Monitor size={17} /></span><div><small>覆盖终端</small><b>{stats.devices}</b></div></article>
        <article><span className="is-green"><FileText size={17} /></span><div><small>审计记录</small><b>{stats.audited}</b></div></article>
        <article><span className="is-red"><Printer size={17} /></span><div><small>已阻止</small><b>{stats.blocked}</b></div></article>
      </div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载打印管控数据...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : (
        <div className="app-control-grid">
          <section className="app-policy-panel">
            <header><div><ShieldCheck size={16} /><strong>打印策略</strong><small>仅审计或禁止打印</small></div><em>{printPolicies.length} 条</em></header>
            {printPolicies.length ? <div className="app-policy-list">{printPolicies.map((policy) => <article key={policy.id}><div className="app-policy-icon"><Printer size={16} /></div><div className="app-policy-main"><header><b>{policy.name}</b><span className={policy.enabled ? 'is-on' : 'is-off'}>{policy.enabled ? modeLabel(policy.rules?.printMode) : '已停用'}</span></header><div className="app-pattern-list"><code>{modeLabel(policy.rules?.printMode)}</code><code>优先级 P{policy.priority}</code></div><small>{policy.targetDeviceCount || 0} 台终端 · {syncText(policy)}</small></div></article>)}</div> : <div className="app-control-empty"><ShieldOff size={25} /><strong>暂无打印管控策略</strong><span>前往策略集管理配置打印审计或禁止打印。</span></div>}
          </section>
          <section className="app-event-panel">
            <header><div><Clock3 size={16} /><strong>打印记录</strong><small>Agent 最近回传的打印任务与阻止结果</small></div><em>{printEvents.length} 条</em></header>
            {printEvents.length ? <div className="app-event-list">{printEvents.slice(0, 30).map((event) => <article key={event.id}><span className={`app-event-state ${event.eventType}`}>{event.eventType === 'failed' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}</span><div><b>{eventLabel(event.eventType)} · {event.target || event.detail?.document || '打印任务'}</b><small>{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''} · {event.detail?.printer || '打印机'} · {event.detail?.totalPages || 0} 页</small></div><span className="app-event-time">{formatTime(event.createdAt)}</span></article>)}</div> : <div className="app-control-empty"><Printer size={25} /><strong>暂无打印记录</strong><span>打印任务被审计或阻止后会显示在这里。</span></div>}
          </section>
        </div>
      )}
    </section>
  )
}
