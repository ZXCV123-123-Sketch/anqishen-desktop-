import { useEffect, useState } from 'react'
import { Bell, CheckCircle2, ChevronDown, ChevronUp, Clock3, LoaderCircle, Plus, RefreshCw, Send, Trash2, TriangleAlert, Undo2, UserRound, Users } from 'lucide-react'
import { createNotification, deleteNotification, fetchNotifications, fetchOrganizationTree, revokeNotification } from './api'
import { RecipientTree } from './FileDistributionDialog'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './file-distribution.css'
import './notification-message.css'

const priorityMeta = {
  normal: { label: '普通通知', tone: 'normal' },
  important: { label: '重要通知', tone: 'important' },
  urgent: { label: '紧急通知', tone: 'urgent' },
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

function NotificationComposer({ tree, onClose, onSent }) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [priority, setPriority] = useState('normal')
  const [selectedDepartments, setSelectedDepartments] = useState([])
  const [selectedEmployees, setSelectedEmployees] = useState([])
  const [expanded, setExpanded] = useState({})
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const selectedCount = selectedDepartments.length + selectedEmployees.length

  const submit = async () => {
    if (!title.trim() || !content.trim() || !selectedCount) {
      setError('请填写通知标题、内容并选择至少一个接收范围')
      return
    }
    setStatus('loading')
    setError('')
    try {
      const notification = await createNotification({ title: title.trim(), content: content.trim(), priority, departmentIds: selectedDepartments, employeeIds: selectedEmployees })
      onSent(notification)
    } catch (submitError) {
      setError(submitError.message || '通知发送失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="发送通知消息" description="通知会进入员工收件箱，并在员工电脑在线时弹出桌面提醒" onClose={onClose} className="notification-composer-modal">
      <div className="notification-composer">
        <section className="notification-compose-form">
          <label><span>通知标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：今天 18:00 进行系统维护" maxLength={100} autoFocus /></label>
          <label><span>通知内容</span><textarea value={content} onChange={(event) => setContent(event.target.value)} placeholder="请输入需要通知员工的具体内容..." maxLength={2000} /></label>
          <label><span>通知级别</span><select value={priority} onChange={(event) => setPriority(event.target.value)}><option value="normal">普通通知</option><option value="important">重要通知</option><option value="urgent">紧急通知</option></select></label>
        </section>
        <section className="notification-recipient-card">
          <header><Users size={17} /><div><strong>选择接收范围</strong><span>可多选部门和员工，重复接收人会自动去重</span></div><em>{selectedCount} 项</em></header>
          <div className="file-recipient-tree">
            <RecipientTree nodes={tree} selectedDepartments={selectedDepartments} selectedEmployees={selectedEmployees} toggleDepartment={(id) => setSelectedDepartments((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} toggleEmployee={(id) => setSelectedEmployees((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} expanded={expanded} setExpanded={setExpanded} />
          </div>
        </section>
        {error && <div className="notification-compose-error"><TriangleAlert size={14} />{error}</div>}
      </div>
      <div className="management-form-actions notification-compose-actions">
        <button type="button" className="secondary" onClick={onClose}>取消</button>
        <button type="button" className="primary" onClick={submit} disabled={status === 'loading'}>{status === 'loading' ? <LoaderCircle size={14} className="login-spinner" /> : <Send size={14} />}{status === 'loading' ? '正在发送' : '确认发送'}</button>
      </div>
    </DialogShell>
  )
}

export default function NotificationMessagePage() {
  const [tree, setTree] = useState([])
  const [notifications, setNotifications] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [expandedRecipients, setExpandedRecipients] = useState(null)
  const [expandedContent, setExpandedContent] = useState({})
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [revokeTarget, setRevokeTarget] = useState(null)
  const [revokeError, setRevokeError] = useState('')
  const [revoking, setRevoking] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    Promise.all([fetchOrganizationTree(), fetchNotifications()])
      .then(([organization, rows]) => {
        if (cancelled) return
        setTree(organization)
        setNotifications(rows)
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '通知消息加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [reloadKey])

  const totalRecipients = notifications.reduce((total, item) => total + item.recipientCount, 0)
  const totalDelivered = notifications.reduce((total, item) => total + item.deliveredCount, 0)
  const totalRead = notifications.reduce((total, item) => total + item.readCount, 0)

  const removeNotification = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteNotification(deleteTarget.id)
      setDeleteTarget(null)
      setReloadKey((value) => value + 1)
    } catch (removeError) {
      setDeleteError(removeError.message || '删除通知失败')
    } finally {
      setDeleting(false)
    }
  }

  const confirmRevoke = async () => {
    if (!revokeTarget) return
    setRevoking(true)
    setRevokeError('')
    try {
      await revokeNotification(revokeTarget.id)
      setRevokeTarget(null)
      setReloadKey((value) => value + 1)
    } catch (error) {
      setRevokeError(error.message || '撤回通知失败')
    } finally {
      setRevoking(false)
    }
  }

  const canRevoke = (notification) => !notification.revokedAt && Date.now() - new Date(notification.createdAt).getTime() <= 3 * 60 * 1000

  return (
    <section className="application-control-page notification-message-page">
      <header className="app-control-head">
        <div><span><Bell size={19} /></span><div><h2>通知消息</h2><p>向部门、员工或电脑发送通知，并跟踪送达与已读情况</p></div></div>
        <div className="notification-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setComposerOpen(true)}><Plus size={14} />发送通知</button></div>
      </header>
      <div className="app-control-stats notification-stats">
        <article><span className="is-blue"><Bell size={17} /></span><div><small>通知总数</small><b>{notifications.length}</b></div></article>
        <article><span className="is-cyan"><Users size={17} /></span><div><small>接收人次</small><b>{totalRecipients}</b></div></article>
        <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已送达</small><b>{totalDelivered}</b></div></article>
        <article><span className="is-red"><UserRound size={17} /></span><div><small>员工已读</small><b>{totalRead}</b></div></article>
      </div>
      <div className="notification-history">
        {status === 'loading' ? <div className="notification-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载通知记录...</strong></div> : status === 'error' ? <div className="notification-state is-error"><TriangleAlert size={25} /><strong>{error}</strong></div> : notifications.length === 0 ? <div className="notification-state"><Bell size={27} /><strong>还没有发送通知</strong><span>点击“发送通知”创建第一条通知消息</span></div> : notifications.map((notification) => {
          const priority = priorityMeta[notification.priority] || priorityMeta.normal
          const revokable = canRevoke(notification)
          return (
            <article className={`notification-history-card is-${priority.tone}${notification.revokedAt ? ' is-revoked' : ''}`} key={notification.id}>
              <div className="notification-card-main">
                <span className={`notification-card-icon is-${priority.tone}`}><Bell size={19} /></span>
                <div className="notification-card-copy"><div><strong>{notification.title}</strong><em className={`is-${priority.tone}`}>{priority.label}</em>{notification.revokedAt && <i className="notification-revoked-badge">已撤回</i>}</div>{expandedContent[notification.id] && <p className="is-expanded">{notification.content}</p>}<small>{notification.senderName} · {formatTime(notification.createdAt)}{notification.revokedAt ? ` · 撤回于 ${formatTime(notification.revokedAt)}` : ''}</small></div>
                <div className="notification-card-stats"><span><b>{notification.recipientCount}</b> 接收人</span><span><b>{notification.deliveredCount}</b> 已送达</span><span><b>{notification.readCount}</b> 已读</span><span><b>{notification.deletedCount || 0}</b> 员工已删除</span></div>
                <button type="button" className="notification-recipient-toggle" onClick={() => setExpandedRecipients(expandedRecipients === notification.id ? null : notification.id)}>{expandedRecipients === notification.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}接收人</button>
                <button type="button" className="notification-content-toggle" onClick={() => setExpandedContent((current) => ({ ...current, [notification.id]: !current[notification.id] }))}>{expandedContent[notification.id] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}{expandedContent[notification.id] ? '收起内容' : '展开内容'}</button>
                <button type="button" className={`notification-revoke-toggle${notification.revokedAt ? ' is-revoked' : ''}`} disabled={!revokable} title={notification.revokedAt ? '该通知已经撤回' : revokable ? '发送后 3 分钟内可以撤回' : '发送超过 3 分钟，无法撤回'} onClick={() => { setRevokeError(''); setRevokeTarget(notification) }}><Undo2 size={13} />{notification.revokedAt ? '已撤回' : '撤回'}</button>
                <button type="button" className="notification-delete-toggle" onClick={() => { setDeleteError(''); setDeleteTarget(notification) }}><Trash2 size={13} />删除</button>
              </div>
              {expandedRecipients === notification.id && <div className="notification-recipient-list">{notification.recipients.map((recipient) => <div key={recipient.id}><span><b>{recipient.recipientName}</b><small>{recipient.departmentName}{recipient.deviceId ? ' · 员工电脑' : ' · 员工收件箱'}</small></span><em className={notification.revokedAt ? 'is-revoked' : recipient.deletedAt ? 'is-deleted' : recipient.status === 'read' ? 'is-read' : ['delivered'].includes(recipient.status) ? 'is-delivered' : recipient.status === 'failed' ? 'is-failed' : ''}>{notification.revokedAt ? <><Undo2 size={12} />已撤回</> : recipient.deletedAt ? <><Trash2 size={12} />员工已删除</> : recipient.status === 'read' ? <><CheckCircle2 size={12} />已读</> : recipient.status === 'delivered' ? <><CheckCircle2 size={12} />已送达</> : recipient.status === 'failed' ? <><TriangleAlert size={12} />发送失败</> : <><Clock3 size={12} />等待员工上线</>}</em></div>)}</div>}
            </article>
          )
        })}
      </div>
      {composerOpen && <NotificationComposer tree={tree} onClose={() => setComposerOpen(false)} onSent={() => { setComposerOpen(false); setReloadKey((value) => value + 1) }} />}
      {revokeTarget && <DialogShell title="撤回通知消息" description="撤回后员工收件箱中将不再显示该通知，管理端记录仍会保留" onClose={() => setRevokeTarget(null)} className="notification-revoke-modal"><div className="notification-revoke-confirm"><span><Undo2 size={23} /></span><strong>确定撤回「{revokeTarget.title}」吗？</strong><p>撤回只会影响员工端，不会删除管理端记录。通知发送超过 3 分钟后不能撤回。</p>{revokeError && <em><TriangleAlert size={13} />{revokeError}</em>}</div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setRevokeTarget(null)}>取消</button><button type="button" className="primary" disabled={revoking} onClick={confirmRevoke}>{revoking ? <LoaderCircle size={14} className="login-spinner" /> : <Undo2 size={14} />}{revoking ? '正在撤回' : '确认撤回'}</button></div></DialogShell>}
      {deleteTarget && <DialogShell title="删除通知消息" description="删除后管理端和员工端都会移除这条通知" onClose={() => setDeleteTarget(null)} className="notification-delete-modal"><div className="notification-delete-confirm"><span><Trash2 size={22} /></span><strong>确定删除「{deleteTarget.title}」吗？</strong><p>删除后员工收件箱中的这条通知也会同步移除，且无法恢复。</p>{deleteError && <em><TriangleAlert size={13} />{deleteError}</em>}</div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={removeNotification}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}
