import { useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Download, LoaderCircle, MessageCircle, RefreshCw, Search } from 'lucide-react'
import { fetchCommunicationLogs } from './api'
import './application-control.css'
import './communication-log.css'

const formatTime = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}

export default function CommunicationLogPage({ scopeTarget = null }) {
  const [data, setData] = useState({ items: [], total: 0 })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [direction, setDirection] = useState('all')
  const [reloadKey, setReloadKey] = useState(0)
  const [scope, setScope] = useState(scopeTarget?.defaultScope || 'all')
  useEffect(() => { setScope(scopeTarget?.defaultScope || 'all') }, [scopeTarget?.targetId])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setError('')
    const targetId = scope === 'department' ? (scopeTarget?.departmentId || '') : (scopeTarget?.targetId || '')
    fetchCommunicationLogs({ q, direction, scope, targetId, limit: 300 })
      .then((result) => {
        if (cancelled) return
        setData(result)
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '沟通日志加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [q, direction, scope, scopeTarget?.departmentId, scopeTarget?.targetId, reloadKey])

  const adminCount = data.items.filter((item) => item.senderType === 'admin').length
  const employeeCount = data.items.filter((item) => item.senderType === 'employee').length

  return (
    <section className="application-control-page communication-log-page">
      <header className="app-control-head">
        <div><span><MessageCircle size={19} /></span><div><h2>沟通日志</h2><p>查看管理员与员工之间的实时沟通记录和回复历史</p></div></div>
        <button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button>
      </header>
      <div className="app-control-stats communication-log-stats">
        <article><span className="is-blue"><MessageCircle size={17} /></span><div><small>日志总数</small><b>{data.total}</b></div></article>
        <article><span className="is-cyan"><ArrowUpRight size={17} /></span><div><small>管理员发送</small><b>{adminCount}</b></div></article>
        <article><span className="is-green"><ArrowDownLeft size={17} /></span><div><small>员工回复</small><b>{employeeCount}</b></div></article>
      </div>
      <div className="communication-log-filters">
        <label><Search size={14} /><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="搜索员工、发送人或消息内容" /></label>
        <select value={scope} onChange={(event) => setScope(event.target.value)} aria-label="日志查看范围"><option value="employee">{scopeTarget?.employeeName ? `只看当前员工：${scopeTarget.employeeName}` : '只看当前电脑关联员工'}</option><option value="department">{scopeTarget?.departmentName ? `当前部门：${scopeTarget.departmentName}` : '当前部门'}</option><option value="all">全部员工</option></select>
        <select value={direction} onChange={(event) => setDirection(event.target.value)} aria-label="沟通方向"><option value="all">全部方向</option><option value="admin">管理员发送</option><option value="employee">员工回复</option></select>
      </div>
      <div className="communication-log-table">
        <div className="communication-log-row is-head"><span>员工</span><span>部门</span><span>方向</span><span>内容</span><span>发送人</span><span>时间</span></div>
        <div className="communication-log-body">
          {status === 'loading' ? <div className="communication-log-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载沟通日志...</strong></div> : status === 'error' ? <div className="communication-log-state is-error"><strong>{error}</strong></div> : data.items.length === 0 ? <div className="communication-log-state"><MessageCircle size={26} /><strong>暂无沟通记录</strong><span>管理员发出消息或员工回复后会显示在这里</span></div> : data.items.map((item) => (
            <div className="communication-log-row" key={item.id}>
              <span className="communication-log-employee"><i>{(item.employeeName || '员').slice(0, 1)}</i><b>{item.employeeName || '未知员工'}</b></span>
              <span>{item.departmentName || '未分组'}</span>
              <span className={`communication-log-direction is-${item.senderType}`}>{item.senderType === 'admin' ? <ArrowUpRight size={13} /> : <ArrowDownLeft size={13} />}{item.senderType === 'admin' ? '管理员发送' : '员工回复'}</span>
              <span className="communication-log-content" title={item.content || item.attachment?.name || ''}>{item.content || (item.attachment ? `附件：${item.attachment.name}` : '')}{item.attachment && <a className="communication-log-attachment" href={`/api/admin/communication/${encodeURIComponent(item.id)}/attachment`}><Download size={11} />下载</a>}</span>
              <span>{item.senderName}</span>
              <span>{formatTime(item.createdAt)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
