import { useEffect, useState } from 'react'
import { Bell, CheckCircle2, ChevronDown, ChevronUp, LoaderCircle, Trash2, TriangleAlert, X } from 'lucide-react'
import { deletePortalNotification, fetchPortalNotifications, markPortalNotificationRead } from './api'
import './employee-notification.css'

const priorityMeta = {
  normal: { label: '普通', tone: 'normal' },
  important: { label: '重要', tone: 'important' },
  urgent: { label: '紧急', tone: 'urgent' },
}
const formatTime = (value) => new Date(value).toLocaleString('zh-CN', { hour12: false })

export default function EmployeeNotificationModal({ open, onClose, refreshKey = 0, onUnreadChange }) {
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState({})
  const [deleteTarget, setDeleteTarget] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const load = async () => {
    setError('')
    try {
      const result = await fetchPortalNotifications()
      setItems(result.items || [])
      setUnreadCount(result.unreadCount || 0)
      onUnreadChange?.(result.unreadCount || 0)
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '通知消息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { if (open) load() }, [open, refreshKey])
  useEffect(() => {
    const timer = window.setInterval(() => { if (open) load() }, 15000)
    return () => window.clearInterval(timer)
  }, [open])

  const markRead = async (id) => {
    try {
      await markPortalNotificationRead(id)
      setItems((current) => current.map((item) => item.id === id ? { ...item, status: 'read', readAt: new Date().toISOString() } : item))
      const nextUnread = Math.max(0, unreadCount - 1)
      setUnreadCount(nextUnread)
      onUnreadChange?.(nextUnread)
    } catch (readError) {
      setError(readError.message || '标记已读失败')
    }
  }

  const removeNotification = async (item) => {
    setDeleting(true)
    setDeleteError('')
    try {
      await deletePortalNotification(item.id)
      const nextItems = items.filter((current) => current.id !== item.id)
      setItems(nextItems)
      if (item.status !== 'read') {
        const nextUnread = Math.max(0, unreadCount - 1)
        setUnreadCount(nextUnread)
        onUnreadChange?.(nextUnread)
      }
      setDeleteTarget('')
    } catch (removeError) {
      setDeleteError(removeError.message || '删除通知失败')
    } finally {
      setDeleting(false)
    }
  }

  if (!open) return null

  return (
    <div className="employee-notification-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-notification-modal" role="dialog" aria-modal="true" aria-labelledby="employee-notification-title">
        <header><div><span><Bell size={19} /></span><div><strong id="employee-notification-title">通知消息</strong><small>管理员发送给你的通知和提醒会保存在这里</small></div></div><em>{unreadCount} 条未读</em><button type="button" onClick={onClose} aria-label="关闭通知消息"><X size={17} /></button></header>
        <div className="employee-notification-list">
          {status === 'loading' ? <div className="employee-notification-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载通知消息...</strong></div> : status === 'error' ? <div className="employee-notification-state is-error"><strong>{error}</strong></div> : items.length === 0 ? <div className="employee-notification-state"><Bell size={27} /><strong>暂无通知消息</strong><span>管理员发送通知后会显示在这里</span></div> : items.map((item) => {
            const priority = priorityMeta[item.priority] || priorityMeta.normal
            const unread = item.status !== 'read'
            return (
              <article className={`employee-notification-card is-${priority.tone} ${unread ? 'is-unread' : ''} ${expanded[item.id] ? 'is-expanded' : ''}`} key={item.id}>
                <div className="employee-notification-card-content"><div className="employee-notification-card-head"><strong>{item.title}</strong><em className={`is-${priority.tone}`}>{priority.label}</em>{unread && <i />}</div>{expanded[item.id] && <p className="is-expanded">{item.content}</p>}<small>{item.senderName} · {formatTime(item.createdAt)}</small></div>
                <div className="employee-notification-status">{unread ? <button type="button" onClick={() => markRead(item.id)}><CheckCircle2 size={13} />标记已读</button> : <span><CheckCircle2 size={13} />已读</span>}<button type="button" className="employee-notification-expand" onClick={() => setExpanded((current) => ({ ...current, [item.id]: !current[item.id] }))}>{expanded[item.id] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}{expanded[item.id] ? '收起' : '展开'}</button><button type="button" className="employee-notification-delete" onClick={() => { setDeleteError(''); setDeleteTarget(item.id) }}><Trash2 size={13} />删除</button></div>
                <span className="employee-notification-actions-spacer" />
                {deleteTarget === item.id && <div className="employee-notification-delete-confirm"><TriangleAlert size={15} /><span>确定删除「{item.title}」这条通知吗？</span><div><button type="button" onClick={() => setDeleteTarget('')}>取消</button><button type="button" className="is-danger" disabled={deleting} onClick={() => removeNotification(item)}>{deleting ? <LoaderCircle size={12} className="login-spinner" /> : <Trash2 size={12} />}{deleting ? '正在删除' : '确认删除'}</button></div>{deleteError && <em>{deleteError}</em>}</div>}
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}
