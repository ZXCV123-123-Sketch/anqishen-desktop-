import { useEffect, useRef, useState } from 'react'
import { Building2, CheckSquare, Clock3, Forward, LoaderCircle, MessageCircle, Paperclip, RefreshCw, Search, Send, ShieldCheck, Trash2, Undo2, Wifi, WifiOff, X } from 'lucide-react'
import { deleteAdminCommunicationMessages, fetchCommunicationForwardTargets, fetchCommunicationMessages, forwardAdminCommunicationMessages, recallAdminCommunicationMessage, translateAdminCommunicationMessage, uploadAdminChatAttachment } from './api'
import ChatAttachmentContent, { MAX_CHAT_ATTACHMENT_BYTES, formatFileSize, readFileAsBase64 } from './ChatAttachmentContent'
import { ChatDeleteConfirmDialog, ChatForwardDialog, ChatMessageContextMenu, ChatSearchDialog, ChatTranslationDialog, chatMessageText, copyChatMessage } from './ChatMessageActions'
import { playNotificationSound } from './notificationSound'
import './application-control.css'
import './realtime-chat.css'

const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
const preferredTranslationLanguage = (text) => /[\u4e00-\u9fff]/.test(text || '') ? 'en' : 'zh'

export default function RealTimeChatPage({ target = null, selectedKind = null, selectedName = '' }) {
  const [messages, setMessages] = useState([])
  const [employee, setEmployee] = useState(null)
  const [status, setStatus] = useState('idle')
  const [connection, setConnection] = useState('offline')
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [attachmentSending, setAttachmentSending] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [searchDialog, setSearchDialog] = useState({ open: false, initialQuery: '' })
  const [locatedMessageId, setLocatedMessageId] = useState('')
  const [contextMenu, setContextMenu] = useState(null)
  const [deleteDialog, setDeleteDialog] = useState({ open: false, ids: [], busy: false })
  const [forwardDialog, setForwardDialog] = useState({ open: false, messageIds: [], targets: [], loading: false, busy: false })
  const [translation, setTranslation] = useState({ open: false, message: null, targetLanguage: 'en', loading: false, result: null, error: '' })
  const [notice, setNotice] = useState('')
  const socketRef = useRef(null)
  const listRef = useRef(null)
  const fileInputRef = useRef(null)

  useEffect(() => {
    setSelectionMode(false)
    setSelectedIds([])
    setSearchDialog({ open: false, initialQuery: '' })
    setLocatedMessageId('')
    setContextMenu(null)
    setDeleteDialog({ open: false, ids: [], busy: false })
    setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })
    setTranslation({ open: false, message: null, targetLanguage: 'en', loading: false, result: null, error: '' })
  }, [target?.id])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!target?.id) {
      setMessages([])
      setEmployee(null)
      setStatus('idle')
      return undefined
    }
    let cancelled = false
    setEmployee(null)
    setMessages([])
    setStatus('loading')
    setError('')
    fetchCommunicationMessages(target.id, 300)
      .then((result) => {
        if (cancelled) return
        setEmployee(result.employee)
        setMessages(result.messages || [])
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '聊天记录加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [target?.id])

  useEffect(() => {
    if (!target?.id) {
      socketRef.current?.close()
      socketRef.current = null
      setConnection('offline')
      return undefined
    }
    let stopped = false
    let retryTimer = null
    const connect = () => {
      if (stopped) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = new WebSocket(`${protocol}//${window.location.host}/admin-chat-ws?employeeId=${encodeURIComponent(target.id)}`)
      socketRef.current = socket
      setConnection('connecting')
      socket.onopen = () => setConnection('online')
      socket.onmessage = (event) => {
        let payload = null
        try { payload = JSON.parse(event.data) } catch {}
        if (payload?.type === 'chat-ready') {
          setConnection('online')
          socket.send(JSON.stringify({ type: 'chat-read' }))
          return
        }
        if (payload?.type === 'chat-error') {
          setError(payload.message || '消息发送失败')
          return
        }
        if (payload?.type === 'chat-read' && payload.readerType === 'employee') {
          setMessages((current) => current.map((item) => item.senderType === 'admin' && !item.employeeReadAt ? { ...item, employeeReadAt: payload.readAt } : item))
          return
        }
        if (payload?.type === 'chat-message-updated' && payload.message) {
          setMessages((current) => current.map((item) => item.id === payload.message.id ? payload.message : item))
          return
        }
        if (payload?.type === 'chat-messages-deleted' && payload.audience === 'admin') {
          const deleted = new Set(payload.messageIds || [])
          setMessages((current) => current.filter((item) => !deleted.has(item.id)))
          setSelectedIds((current) => current.filter((id) => !deleted.has(id)))
          return
        }
        if (payload?.type === 'chat-message' && payload.message) {
          setMessages((current) => current.some((item) => item.id === payload.message.id) ? current : [...current, payload.message])
          if (payload.message.senderType === 'employee') {
            playNotificationSound(payload.message.attachment ? 'file' : 'message')
            socket.send(JSON.stringify({ type: 'chat-read' }))
          }
          setError('')
        }
      }
      socket.onerror = () => setConnection('offline')
      socket.onclose = () => {
        if (stopped) return
        setConnection('offline')
        retryTimer = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      stopped = true
      if (retryTimer) window.clearTimeout(retryTimer)
      socketRef.current?.close()
      socketRef.current = null
    }
  }, [target?.id])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages])

  useEffect(() => {
    if (!locatedMessageId) return undefined
    const timer = window.setTimeout(() => setLocatedMessageId(''), 2200)
    return () => window.clearTimeout(timer)
  }, [locatedMessageId])

  const selectedSet = new Set(selectedIds)
  const selectedCount = selectedIds.length
  const allSelected = messages.length > 0 && messages.every((message) => selectedSet.has(message.id))

  const toggleSelection = (messageId) => {
    setSelectedIds((current) => current.includes(messageId) ? current.filter((id) => id !== messageId) : [...current, messageId])
  }
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : messages.map((message) => message.id))
  }
  const leaveSelectionMode = () => {
    setSelectionMode(false)
    setSelectedIds([])
  }

  const refreshMessages = () => {
    if (!target?.id) return
    fetchCommunicationMessages(target.id, 300).then((result) => {
      setMessages(result.messages || [])
      setEmployee(result.employee)
      setError('')
      setNotice('聊天记录已刷新')
    }).catch((loadError) => setError(loadError.message))
  }

  const sendMessage = () => {
    const content = text.trim()
    if (!content) return
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError('实时沟通连接已断开，请等待重新连接')
      return
    }
    socket.send(JSON.stringify({ type: 'chat-send', content }))
    setText('')
    setError('')
  }

  const sendAttachment = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !target?.id) return
    if (file.size > MAX_CHAT_ATTACHMENT_BYTES) {
      setError(`单个文件不能超过 ${formatFileSize(MAX_CHAT_ATTACHMENT_BYTES)}`)
      return
    }
    setAttachmentSending(true)
    setError('')
    try {
      const contentBase64 = await readFileAsBase64(file)
      const message = await uploadAdminChatAttachment(target.id, { fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64, content: text.trim() })
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message])
      setText('')
    } catch (uploadError) {
      setError(uploadError.message || '附件发送失败')
    } finally {
      setAttachmentSending(false)
    }
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage()
    }
  }

  const openSearch = (message = null) => {
    setSearchDialog({ open: true, initialQuery: message ? chatMessageText(message).slice(0, 80) : '' })
  }

  const locateMessage = (message) => {
    setSearchDialog({ open: false, initialQuery: '' })
    setLocatedMessageId(message.id)
    window.setTimeout(() => {
      document.querySelector(`[data-message-id="${CSS.escape(message.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 0)
  }

  const openForward = async (messageIds) => {
    const ids = [...new Set(messageIds)].filter((id) => {
      const source = messages.find((item) => item.id === id)
      return Boolean(source && !source.recalledAt)
    })
    if (!ids.length) {
      setError('已撤回的消息不能转发')
      return
    }
    setForwardDialog({ open: true, messageIds: ids, targets: [], loading: true, busy: false })
    try {
      const targets = await fetchCommunicationForwardTargets()
      setForwardDialog((current) => ({ ...current, targets: targets.filter((targetItem) => targetItem.id !== target?.id), loading: false }))
    } catch (loadError) {
      setForwardDialog((current) => ({ ...current, loading: false }))
      setError(loadError.message || '转发对象加载失败')
    }
  }

  const confirmForward = async (employeeIds) => {
    if (!target?.id || !forwardDialog.messageIds.length || !employeeIds.length) return
    setForwardDialog((current) => ({ ...current, busy: true }))
    try {
      const result = await forwardAdminCommunicationMessages(target.id, forwardDialog.messageIds, employeeIds)
      setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })
      leaveSelectionMode()
      setNotice(`已转发 ${result.count} 条消息给 ${result.recipientCount} 个接收对象`)
    } catch (forwardError) {
      setError(forwardError.message || '消息转发失败')
      setForwardDialog((current) => ({ ...current, busy: false }))
    }
  }

  const runTranslation = async (message, targetLanguage) => {
    if (!target?.id || !message?.id) return
    setTranslation((current) => ({ ...current, targetLanguage, loading: true, result: null, error: '' }))
    try {
      const result = await translateAdminCommunicationMessage(target.id, message.id, targetLanguage)
      setTranslation((current) => ({ ...current, loading: false, result, error: '' }))
    } catch (translationError) {
      setTranslation((current) => ({ ...current, loading: false, result: null, error: translationError.message || '消息翻译失败' }))
    }
  }

  const openTranslation = (message) => {
    const sourceText = chatMessageText(message)
    const targetLanguage = preferredTranslationLanguage(sourceText)
    setTranslation({ open: true, message, targetLanguage, loading: true, result: null, error: '' })
    runTranslation(message, targetLanguage)
  }

  const confirmDelete = async () => {
    if (!target?.id || !deleteDialog.ids.length) return
    setDeleteDialog((current) => ({ ...current, busy: true }))
    try {
      const result = await deleteAdminCommunicationMessages(target.id, deleteDialog.ids)
      const deleted = new Set(result.deletedIds || [])
      setMessages((current) => current.filter((message) => !deleted.has(message.id)))
      setSelectedIds((current) => current.filter((id) => !deleted.has(id)))
      setDeleteDialog({ open: false, ids: [], busy: false })
      if (selectedCount === deleteDialog.ids.length) leaveSelectionMode()
      setNotice(`已删除当前账号中的 ${result.count ?? deleted.size} 条消息`)
    } catch (deleteError) {
      setError(deleteError.message || '消息删除失败')
      setDeleteDialog((current) => ({ ...current, busy: false }))
    }
  }

  const handleMessageAction = async (action, message) => {
    setContextMenu(null)
    if (action === 'copy') {
      try {
        await copyChatMessage(message)
        setNotice('消息内容已复制')
      } catch (copyError) {
        setError(copyError.message || '复制失败')
      }
      return
    }
    if (action === 'find') return openSearch(message)
    if (action === 'multiSelect') {
      setSelectionMode(true)
      setSelectedIds([message.id])
      return
    }
    if (action === 'forward') return openForward([message.id])
    if (action === 'translate') return openTranslation(message)
    if (action === 'delete') {
      setDeleteDialog({ open: true, ids: [message.id], busy: false })
      return
    }
    if (action === 'recall') {
      try {
        const updated = await recallAdminCommunicationMessage(target.id, message.id)
        setMessages((current) => current.map((item) => item.id === updated.id ? updated : item))
        setNotice('消息已撤回，双方都会看到撤回提示')
      } catch (recallError) {
        setError(recallError.message || '消息撤回失败')
      }
    }
  }

  return (
    <section className="application-control-page realtime-chat-page">
      <header className="app-control-head realtime-chat-head">
        <div><span><MessageCircle size={19} /></span><div><h2>实时沟通</h2><p>{target ? `${employee?.name || target.name} · 与管理端实时在线沟通` : selectedKind === 'employee' || selectedKind === 'device' ? `${selectedName || '当前节点'} 是电脑设备，不是员工账号` : '请先在左侧选择员工'}</p></div></div>
        <div className="realtime-chat-head-actions">
          <span className={`realtime-chat-connection is-${connection}`}>{connection === 'online' ? <Wifi size={13} /> : connection === 'connecting' ? <LoaderCircle size={13} className="login-spinner" /> : <WifiOff size={13} />}{connection === 'online' ? '实时连接正常' : connection === 'connecting' ? '正在连接' : '连接已断开'}</span>
          <button type="button" className="secondary" onClick={refreshMessages} disabled={!target}><RefreshCw size={14} />刷新记录</button>
        </div>
      </header>
      {!target ? <div className="app-control-empty"><MessageCircle size={26} /><strong>{selectedKind === 'employee' || selectedKind === 'device' ? '当前选择的是电脑设备' : '请选择一名员工'}</strong><span>{selectedKind === 'employee' || selectedKind === 'device' ? '该节点不是员工账号。请在“系统管理 → 账户管理”中为员工创建账号后再发起实时沟通。' : '选择员工账号后即可发送即时消息，消息会保存到沟通日志。'}</span></div> : (
        <div className="realtime-chat-layout">
          <aside className="realtime-chat-profile">
            <span className="realtime-chat-avatar">{(employee?.name || target.name || '员').slice(0, 1)}</span>
            <strong>{employee?.name || target.name}</strong>
            <small>{employee?.departmentName || target.departmentName || '未分组'}</small>
            <em className={target.online ? 'is-online' : 'is-offline'}><i />{target.online ? '员工在线' : '员工当前离线'}</em>
            <div><span><Building2 size={14} />所属部门</span><b>{employee?.departmentName || target.departmentName || '未分组'}</b></div>
            <div><span><ShieldCheck size={14} />消息保存</span><b>沟通日志留痕</b></div>
            <div><span><Clock3 size={14} />当前时间</span><b>{formatTime(new Date().toISOString())}</b></div>
            <p>右键消息可复制、查找、转发、翻译、删除，并可在发送后 3 分钟内撤回。删除只影响当前账号的聊天记录，沟通日志仍会保留审计信息。</p>
          </aside>
          <div className="realtime-chat-conversation">
            {!selectionMode && <div className="realtime-chat-toolbar is-compact"><button type="button" onClick={() => openSearch()}><Search size={13} />查找消息</button><span>右键消息可多选、转发或删除</span></div>}
            <div className="realtime-chat-message-list" ref={listRef}>
              {status === 'loading' ? <div className="realtime-chat-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载聊天记录...</strong></div> : status === 'error' ? <div className="realtime-chat-state is-error"><WifiOff size={24} /><strong>{error}</strong></div> : messages.length === 0 ? <div className="realtime-chat-state"><MessageCircle size={26} /><strong>还没有沟通记录</strong><span>发送第一条消息开始沟通</span></div> : messages.map((message) => {
                const mine = message.senderType === 'admin'
                const selected = selectedSet.has(message.id)
                return (
                  <div className={`realtime-chat-message ${mine ? 'is-mine' : 'is-theirs'}${selected ? ' is-selected' : ''}${message.recalledAt ? ' is-recalled' : ''}${locatedMessageId === message.id ? ' is-located' : ''}`} key={message.id} data-message-id={message.id} title="右键查看消息操作" onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenu({ x: event.clientX, y: event.clientY, message }) }} onClick={() => { if (selectionMode) toggleSelection(message.id) }}>
                    {selectionMode && <label className="realtime-chat-message-check" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selected} onChange={() => toggleSelection(message.id)} /><span>{selected && <CheckSquare size={11} />}</span></label>}
                    <span className="realtime-chat-message-avatar">{mine ? '管' : (employee?.name || target.name || '员').slice(0, 1)}</span>
                    <div>
                      {message.forwardedFromId && !message.recalledAt && <span className="realtime-chat-forwarded"><Forward size={10} />转发消息</span>}
                      {message.recalledAt ? <div className="realtime-chat-recalled"><Undo2 size={13} /><span>{mine ? '你撤回了一条消息' : `${message.senderName} 撤回了一条消息`}</span></div> : <>{message.content && <div className="realtime-chat-bubble">{message.content}</div>}{message.attachment && <ChatAttachmentContent message={message} downloadUrl={`/api/admin/communication/${encodeURIComponent(message.id)}/attachment`} />}</>}
                      <small>{message.senderName} · {formatClock(message.createdAt)}{message.recalledAt ? ' · 已撤回' : mine ? ` · ${message.employeeReadAt ? '已读' : '未读'}` : ''}</small>
                    </div>
                  </div>
                )
              })}
            </div>
            {error && status !== 'error' && <div className="realtime-chat-inline-error">{error}</div>}
            {selectionMode ? <div className="realtime-chat-selection-bar"><div><button type="button" className="realtime-chat-selection-close" onClick={leaveSelectionMode} aria-label="退出多选"><X size={14} /></button><span>已选择 <b>{selectedCount}</b> 条消息</span></div><div><button type="button" onClick={toggleSelectAll} disabled={!messages.length}><CheckSquare size={13} />{allSelected ? '取消全选' : '全选'}</button><button type="button" onClick={() => openForward(selectedIds)} disabled={!selectedCount}><Forward size={13} />转发</button><button type="button" className="is-danger" onClick={() => setDeleteDialog({ open: true, ids: selectedIds, busy: false })} disabled={!selectedCount}><Trash2 size={13} />删除</button></div></div> : <div className="realtime-chat-composer"><textarea value={text} onChange={(event) => setText(event.target.value)} onKeyDown={handleKeyDown} placeholder="输入消息，Enter 发送，Shift + Enter 换行" maxLength={2000} disabled={connection !== 'online'} /><div className="realtime-chat-composer-actions"><span>{text.length} / 2000 · 右键消息查看更多操作</span><div><input ref={fileInputRef} type="file" hidden onChange={sendAttachment} /><button type="button" className="realtime-chat-attach" onClick={() => fileInputRef.current?.click()} disabled={connection !== 'online' || attachmentSending}>{attachmentSending ? <LoaderCircle size={15} className="login-spinner" /> : <Paperclip size={15} />}{attachmentSending ? '上传中' : '图片/文件'}</button><button type="button" onClick={sendMessage} disabled={connection !== 'online' || !text.trim()}><Send size={15} />发送</button></div></div></div>}
          </div>
        </div>
      )}
      <ChatMessageContextMenu menu={contextMenu} message={contextMenu?.message} mine={contextMenu?.message?.senderType === 'admin'} onAction={handleMessageAction} onClose={() => setContextMenu(null)} />
      <ChatSearchDialog open={searchDialog.open} messages={messages} initialQuery={searchDialog.initialQuery} onClose={() => setSearchDialog({ open: false, initialQuery: '' })} onLocate={locateMessage} />
      <ChatForwardDialog open={forwardDialog.open} title="转发消息" description={`将 ${forwardDialog.messageIds.length} 条消息转发给其他员工`} targets={forwardDialog.targets} loading={forwardDialog.loading} busy={forwardDialog.busy} onClose={() => setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })} onConfirm={confirmForward} />
      <ChatTranslationDialog open={translation.open} sourceText={translation.message ? chatMessageText(translation.message) : ''} result={translation.result} loading={translation.loading} error={translation.error} targetLanguage={translation.targetLanguage} onTargetLanguageChange={(language) => translation.message && runTranslation(translation.message, language)} onRetry={() => translation.message && runTranslation(translation.message, translation.targetLanguage)} onClose={() => setTranslation({ open: false, message: null, targetLanguage: 'en', loading: false, result: null, error: '' })} />
      <ChatDeleteConfirmDialog open={deleteDialog.open} count={deleteDialog.ids.length} busy={deleteDialog.busy} onConfirm={confirmDelete} onClose={() => setDeleteDialog({ open: false, ids: [], busy: false })} />
      {notice && <div className="chat-action-toast">{notice}</div>}
    </section>
  )
}
