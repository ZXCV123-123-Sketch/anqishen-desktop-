import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Download,
  LoaderCircle,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { fetchAuditLogs } from './api'
import { downloadCsv } from './exportUtils'

const ACTION_LABELS = {
  LOGIN_SUCCESS: '登录成功',
  LOGIN_FAILED: '登录失败',
  LOGIN: '登录',
  CREATE_DEPARTMENT: '新增岗位',
  UPDATE_DEPARTMENT: '修改岗位',
  DELETE_DEPARTMENT: '删除岗位',
  CREATE_DEVICE: '新增客户端',
  UPDATE_DEVICE: '修改客户端',
  DELETE_DEVICE: '删除客户端',
  BULK_MOVE_DEVICES: '批量移动客户端',
  BULK_DELETE_DEVICES: '批量删除客户端',
  IMPORT_ORGANIZATION: '导入组织架构',
  CREATE_ADMIN_USER: '新增管理员',
  UPDATE_ADMIN_USER: '修改管理员',
  DELETE_ADMIN_USER: '删除管理员',
  RESET_ADMIN_PASSWORD: '重置管理员密码',
  UPDATE_ROLE_PERMISSIONS: '修改角色权限',
  CREATE_AGENT_ENROLLMENT: '创建 Agent 注册令牌',
  AGENT_REGISTER: 'Agent 注册',
}

const TYPE_LABELS = { login: '登录审计', operation: '操作日志' }

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN') : '—'
const formatDetail = (detail) => {
  if (detail === null || detail === undefined || detail === '') return '—'
  if (typeof detail === 'string') return detail
  try { return JSON.stringify(detail) } catch { return String(detail) }
}

