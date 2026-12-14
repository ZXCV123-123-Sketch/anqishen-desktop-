import { useEffect, useRef, useState } from 'react'
import { CheckSquare, Forward, LoaderCircle, MessageCircle, Paperclip, RefreshCw, Search, Send, ShieldCheck, Trash2, Undo2, Wifi, WifiOff, X } from 'lucide-react'
import { deletePortalCommunicationMessages, fetchPortalCommunicationConversations, fetchPortalCommunicationMessages, forwardPortalCommunicationMessages, markPortalConversationRead, recallPortalCommunicationMessage, translatePortalCommunicationMessage, uploadPortalChatAttachment } from './api'
import ChatAttachmentContent, { MAX_CHAT_ATTACHMENT_BYTES, formatFileSize, readFileAsBase64 } from './ChatAttachmentContent'
import { ChatDeleteConfirmDialog, ChatForwardDialog, ChatMessageContextMenu, ChatSearchDialog, ChatTranslationDialog, chatMessageText, copyChatMessage } from './ChatMessageActions'
import { playNotificationSound } from './notificationSound'
import './employee-chat.css'

const formatTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
const totalUnread = (items) => items.reduce((total, item) => total + Number(item.unreadCount || 0), 0)
const preferredTranslationLanguage = (text) => /[\u4e00-\u9fff]/.test(text || '') ? 'en' : 'zh'

