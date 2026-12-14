import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, ExternalLink, FilePlus2, FileText, FolderSync, LoaderCircle, Monitor, RefreshCw, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react'
import { fetchPolicies, fetchPolicyEvents } from './api'
import './application-control.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const changeLabel = (changeType) => ({ created: '新增文件', modified: '修改文件', deleted: '删除文件' }[changeType] || changeType)
const syncText = (policy) => {
  const summary = policy.syncSummary || {}
  if (!summary.total) return '等待首次同步'
  if (summary.failed) return `执行失败 ${summary.failed} 台`
  if (summary.queued) return `待回传 ${summary.queued} 台`
  return `已执行 ${summary.succeeded || 0} 台`
}

export default function FileAuditPage({ onOpenPolicyManager }) {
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
      setError(loadError.message || '文件操作审计数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const auditPolicies = useMemo(() => policies.filter((policy) => policy.rules?.fileAudit === true), [policies])
  const fileEvents = useMemo(() => events.filter((event) => event.ruleType === 'file'), [events])
  const stats = useMemo(() => {
    const count = (changeType) => fileEvents.filter((event) => event.detail?.changeType === changeType).length
    return {
      rules: auditPolicies.filter((policy) => policy.enabled).length,
      devices: new Set(auditPolicies.filter((policy) => policy.enabled).flatMap((policy) => policy.targetDeviceIds || [])).size,
      created: count('created'),
      modified: count('modified'),
      deleted: count('deleted'),
    }
  }, [auditPolicies, fileEvents])

  return (
    <section className="application-control-page file-audit-page">
      <header className="app-control-head">
        <div><span><FolderSync size={19} /></span><div><h2>文件操作审计</h2><p>查看终端桌面、文档和下载目录中的文件新增、修改和删除记录。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={onOpenPolicyManager}><ExternalLink size={14} />前往策略集管理</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><ShieldCheck size={17} /></span><div><small>启用规则</small><b>{stats.rules}</b></div></article>
        <article><span className="is-cyan"><Monitor size={17} /></span><div><small>覆盖终端</small><b>{stats.devices}</b></div></article>
        <article><span className="is-green"><FilePlus2 size={17} /></span><div><small>新增 / 修改</small><b>{stats.created} / {stats.modified}</b></div></article>
        <article><span className="is-red"><Trash2 size={17} /></span><div><small>删除记录</small><b>{stats.deleted}</b></div></article>
      </div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载文件审计数据...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : (
        <div className="app-control-grid">
          <section className="app-policy-panel">
            <header><div><ShieldCheck size={16} /><strong>文件审计策略</strong><small>开启文件操作审计的策略</small></div><em>{auditPolicies.length} 条</em></header>
            {auditPolicies.length ? <div className="app-policy-list">{auditPolicies.map((policy) => <article key={policy.id}><div className="app-policy-icon"><FileText size={16} /></div><div className="app-policy-main"><header><b>{policy.name}</b><span className={policy.enabled ? 'is-on' : 'is-off'}>{policy.enabled ? '审计中' : '已停用'}</span></header><div className="app-pattern-list"><code>桌面</code><code>文档</code><code>下载</code></div><small>{policy.targetDeviceCount || 0} 台终端 · {syncText(policy)}</small></div></article>)}</div> : <div className="app-control-empty"><ShieldOff size={25} /><strong>暂无文件审计策略</strong><span>前往策略集管理开启文件操作审计。</span></div>}
          </section>
          <section className="app-event-panel">
            <header><div><Clock3 size={16} /><strong>文件操作记录</strong><small>Agent 最近回传的文件变化</small></div><em>{fileEvents.length} 条</em></header>
            {fileEvents.length ? <div className="app-event-list">{fileEvents.slice(0, 30).map((event) => <article key={event.id}><span className="app-event-state"><CheckCircle2 size={14} /></span><div><b>{changeLabel(event.detail?.changeType)} · {event.target || '未知文件'}</b><small>{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''} · {event.detail?.size || 0} B</small></div><span className="app-event-time">{formatTime(event.createdAt)}</span></article>)}</div> : <div className="app-control-empty"><FolderSync size={25} /><strong>暂无文件操作记录</strong><span>文件新增、修改或删除后会显示在这里。</span></div>}
          </section>
        </div>
      )}
    </section>
  )
}