export default function AuditLogPage() {
  const [type, setType] = useState('all')
  const [draftQuery, setDraftQuery] = useState('')
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState({ items: [], total: 0, stats: {} })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const noticeTimer = useRef(null)
  const pageSize = 30
  const pageCount = Math.max(1, Math.ceil(data.total / pageSize))

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setError('')
    fetchAuditLogs({ type, q: query, action, from, to, limit: pageSize, offset: page * pageSize })
      .then((result) => {
        if (cancelled) return
        setData(result)
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '审计日志加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [type, query, action, from, to, page, reloadKey])

  const actionOptions = useMemo(() => [
    ['', '全部动作'],
    ['LOGIN_SUCCESS', '登录成功'],
    ['LOGIN_FAILED', '登录失败'],
    ['IMPORT_ORGANIZATION', '导入组织架构'],
    ['CREATE_DEVICE', '新增客户端'],
    ['UPDATE_DEVICE', '修改客户端'],
    ['DELETE_DEVICE', '删除客户端'],
    ['CREATE_DEPARTMENT', '新增岗位'],
    ['UPDATE_DEPARTMENT', '修改岗位'],
    ['DELETE_DEPARTMENT', '删除岗位'],
    ['CREATE_ADMIN_USER', '新增管理员'],
    ['UPDATE_ADMIN_USER', '修改管理员'],
    ['RESET_ADMIN_PASSWORD', '重置密码'],
    ['UPDATE_ROLE_PERMISSIONS', '修改角色权限'],
  ], [])

  const showNotice = (message) => {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2400)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(0)
    setQuery(draftQuery.trim())
  }

  const changeType = (nextType) => {
    setPage(0)
    setType(nextType)
  }

  const exportLogs = async () => {
    try {
      const result = await fetchAuditLogs({ type, q: query, action, from, to, limit: 100, offset: 0 })
      downloadCsv(`操作日志-${new Date().toISOString().slice(0, 10)}.csv`, ['时间', '类型', '操作人', '账号', '动作', '目标', 'IP', '结果', '详情'], result.items.map((item) => [
        formatTime(item.createdAt),
        TYPE_LABELS[item.type] || item.type,
        item.actor,
        item.account,
        ACTION_LABELS[item.action] || item.action,
        [item.targetType, item.targetId].filter(Boolean).join(' / '),
        item.ip || '',
        item.success === null ? '' : item.success ? '成功' : '失败',
        formatDetail(item.detail),
      ]))
      showNotice(`已导出 ${result.items.length} 条日志`)
    } catch (exportError) {
      showNotice(exportError.message || '日志导出失败')
    }
  }

  return (
    <section className="audit-log-page" aria-label="操作日志">
      <header className="audit-page-head">
        <div className="audit-title">
          <span><ShieldCheck size={20} /></span>
          <div><h2>操作日志</h2><p>查看管理员登录记录与后台敏感操作轨迹</p></div>
        </div>
        <div className="audit-head-actions">
          <button type="button" onClick={exportLogs}><Download size={14} />导出 CSV</button>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button>
        </div>
      </header>

      <div className="audit-stats">
        <div><span className="audit-stat-icon is-all"><Activity size={17} /></span><small>全部事件</small><b>{data.stats.total || 0}</b></div>
        <div><span className="audit-stat-icon is-login"><LogIn size={17} /></span><small>登录记录</small><b>{data.stats.loginTotal || 0}</b></div>
        <div><span className="audit-stat-icon is-failed"><ShieldAlert size={17} /></span><small>登录失败</small><b>{data.stats.loginFailed || 0}</b></div>
        <div><span className="audit-stat-icon is-operation"><ShieldCheck size={17} /></span><small>操作记录</small><b>{data.stats.operationTotal || 0}</b></div>
      </div>

      <div className="audit-tabs">
        <button type="button" className={type === 'all' ? 'is-active' : ''} onClick={() => changeType('all')}>全部事件</button>
        <button type="button" className={type === 'login' ? 'is-active' : ''} onClick={() => changeType('login')}>登录审计</button>
        <button type="button" className={type === 'operation' ? 'is-active' : ''} onClick={() => changeType('operation')}>操作日志</button>
      </div>

      <form className="audit-filters" onSubmit={submitSearch}>
        <label className="audit-search"><Search size={14} /><input value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)} placeholder="搜索操作人、账号、动作、IP 或详情" /></label>
        <select value={action} onChange={(event) => { setAction(event.target.value); setPage(0) }}>
          {actionOptions.map(([value, label]) => <option key={value || 'all'} value={value}>{label}</option>)}
        </select>
        <label className="audit-date"><span>从</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(0) }} /></label>
        <label className="audit-date"><span>至</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(0) }} /></label>
        <button type="submit">查询</button>
      </form>

      {status === 'error' && <div className="audit-error"><span>{error}</span><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div>}

      <div className="audit-table-wrap">
        <div className="audit-table">
          <div className="audit-table-head"><span>时间</span><span>类型</span><span>操作人</span><span>动作</span><span>目标</span><span>IP / 结果</span><span>详情</span></div>
          {status === 'loading' && <div className="audit-loading"><LoaderCircle size={18} className="login-spinner" />正在加载审计日志</div>}
          {status === 'success' && data.items.map((item) => (
            <div className="audit-table-row" key={`${item.type}-${item.id}`}>
              <span>{formatTime(item.createdAt)}</span>
              <span><em className={`audit-type ${item.type}`}>{TYPE_LABELS[item.type] || item.type}</em></span>
              <span className="audit-actor"><b>{item.actor || '系统'}</b><small>{item.account || '—'}</small></span>
              <span>{ACTION_LABELS[item.action] || item.action}</span>
              <span>{[item.targetType, item.targetId].filter(Boolean).join(' / ') || '—'}</span>
              <span>{item.type === 'login' ? <><small>{item.ip || '—'}</small><em className={item.success ? 'audit-result is-ok' : 'audit-result is-fail'}>{item.success ? '成功' : '失败'}</em></> : '—'}</span>
              <span className="audit-detail" title={formatDetail(item.detail)}>{formatDetail(item.detail)}</span>
            </div>
          ))}
          {status === 'success' && data.items.length === 0 && <div className="audit-empty">没有符合条件的审计记录</div>}
        </div>
      </div>

      <div className="audit-pagination">
        <span>共 {data.total} 条记录</span>
        <span>
          <button type="button" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>上一页</button>
          <b>{page + 1} / {pageCount}</b>
          <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => value + 1)}>下一页</button>
        </span>
      </div>

      {notice && <div className="audit-toast">{notice}</div>}
    </section>
  )
}