export default function EmployeeChatModal({ open, onClose, onUnreadChange, onFileReceived, onNotificationReceived, onInformationCollectionReceived, onQuestionnaireReceived, onTodoReceived }) {
  const [conversations, setConversations] = useState([])
  const [selectedAdminId, setSelectedAdminId] = useState('')
  const [messages, setMessages] = useState([])
  const [status, setStatus] = useState('loading')
  const [connection, setConnection] = useState('connecting')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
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
  const openRef = useRef(open)
  const selectedAdminRef = useRef(selectedAdminId)
  const conversationsRef = useRef(conversations)

  useEffect(() => { openRef.current = open }, [open])
  useEffect(() => { selectedAdminRef.current = selectedAdminId }, [selectedAdminId])
  useEffect(() => { conversationsRef.current = conversations }, [conversations])
  useEffect(() => {
    setSelectionMode(false)
    setSelectedIds([])
    setSearchDialog({ open: false, initialQuery: '' })
    setLocatedMessageId('')
    setContextMenu(null)
    setDeleteDialog({ open: false, ids: [], busy: false })
    setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })
    setTranslation({ open: false, message: null, targetLanguage: 'en', loading: false, result: null, error: '' })
  }, [selectedAdminId])
  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const updateUnread = (next) => {
    setConversations(next)
    conversationsRef.current = next
    onUnreadChange?.(totalUnread(next))
  }

  const markConversationRead = async (adminUserId) => {
    if (!adminUserId) return
    const timestamp = new Date().toISOString()
    const next = conversationsRef.current.map((item) => item.adminUserId === adminUserId ? { ...item, unreadCount: 0 } : item)
    updateUnread(next)
    setMessages((current) => current.map((message) => message.senderType === 'admin' && !message.employeeReadAt ? { ...message, employeeReadAt: timestamp } : message))
    try { await markPortalConversationRead(adminUserId) } catch {}
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'chat-read', adminUserId }))
  }

  const loadConversations = async (preferredAdminId = '') => {
    try {
      const items = await fetchPortalCommunicationConversations()
      updateUnread(items)
      const nextAdminId = preferredAdminId || selectedAdminRef.current || items[0]?.adminUserId || ''
      setSelectedAdminId(nextAdminId)
      setStatus(items.length ? 'success' : 'empty')
    } catch (loadError) {
      setError(loadError.message || '沟通会话加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { loadConversations() }, [])

  useEffect(() => {
    if (!selectedAdminId) {
      setMessages([])
      return undefined
    }
    let cancelled = false
    fetchPortalCommunicationMessages(selectedAdminId, 300)
      .then((items) => {
        if (cancelled) return
        setMessages(items || [])
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '聊天记录加载失败')
      })
    if (openRef.current) markConversationRead(selectedAdminId)
    return () => { cancelled = true }
  }, [selectedAdminId])

  useEffect(() => {
    if (open && selectedAdminId) {
      markConversationRead(selectedAdminId)
      window.setTimeout(() => {
        const list = listRef.current
        if (list) list.scrollTop = list.scrollHeight
      }, 0)
    }
  }, [open, selectedAdminId])

  useEffect(() => {
    let stopped = false
    let retryTimer = null
    const connect = () => {
      if (stopped) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = new WebSocket(`${protocol}//${window.location.host}/portal-chat-ws`)
      socketRef.current = socket
      setConnection('connecting')
      socket.onopen = () => setConnection('online')
      socket.onmessage = (event) => {
        let payload = null
        try { payload = JSON.parse(event.data) } catch {}
        if (payload?.type === 'chat-ready') {
          setConnection('online')
          if (openRef.current && selectedAdminRef.current) socket.send(JSON.stringify({ type: 'chat-read', adminUserId: selectedAdminRef.current }))
          return
        }
        if (payload?.type === 'chat-error') {
          setError(payload.message || '消息发送失败')
          return
        }
        if (payload?.type === 'file-received') {
          playNotificationSound('file')
          onFileReceived?.()
          return
        }
        if (payload?.type === 'notification-received') {
          playNotificationSound('notification')
          onNotificationReceived?.()
          return
        }
        if (payload?.type === 'notification-revoked') {
          onNotificationReceived?.()
          return
        }
        if (payload?.type === 'information-collection-received') {
          playNotificationSound('notification')
          onInformationCollectionReceived?.()
          return
        }
        if (payload?.type === 'questionnaire-received') {
          playNotificationSound('notification')
          onQuestionnaireReceived?.()
          return
        }
        if (payload?.type === 'todo-task-received') {
          playNotificationSound('notification')
          onTodoReceived?.()
          return
        }
        if (payload?.type === 'chat-read' && payload.readerType === 'admin') {
          setMessages((current) => current.map((message) => message.senderType === 'employee' && !message.adminReadAt ? { ...message, adminReadAt: payload.readAt } : message))
          return
        }
        if (payload?.type === 'chat-message-updated' && payload.message) {
          if (payload.message.conversationAdminId === selectedAdminRef.current) {
            setMessages((current) => current.map((item) => item.id === payload.message.id ? payload.message : item))
          }
          return
        }
        if (payload?.type === 'chat-messages-deleted' && payload.audience === 'employee') {
          if (payload.conversationAdminId === selectedAdminRef.current) {
            const deleted = new Set(payload.messageIds || [])
            setMessages((current) => current.filter((item) => !deleted.has(item.id)))
            setSelectedIds((current) => current.filter((id) => !deleted.has(id)))
          }
          return
        }
        if (payload?.type === 'chat-message' && payload.message) {
          const incoming = payload.message
          const adminId = incoming.conversationAdminId || incoming.senderUserId
          const autoSelect = Boolean(openRef.current && !selectedAdminRef.current)
          const isSelected = adminId === selectedAdminRef.current || autoSelect
          if (autoSelect) {
            selectedAdminRef.current = adminId
            setSelectedAdminId(adminId)
          }
          const shouldIncrementUnread = incoming.senderType === 'admin' && (!openRef.current || !isSelected)
          const currentConversations = conversationsRef.current
          const existing = currentConversations.find((item) => item.adminUserId === adminId)
          const nextItem = existing ? {
            ...existing,
            adminName: incoming.conversationAdminName || incoming.senderName || existing.adminName,
            lastMessage: incoming.recalledAt ? '消息已撤回' : incoming.attachment ? `[附件] ${incoming.attachment.name}` : incoming.content,
            lastSenderType: incoming.senderType,
            updatedAt: incoming.createdAt,
            unreadCount: Number(existing.unreadCount || 0) + (shouldIncrementUnread ? 1 : 0),
          } : {
            adminUserId: adminId,
            adminName: incoming.conversationAdminName || incoming.senderName || '管理员',
            lastMessage: incoming.recalledAt ? '消息已撤回' : incoming.attachment ? `[附件] ${incoming.attachment.name}` : incoming.content,
            lastSenderType: incoming.senderType,
            updatedAt: incoming.createdAt,
            unreadCount: incoming.senderType === 'admin' && !openRef.current ? 1 : 0,
          }
          const nextConversations = existing ? currentConversations.map((item) => item.adminUserId === adminId ? nextItem : item).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) : [nextItem, ...currentConversations]
          conversationsRef.current = nextConversations
          setConversations(nextConversations)
          onUnreadChange?.(totalUnread(nextConversations))
          if (isSelected) {
            setMessages((current) => current.some((item) => item.id === incoming.id) ? current : [...current, incoming])
            if (openRef.current && incoming.senderType === 'admin') markConversationRead(adminId)
          }
          setError('')
          if (incoming.senderType === 'admin') playNotificationSound(incoming.attachment ? 'file' : 'message')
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
  }, [onFileReceived, onInformationCollectionReceived, onNotificationReceived, onQuestionnaireReceived, onTodoReceived, onUnreadChange])

  useEffect(() => {
    if (!open) return
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, open])

  useEffect(() => {
    if (!locatedMessageId) return undefined
    const timer = window.setTimeout(() => setLocatedMessageId(''), 2200)
    return () => window.clearTimeout(timer)
  }, [locatedMessageId])

  const selectConversation = (adminUserId) => {
    setSelectedAdminId(adminUserId)
    markConversationRead(adminUserId)
  }

  const sendMessage = () => {
    const content = text.trim()
    if (!content || !selectedAdminId) return
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError('当前连接已断开，请稍后重试')
      return
    }
    socket.send(JSON.stringify({ type: 'chat-send', content, adminUserId: selectedAdminId }))
    setText('')
    setError('')
  }

  const sendAttachment = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !selectedAdminId) return
    if (file.size > MAX_CHAT_ATTACHMENT_BYTES) {
      setError(`单个文件不能超过 ${formatFileSize(MAX_CHAT_ATTACHMENT_BYTES)}`)
      return
    }
    setAttachmentSending(true)
    setError('')
    try {
      const contentBase64 = await readFileAsBase64(file)
      const message = await uploadPortalChatAttachment({ adminUserId: selectedAdminId, fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64, content: text.trim() })
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message])
      setText('')
    } catch (uploadError) {
      setError(uploadError.message || '附件发送失败')
    } finally {
      setAttachmentSending(false)
    }
  }

  const selectedSet = new Set(selectedIds)
  const selectedCount = selectedIds.length
  const allSelected = messages.length > 0 && messages.every((message) => selectedSet.has(message.id))

  const toggleSelection = (messageId) => setSelectedIds((current) => current.includes(messageId) ? current.filter((id) => id !== messageId) : [...current, messageId])
  const toggleSelectAll = () => setSelectedIds(allSelected ? [] : messages.map((message) => message.id))
  const leaveSelectionMode = () => { setSelectionMode(false); setSelectedIds([]) }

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

  const openForward = (messageIds) => {
    const ids = [...new Set(messageIds)].filter((id) => {
      const source = messages.find((item) => item.id === id)
      return Boolean(source && !source.recalledAt)
    })
    if (!ids.length) {
      setError('已撤回的消息不能转发')
      return
    }
    const targets = conversations.map((conversation) => ({
      id: conversation.adminUserId,
      name: conversation.adminName,
      subtitle: '管理员会话',
      departmentName: '管理员',
    })).filter((targetItem) => targetItem.id !== selectedAdminId)
    setForwardDialog({ open: true, messageIds: ids, targets, loading: false, busy: false })
  }

  const confirmForward = async (adminUserIds) => {
    if (!selectedAdminId || !forwardDialog.messageIds.length || !adminUserIds.length) return
    setForwardDialog((current) => ({ ...current, busy: true }))
    try {
      const result = await forwardPortalCommunicationMessages(selectedAdminId, forwardDialog.messageIds, adminUserIds)
      setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })
      leaveSelectionMode()
      setNotice(`已转发 ${result.count} 条消息给 ${result.recipientCount} 位管理员`)
      loadConversations(selectedAdminId)
    } catch (forwardError) {
      setError(forwardError.message || '消息转发失败')
      setForwardDialog((current) => ({ ...current, busy: false }))
    }
  }

  const runTranslation = async (message, targetLanguage) => {
    if (!selectedAdminId || !message?.id) return
    setTranslation((current) => ({ ...current, targetLanguage, loading: true, result: null, error: '' }))
    try {
      const result = await translatePortalCommunicationMessage(selectedAdminId, message.id, targetLanguage)
      setTranslation((current) => ({ ...current, loading: false, result, error: '' }))
    } catch (translationError) {
      setTranslation((current) => ({ ...current, loading: false, result: null, error: translationError.message || '消息翻译失败' }))
    }
  }

  const openTranslation = (message) => {
    const targetLanguage = preferredTranslationLanguage(chatMessageText(message))
    setTranslation({ open: true, message, targetLanguage, loading: true, result: null, error: '' })
    runTranslation(message, targetLanguage)
  }

  const confirmDelete = async () => {
    if (!selectedAdminId || !deleteDialog.ids.length) return
    setDeleteDialog((current) => ({ ...current, busy: true }))
    try {
      const result = await deletePortalCommunicationMessages(selectedAdminId, deleteDialog.ids)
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
      try { await copyChatMessage(message); setNotice('消息内容已复制') } catch (copyError) { setError(copyError.message || '复制失败') }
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
    if (action === 'delete') { setDeleteDialog({ open: true, ids: [message.id], busy: false }); return }
    if (action === 'recall') {
      try {
        const updated = await recallPortalCommunicationMessage(selectedAdminId, message.id)
        setMessages((current) => current.map((item) => item.id === updated.id ? updated : item))
        setNotice('消息已撤回，双方都会看到撤回提示')
      } catch (recallError) {
        setError(recallError.message || '消息撤回失败')
      }
    }
  }

  if (!open) return null
  const selectedConversation = conversations.find((item) => item.adminUserId === selectedAdminId)

  return (
    <div className="employee-chat-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-chat-modal" role="dialog" aria-modal="true" aria-labelledby="employee-chat-title">
        <header>
          <div><span><MessageCircle size={19} /></span><div><strong id="employee-chat-title">实时沟通</strong><small><ShieldCheck size={11} />右键消息可复制、查找、转发、翻译、删除和撤回</small></div></div>
          <div className="employee-chat-head-state">{connection === 'online' ? <Wifi size={13} /> : <WifiOff size={13} />}{connection === 'online' ? '在线' : connection === 'connecting' ? '连接中' : '已断开'}</div>
          <button type="button" className="employee-chat-close" onClick={onClose} aria-label="关闭实时沟通"><X size={17} /></button>
        </header>
        <div className="employee-chat-layout">
          <aside className="employee-chat-conversations">
            <header><strong>会话</strong><span>{conversations.length} 个管理员</span></header>
            <div className="employee-chat-conversation-list">
              {conversations.length === 0 ? <div className="employee-chat-conversation-empty">暂无沟通记录</div> : conversations.map((conversation) => (
                <button type="button" className={`employee-chat-conversation ${selectedAdminId === conversation.adminUserId ? 'is-active' : ''}`} key={conversation.adminUserId} onClick={() => selectConversation(conversation.adminUserId)}>
                  <span className="employee-chat-conversation-avatar">{(conversation.adminName || '管').slice(0, 1)}</span>
                  <span className="employee-chat-conversation-copy"><b>{conversation.adminName}</b><small>{conversation.lastMessage || '暂无消息'}</small></span>
                  {conversation.unreadCount > 0 && <em>{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</em>}
                </button>
              ))}
            </div>
          </aside>
          <section className="employee-chat-thread">
            <div className="employee-chat-thread-head"><strong>{selectedConversation?.adminName || '选择管理员会话'}</strong><small>{selectedConversation?.updatedAt ? formatTime(selectedConversation.updatedAt) : ''}</small></div>
            {!selectionMode && <div className="employee-chat-toolbar is-compact"><button type="button" onClick={() => openSearch()} disabled={!selectedAdminId}><Search size={12} />查找消息</button><button type="button" onClick={() => loadConversations(selectedAdminId)} disabled={!open}><RefreshCw size={12} />刷新</button><span>右键消息可多选</span></div>}
            <div className="employee-chat-messages" ref={listRef}>
              {status === 'loading' ? <div className="employee-chat-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载消息...</strong></div> : status === 'error' ? <div className="employee-chat-state is-error"><strong>{error}</strong></div> : !selectedAdminId ? <div className="employee-chat-state"><MessageCircle size={26} /><strong>暂无沟通会话</strong><span>管理员发送消息后会在这里生成独立会话</span></div> : messages.length === 0 ? <div className="employee-chat-state"><MessageCircle size={26} /><strong>暂无沟通消息</strong></div> : messages.map((message) => {
                const mine = message.senderType === 'employee'
                const selected = selectedSet.has(message.id)
                return (
                  <div className={`employee-chat-message ${mine ? 'is-mine' : 'is-theirs'}${selected ? ' is-selected' : ''}${message.recalledAt ? ' is-recalled' : ''}${locatedMessageId === message.id ? ' is-located' : ''}`} key={message.id} data-message-id={message.id} title="右键查看消息操作" onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenu({ x: event.clientX, y: event.clientY, message }) }} onClick={() => { if (selectionMode) toggleSelection(message.id) }}>
                    {selectionMode && <label className="employee-chat-message-check" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selected} onChange={() => toggleSelection(message.id)} /><span>{selected && <CheckSquare size={10} />}</span></label>}
                    <span className="employee-chat-avatar">{mine ? '我' : '管'}</span>
                    <div>
                      {message.forwardedFromId && !message.recalledAt && <span className="employee-chat-forwarded"><Forward size={10} />转发消息</span>}
                      {message.recalledAt ? <div className="employee-chat-recalled"><Undo2 size={12} /><span>{mine ? '你撤回了一条消息' : `${message.senderName} 撤回了一条消息`}</span></div> : <>{message.content && <div className="employee-chat-bubble">{message.content}</div>}{message.attachment && <ChatAttachmentContent message={message} downloadUrl={`/api/portal/communication/${encodeURIComponent(message.id)}/attachment`} />}</>}
                      <small>{message.senderName} · {formatTime(message.createdAt)}{message.recalledAt ? ' · 已撤回' : mine ? ` · ${message.adminReadAt ? '已读' : '未读'}` : ''}</small>
                    </div>
                  </div>
                )
              })}
            </div>
            {error && status !== 'error' && <div className="employee-chat-error">{error}</div>}
            {selectionMode ? <div className="employee-chat-selection-bar"><div><button type="button" className="employee-chat-selection-close" onClick={leaveSelectionMode} aria-label="退出多选"><X size={13} /></button><span>已选择 <b>{selectedCount}</b> 条消息</span></div><div><button type="button" onClick={toggleSelectAll} disabled={!messages.length}><CheckSquare size={12} />{allSelected ? '取消全选' : '全选'}</button><button type="button" onClick={() => openForward(selectedIds)} disabled={!selectedCount}><Forward size={12} />转发</button><button type="button" className="is-danger" onClick={() => setDeleteDialog({ open: true, ids: selectedIds, busy: false })} disabled={!selectedCount}><Trash2 size={12} />删除</button></div></div> : <div className="employee-chat-composer"><textarea value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage() } }} placeholder={selectedAdminId ? '输入回复，Enter 发送，Shift + Enter 换行' : '请先选择管理员会话'} maxLength={2000} disabled={connection !== 'online' || !selectedAdminId} /><div className="employee-chat-composer-actions"><span>{text.length} / 2000 · 右键消息查看更多操作</span><div><input ref={fileInputRef} type="file" hidden onChange={sendAttachment} /><button type="button" className="employee-chat-attach" onClick={() => fileInputRef.current?.click()} disabled={connection !== 'online' || attachmentSending || !selectedAdminId}>{attachmentSending ? <LoaderCircle size={14} className="login-spinner" /> : <Paperclip size={14} />}{attachmentSending ? '上传中' : '图片/文件'}</button><button type="button" onClick={sendMessage} disabled={connection !== 'online' || !text.trim() || !selectedAdminId}><Send size={14} />发送</button></div></div></div>}
          </section>
        </div>
      </section>
      <ChatMessageContextMenu menu={contextMenu} message={contextMenu?.message} mine={contextMenu?.message?.senderType === 'employee'} onAction={handleMessageAction} onClose={() => setContextMenu(null)} />
      <ChatSearchDialog open={searchDialog.open} messages={messages} initialQuery={searchDialog.initialQuery} onClose={() => setSearchDialog({ open: false, initialQuery: '' })} onLocate={locateMessage} />
      <ChatForwardDialog open={forwardDialog.open} title="转发消息" description={`将 ${forwardDialog.messageIds.length} 条消息转发给其他管理员会话`} targets={forwardDialog.targets} loading={forwardDialog.loading} busy={forwardDialog.busy} onClose={() => setForwardDialog({ open: false, messageIds: [], targets: [], loading: false, busy: false })} onConfirm={confirmForward} />
      <ChatTranslationDialog open={translation.open} sourceText={translation.message ? chatMessageText(translation.message) : ''} result={translation.result} loading={translation.loading} error={translation.error} targetLanguage={translation.targetLanguage} onTargetLanguageChange={(language) => translation.message && runTranslation(translation.message, language)} onRetry={() => translation.message && runTranslation(translation.message, translation.targetLanguage)} onClose={() => setTranslation({ open: false, message: null, targetLanguage: 'en', loading: false, result: null, error: '' })} />
      <ChatDeleteConfirmDialog open={deleteDialog.open} count={deleteDialog.ids.length} busy={deleteDialog.busy} onClose={() => setDeleteDialog({ open: false, ids: [], busy: false })} onConfirm={confirmDelete} />
      {notice && <div className="chat-action-toast">{notice}</div>}
    </div>
  )
}
