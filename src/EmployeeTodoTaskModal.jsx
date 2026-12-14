import { useEffect, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Clock3, Download, FileText, LoaderCircle, Paperclip, Send, Trash2, TriangleAlert, X } from 'lucide-react'
import { completePortalTodoTask, deletePortalTodoTask, fetchPortalTodoTasks } from './api'
import { MAX_CHAT_ATTACHMENT_BYTES, formatFileSize, readFileAsBase64 } from './ChatAttachmentContent'
import './employee-todo.css'

const PRIORITY = { normal: '普通', important: '重要', urgent: '紧急' }
const MAX_TODO_FILES = 5
const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.markdown,.csv,.rtf,.odt,.ods,.odp,.json,.xml,.zip,.rar,.7z,.tar,.gz,.tgz,.png,.jpg,.jpeg'
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function EmployeeTodoTaskModal({ open, onClose, refreshKey = 0, onCompleted }) {
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notes, setNotes] = useState({})
  const [attachments, setAttachments] = useState({})
  const [busyId, setBusyId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setStatus('loading')
    fetchPortalTodoTasks().then((result) => {
      if (cancelled) return
      setItems(result.items || [])
      setStatus('success')
    }).catch((loadError) => {
      if (cancelled) return
      setError(loadError.message || '待办任务加载失败')
      setStatus('error')
    })
    return () => { cancelled = true }
  }, [open, refreshKey])

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    const timer = window.setInterval(() => {
      fetchPortalTodoTasks().then((result) => { if (!cancelled) setItems(result.items || []) }).catch(() => {})
    }, 15000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [open])

  const addFiles = async (taskId, event) => {
    const selected = [...(event.target.files || [])]
    event.target.value = ''
    if (!selected.length) return
    const current = attachments[taskId] || []
    if (current.length + selected.length > MAX_TODO_FILES) { setError(`每个任务最多上传 ${MAX_TODO_FILES} 个附件`); return }
    if (selected.some((file) => file.size > MAX_CHAT_ATTACHMENT_BYTES)) { setError('单个附件不能超过 20MB'); return }
    try {
      const loaded = await Promise.all(selected.map(async (file) => ({ name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream', contentBase64: await readFileAsBase64(file) })))
      setAttachments((value) => ({ ...value, [taskId]: [...(value[taskId] || []), ...loaded] }))
      setError('')
    } catch (fileError) { setError(fileError.message || '读取附件失败') }
  }

  const removeFile = (taskId, index) => setAttachments((value) => ({ ...value, [taskId]: (value[taskId] || []).filter((_, fileIndex) => fileIndex !== index) }))

  const complete = async (task) => {
    setBusyId(task.id)
    setError('')
    try {
      const updated = await completePortalTodoTask(task.id, { note: notes[task.id] || '', attachments: attachments[task.id] || [] })
      setItems((current) => current.map((item) => item.id === task.id ? updated : item))
      onCompleted?.(updated)
    } catch (completeError) {
      setError(completeError.message || '完成任务失败')
    } finally {
      setBusyId('')
    }
  }

  const removeTask = async (task) => {
    setBusyId(task.id)
    setError('')
    try {
      await deletePortalTodoTask(task.id)
      setItems((current) => current.filter((item) => item.id !== task.id))
      setDeleteTarget('')
      onCompleted?.()
    } catch (removeError) {
      setError(removeError.message || '删除待办任务失败')
    } finally {
      setBusyId('')
    }
  }

  if (!open) return null
  const pending = items.filter((item) => item.recipient.status === 'pending' && item.status === 'active' && (!item.dueAt || new Date(item.dueAt).getTime() > Date.now()))
  return (
    <div className="employee-todo-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-todo-modal" role="dialog" aria-modal="true" aria-labelledby="employee-todo-title">
        <header><div><span><ClipboardCheck size={19} /></span><div><strong id="employee-todo-title">待办任务</strong><small>查看管理员下发的任务并反馈处理结果</small></div></div><button type="button" onClick={onClose} aria-label="关闭待办任务"><X size={17} /></button></header>
        <div className="employee-todo-summary"><div><span>待完成</span><b>{pending.length} 项</b></div><div><span>全部任务</span><b>{items.length} 项</b></div><em>完成任务后请填写处理说明，可上传附件</em></div>
        <div className="employee-todo-list">
          {status === 'loading' ? <div className="employee-todo-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载待办任务...</strong></div> : status === 'error' ? <div className="employee-todo-state is-error"><TriangleAlert size={24} /><strong>{error}</strong><button type="button" onClick={() => setStatus('loading')}>重新加载</button></div> : items.length === 0 ? <div className="employee-todo-state"><ClipboardCheck size={28} /><strong>暂无待办任务</strong><span>管理员下发任务后会显示在这里</span></div> : items.map((task) => {
            const completed = task.recipient.status === 'completed'
            const expired = !completed && Boolean(task.dueAt && new Date(task.dueAt).getTime() <= Date.now())
            const priority = PRIORITY[task.priority] || '普通'
            const taskAttachments = attachments[task.id] || []
            return (
              <article className={`employee-todo-card is-${task.priority}${completed ? ' is-completed' : ''}`} key={task.id}>
                <div className="employee-todo-card-head"><span>{completed ? <CheckCircle2 size={18} /> : <ClipboardCheck size={18} />}</span><div><strong>{task.title}</strong><small>由 {task.senderName} 创建 · {formatTime(task.createdAt)}</small></div><em>{completed ? '已完成' : expired ? '已截止' : priority}</em></div>
                {task.description && <p className="employee-todo-description">{task.description}</p>}
                <div className="employee-todo-meta"><span><Clock3 size={12} />{task.dueAt ? `截止 ${formatTime(task.dueAt)}` : '未设置截止时间'}</span><span>{completed ? `完成于 ${formatTime(task.recipient.completedAt)}` : '等待处理'}</span><button type="button" className="employee-todo-delete" onClick={() => setDeleteTarget(task.id)}><Trash2 size={12} />删除</button></div>
                {deleteTarget === task.id && <div className="employee-todo-delete-confirm"><TriangleAlert size={14} /><span>确定从我的待办列表删除「{task.title}」吗？管理端记录不会受到影响。</span><div><button type="button" onClick={() => setDeleteTarget('')}>取消</button><button type="button" className="is-danger" disabled={busyId === task.id} onClick={() => removeTask(task)}>{busyId === task.id ? <LoaderCircle size={12} className="login-spinner" /> : <Trash2 size={12} />}{busyId === task.id ? '正在删除' : '确认删除'}</button></div></div>}
                {completed ? (
                  <div className="employee-todo-completed"><CheckCircle2 size={14} /><span>{task.recipient.completionNote || '任务已完成，未填写补充说明'}</span></div>
                ) : (
                  <div className="employee-todo-form">
                    <textarea value={notes[task.id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [task.id]: event.target.value }))} placeholder="填写处理说明（选填）" maxLength={1000} />
                    <div className="employee-todo-upload-row"><label className="employee-todo-file-picker"><Paperclip size={13} />选择附件<input type="file" multiple hidden accept={ACCEPTED_FILES} onChange={(event) => addFiles(task.id, event)} /></label><span>支持 PDF、Office、Markdown、压缩包等，最多 5 个，单个不超过 20MB</span></div>
                    {taskAttachments.length > 0 && <div className="employee-todo-file-list">{taskAttachments.map((file, index) => <div key={`${file.name}-${index}`}><FileText size={13} /><span>{file.name}</span><small>{formatFileSize(file.size)}</small><button type="button" onClick={() => removeFile(task.id, index)} aria-label={`移除${file.name}`}><Trash2 size={12} /></button></div>)}</div>}
                    <div className="employee-todo-submit-row"><span>完成后管理端可查看处理说明和附件</span><button type="button" disabled={busyId === task.id || expired} onClick={() => complete(task)}>{busyId === task.id ? <LoaderCircle size={13} className="login-spinner" /> : <Send size={13} />}{busyId === task.id ? '正在提交' : expired ? '已截止' : '标记完成'}</button></div>
                  </div>
                )}
                {completed && task.recipient.attachments?.length > 0 && <div className="employee-todo-file-list is-completed">{task.recipient.attachments.map((file) => <div key={file.id}><FileText size={13} /><span>{file.name}</span><small>{formatFileSize(file.size)}</small><a href={`/api/portal/todo-tasks/${encodeURIComponent(task.id)}/attachments/${encodeURIComponent(file.id)}/download`} download={file.name}><Download size={12} />下载</a></div>)}</div>}
              </article>
            )
          })}
        </div>
        {error && status !== 'error' && <div className="employee-todo-inline-error"><TriangleAlert size={13} />{error}</div>}
        <footer><span>任务处理记录会保留在管理端</span><button type="button" onClick={onClose}>关闭</button></footer>
      </section>
    </div>
  )
}
