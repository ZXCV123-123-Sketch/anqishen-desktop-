import { useEffect, useState } from 'react'
import { CalendarDays, CheckCircle2, Clock3, Download, Eye, FileText, LoaderCircle, RefreshCw, Search, ShieldAlert, UserRound, XCircle } from 'lucide-react'
import { fetchApplicationLogs } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './application-log.css'

const CATEGORIES = { remote: '远程协助', device: '设备外设', software: '软件安装', network: '网络访问', data: '数据外发', other: '其他审批' }
const STATUS = { pending: '审批中', approved: '已通过', rejected: '已驳回', cancelled: '已取消' }
const STEP_STATUS = { pending: '待处理', approved: '已通过', rejected: '已驳回', cancelled: '已取消' }
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

function ApplicationDetail({ item, onClose }) {
  return <DialogShell title="申请日志详情" description={`${item.requesterName} · ${item.departmentName} · ${formatDate(item.createdAt)}`} onClose={onClose} className="application-log-detail"><div className="application-log-detail-body"><div className={`application-log-detail-status is-${item.status}`}>{item.status === 'approved' ? <CheckCircle2 size={24} /> : item.status === 'rejected' ? <XCircle size={24} /> : <Clock3 size={24} />}<strong>{STATUS[item.status]}</strong><span>{CATEGORIES[item.category] || '其他审批'}</span></div><div className="application-log-detail-title"><h3>{item.title}</h3><p>{item.reason}</p><div><span><UserRound size={12} />{item.requesterName}</span><span><FileText size={12} />{item.workflowName}</span></div></div><div className="application-log-timeline">{item.steps.map((step, index) => <div className={`is-${step.status}`} key={step.id}><span>{step.status === 'approved' ? <CheckCircle2 size={13} /> : step.status === 'rejected' ? <XCircle size={13} /> : index + 1}</span><div><b>{step.name}</b><small>{step.approverName}{step.decidedByName ? ` · ${step.decidedByName}处理` : ''}{step.decidedAt ? ` · ${formatDate(step.decidedAt)}` : ''}</small>{step.decisionNote && <p>{step.decisionNote}</p>}</div><em>{STEP_STATUS[step.status] || step.status}</em></div>)}</div></div></DialogShell>
}

export default function ApplicationLogPage() {
  const [filters, setFilters] = useState({ q: '', status: 'all', category: 'all', departmentId: '', employeeUserId: '', from: '', to: '' })
  const [data, setData] = useState({ items: [], total: 0, stats: { total: 0, pending: 0, approved: 0, rejected: 0, cancelled: 0 }, departments: [], employees: [] })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [detail, setDetail] = useState(null)
  const [offset, setOffset] = useState(0)
  const limit = 100

  const load = async () => {
    setStatus('loading')
    setError('')
    try {
      const result = await fetchApplicationLogs({ ...filters, limit, offset })
      setData(result)
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '申请日志加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { load() }, [filters, offset])
  const update = (key, value) => { setOffset(0); setFilters((current) => ({ ...current, [key]: value })) }
  const exportCsv = () => {
    const header = ['申请标题', '申请人', '部门', '审批分类', '审批流程', '状态', '当前节点', '申请时间', '完成时间', '申请事由']
    const rows = data.items.map((item) => [item.title, item.requesterName, item.departmentName, CATEGORIES[item.category] || '其他审批', item.workflowName, STATUS[item.status], item.currentStep?.name || '', formatDate(item.createdAt), formatDate(item.completedAt), item.reason])
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `申请日志-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="application-control-page application-log-page">
      <header className="app-control-head"><div><span><FileText size={19} /></span><div><h2>申请日志</h2><p>查看员工审批申请、流程节点和处理结果，数据只读保留</p></div></div><div className="application-log-head-actions"><button type="button" className="secondary" onClick={() => setOffset(0)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="secondary" onClick={exportCsv} disabled={!data.items.length}><Download size={14} />导出当前结果</button></div></header>
      {error && <div className="application-log-error"><ShieldAlert size={14} />{error}</div>}
      <div className="app-control-stats application-log-stats"><article><span className="is-blue"><FileText size={17} /></span><div><small>全部申请</small><b>{data.stats.total}</b></div></article><article><span className="is-orange"><Clock3 size={17} /></span><div><small>审批中</small><b>{data.stats.pending}</b></div></article><article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已通过</small><b>{data.stats.approved}</b></div></article><article><span className="is-red"><XCircle size={17} /></span><div><small>已驳回</small><b>{data.stats.rejected}</b></div></article><article><span className="is-gray"><XCircle size={17} /></span><div><small>已取消</small><b>{data.stats.cancelled}</b></div></article></div>
      <div className="application-log-toolbar"><label><Search size={14} /><input value={filters.q} onChange={(event) => update('q', event.target.value)} placeholder="搜索标题、申请人、部门、流程或申请事由" /></label><select value={filters.status} onChange={(event) => update('status', event.target.value)} aria-label="申请状态"><option value="all">全部状态</option>{Object.entries(STATUS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><select value={filters.category} onChange={(event) => update('category', event.target.value)} aria-label="审批分类"><option value="all">全部分类</option>{Object.entries(CATEGORIES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><select value={filters.departmentId} onChange={(event) => update('departmentId', event.target.value)} aria-label="申请部门"><option value="">全部部门</option>{data.departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}</select><select value={filters.employeeUserId} onChange={(event) => update('employeeUserId', event.target.value)} aria-label="申请员工"><option value="">全部员工</option>{data.employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name} · {employee.departmentName}</option>)}</select><label className="application-log-date"><CalendarDays size={13} /><input type="date" value={filters.from} onChange={(event) => update('from', event.target.value)} aria-label="开始日期" /><span>至</span><input type="date" value={filters.to} onChange={(event) => update('to', event.target.value)} aria-label="结束日期" /></label></div>
      <div className="application-log-table"><header><span>申请标题 / 申请人</span><span>分类</span><span>审批流程</span><span>当前节点</span><span>状态</span><span>申请时间</span><span>完成时间</span><span>操作</span></header><div>{status === 'loading' ? <div className="application-log-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载申请日志...</strong></div> : status === 'error' ? <div className="application-log-state is-error"><ShieldAlert size={24} /><strong>{error}</strong><button type="button" onClick={load}>重新加载</button></div> : data.items.length === 0 ? <div className="application-log-state"><FileText size={25} /><strong>没有符合条件的申请记录</strong></div> : data.items.map((item) => <div className="application-log-row" key={item.id}><span className="application-log-title"><b>{item.title}</b><small>{item.requesterName} · {item.departmentName}</small></span><span>{CATEGORIES[item.category] || '其他审批'}</span><span>{item.workflowName}</span><span>{item.currentStep?.name || '流程已结束'}</span><span><em className={`application-log-status is-${item.status}`}>{STATUS[item.status]}</em></span><span>{formatDate(item.createdAt)}</span><span>{formatDate(item.completedAt)}</span><span><button type="button" onClick={() => setDetail(item)}><Eye size={12} />详情</button></span></div>)}</div></div>
      <footer className="application-log-pagination"><span>共 {data.total} 条，当前 {data.items.length} 条</span><div><button type="button" onClick={() => setOffset(Math.max(0, offset - limit))} disabled={offset === 0 || status === 'loading'}>上一页</button><em>{Math.floor(offset / limit) + 1}</em><button type="button" onClick={() => setOffset(offset + limit)} disabled={offset + limit >= data.total || status === 'loading'}>下一页</button></div></footer>
      {detail && <ApplicationDetail item={detail} onClose={() => setDetail(null)} />}
    </section>
  )
}