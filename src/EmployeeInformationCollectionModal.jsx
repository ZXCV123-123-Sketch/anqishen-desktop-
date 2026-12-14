import { useEffect, useState } from 'react'
import { CheckCircle2, ClipboardList, Clock3, LoaderCircle, RefreshCw, Send, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { fetchPortalInformationCollections, submitPortalInformationCollection } from './api'
import './employee-information-collection.css'

const FIELD_LABELS = {
  basic: '基本信息', hardware: '硬件信息', software: '软件信息', account: '账户信息', network: '网络信息', files: '文件概况',
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function EmployeeInformationCollectionModal({ open, onClose, refreshKey = 0, onSubmitted }) {
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [notes, setNotes] = useState({})

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setStatus('loading')
    fetchPortalInformationCollections()
      .then((result) => {
        if (cancelled) return
        setItems(result.items || [])
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '信息收集任务加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [open, refreshKey])

  const submit = async (item) => {
    setBusyId(item.id)
    setError('')
    try {
      const updated = await submitPortalInformationCollection(item.id, { note: notes[item.id] || '' })
      setItems((current) => current.map((task) => task.id === item.id ? updated : task))
      onSubmitted?.(updated)
    } catch (submitError) {
      setError(submitError.message || '信息提交失败')
    } finally {
      setBusyId('')
    }
  }

  if (!open) return null
  const pending = items.filter((item) => item.recipient?.status === 'pending' && item.status === 'active')

  return (
    <div className="employee-information-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-information-modal" role="dialog" aria-modal="true" aria-labelledby="employee-information-title">
        <header><div><span><ClipboardList size={19} /></span><div><strong id="employee-information-title">信息收集</strong><small>管理端发起的员工信息核对任务</small></div></div><button type="button" onClick={onClose} aria-label="关闭信息收集"><X size={17} /></button></header>
        <div className="employee-information-summary"><div><span>待提交任务</span><b>{pending.length} 项</b></div><div><span>全部任务</span><b>{items.length} 项</b></div><div><ShieldCheck size={13} />信息只提交给你所在组织的管理端</div></div>
        <div className="employee-information-body">
          {status === 'loading' ? <div className="employee-information-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载任务...</strong></div> : status === 'error' ? <div className="employee-information-state is-error"><TriangleAlert size={24} /><strong>{error}</strong><button type="button" onClick={() => setStatus('loading')}>重新加载</button></div> : items.length === 0 ? <div className="employee-information-state"><ClipboardList size={28} /><strong>暂无信息收集任务</strong><span>管理端下发后会显示在这里</span></div> : items.map((item) => {
            const submitted = item.recipient?.status === 'submitted'
            const expired = !submitted && Boolean(item.dueAt && new Date(item.dueAt).getTime() <= Date.now())
            return (
              <article className={`employee-information-card${submitted ? ' is-submitted' : ''}`} key={item.id}>
                <div className="employee-information-card-head"><span>{submitted ? <CheckCircle2 size={18} /> : <ClipboardList size={18} />}</span><div><strong>{item.title}</strong><small>由 {item.senderName} 发起 · {formatTime(item.createdAt)}</small></div><em>{submitted ? '已提交' : expired ? '已截止' : item.status === 'active' ? '待提交' : '已结束'}</em></div>
                {item.description && <p>{item.description}</p>}
                <div className="employee-information-meta"><span><Clock3 size={12} />{item.dueAt ? `截止 ${formatTime(item.dueAt)}` : '未设置截止时间'}</span><span>{item.fields.map((field) => FIELD_LABELS[field] || field).join(' · ')}</span></div>
                {submitted ? <div className="employee-information-submitted"><CheckCircle2 size={15} /><span>已于 {formatTime(item.recipient.submittedAt)} 提交</span></div> : item.status === 'active' ? (
                  <div className="employee-information-submit-area">
                    <label><span>补充说明（选填）</span><textarea value={notes[item.id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="如有需要说明的情况，可以写在这里" maxLength={1000} /></label>
                    <div><span><ShieldCheck size={12} />提交后管理端可查看本次收集结果</span><button type="button" disabled={busyId === item.id || expired} onClick={() => submit(item)}>{busyId === item.id ? <LoaderCircle size={13} className="login-spinner" /> : <Send size={13} />}{busyId === item.id ? '正在提交' : expired ? '已截止' : '自动收集并提交'}</button></div>
                  </div>
                ) : null}
              </article>
            )
          })}
          {error && status !== 'error' && <div className="employee-information-inline-error"><TriangleAlert size={13} />{error}</div>}
        </div>
        <footer><span><RefreshCw size={12} />关闭后可随时重新打开查看</span><button type="button" onClick={onClose}>关闭</button></footer>
      </section>
    </div>
  )
}