import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Copy, Forward, Languages, ListChecks, LoaderCircle, Search, Trash2, Undo2, X } from 'lucide-react'
import './chat-message-actions.css'

export const chatMessageText = (message) => message?.content || (message?.attachment ? `[附件] ${message.attachment.name}` : '')

export const isMessageRecallable = (message, mine) => Boolean(mine && message && !message.recalledAt && Date.now() - new Date(message.createdAt).getTime() <= 3 * 60 * 1000)

export async function copyChatMessage(message) {
  const value = chatMessageText(message)
  if (!value) throw new Error('这条消息没有可复制的内容')
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const input = document.createElement('textarea')
    input.value = value
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    input.remove()
  }
  return value
}

export function ChatMessageContextMenu({ menu, message, mine, onAction, onClose }) {
  useEffect(() => {
    const close = () => onClose?.()
    const onKeyDown = (event) => { if (event.key === 'Escape') close() }
    document.addEventListener('mousedown', close)
    document.addEventListener('contextmenu', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('contextmenu', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  if (!menu || !message) return null
  const recallable = isMessageRecallable(message, mine)
  const noContent = !chatMessageText(message)
  const left = Math.max(8, Math.min(Number(menu.x || 0), window.innerWidth - 190))
  const top = Math.max(8, Math.min(Number(menu.y || 0), window.innerHeight - 324))
  return (
    <div className="chat-message-context-menu" style={{ left, top }} role="menu" onMouseDown={(event) => event.stopPropagation()}>
      <header><span>消息操作</span><button type="button" onClick={onClose} aria-label="关闭消息操作"><X size={13} /></button></header>
      <button type="button" role="menuitem" disabled={noContent} onClick={() => onAction('copy', message)}><Copy size={14} /><span>复制消息</span></button>
      <button type="button" role="menuitem" onClick={() => onAction('find', message)}><Search size={14} /><span>查找消息</span></button>
      <button type="button" role="menuitem" onClick={() => onAction('multiSelect', message)}><ListChecks size={14} /><span>多选消息</span></button>
      <button type="button" role="menuitem" disabled={Boolean(message.recalledAt)} onClick={() => onAction('forward', message)}><Forward size={14} /><span>转发消息</span></button>
      <button type="button" role="menuitem" disabled={Boolean(message.recalledAt) || noContent} onClick={() => onAction('translate', message)}><Languages size={14} /><span>翻译消息</span></button>
      <div className="chat-message-context-divider" />
      <button type="button" role="menuitem" onClick={() => onAction('delete', message)} className="is-danger"><Trash2 size={14} /><span>删除消息</span></button>
      <button type="button" role="menuitem" disabled={!recallable} title={!mine ? '只能撤回自己发送的消息' : message.recalledAt ? '该消息已经撤回' : recallable ? '发送后 3 分钟内可撤回' : '消息发送超过 3 分钟，无法撤回'} onClick={() => onAction('recall', message)}><Undo2 size={14} /><span>撤回消息</span>{!recallable && <em>{mine ? '不可撤回' : '仅发送人'}</em>}</button>
    </div>
  )
}

export function ChatForwardDialog({ open, title = '转发消息', description = '', targets = [], loading = false, busy = false, onClose, onConfirm }) {
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState([])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelectedIds([])
  }, [open])

  const filteredTargets = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return targets
    return targets.filter((target) => [target.name, target.subtitle, target.departmentName, target.username, target.employeeNo].filter(Boolean).join(' ').toLowerCase().includes(keyword))
  }, [query, targets])

  const grouped = useMemo(() => {
    const groups = new Map()
    filteredTargets.forEach((target) => {
      const name = target.departmentName || '其他对象'
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(target)
    })
    return [...groups.entries()]
  }, [filteredTargets])

  if (!open) return null
  const toggle = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  return (
    <div className="chat-action-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose?.() }}>
      <section className="chat-forward-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-forward-title">
        <header><div><span><Forward size={18} /></span><div><strong id="chat-forward-title">{title}</strong><small>{description || '可多选转发对象'}</small></div></div><button type="button" onClick={onClose} disabled={busy} aria-label="关闭转发窗口"><X size={16} /></button></header>
        <div className="chat-forward-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索部门或员工" autoFocus /></div>
        <div className="chat-forward-summary"><span>已选择 <b>{selectedIds.length}</b> 个转发对象</span><button type="button" onClick={() => setSelectedIds(filteredTargets.map((target) => target.id))} disabled={!filteredTargets.length}>全选当前结果</button></div>
        <div className="chat-forward-target-list">
          {loading ? <div className="chat-forward-state"><LoaderCircle size={21} className="login-spinner" /><span>正在加载转发对象...</span></div> : !filteredTargets.length ? <div className="chat-forward-state"><Forward size={21} /><span>{targets.length ? '没有匹配的转发对象' : '暂无可转发的其他对象'}</span></div> : grouped.map(([groupName, items]) => (
            <section className="chat-forward-group" key={groupName}>
              <header><span>{groupName}</span><em>{items.length} 人</em></header>
              {items.map((target) => (
                <label className={`chat-forward-target${selectedIds.includes(target.id) ? ' is-selected' : ''}`} key={target.id}>
                  <input type="checkbox" checked={selectedIds.includes(target.id)} onChange={() => toggle(target.id)} />
                  <span className="chat-forward-check">{selectedIds.includes(target.id) && <Check size={12} />}</span>
                  <span className="chat-forward-avatar">{target.name?.slice(0, 1) || '员'}</span>
                  <span className="chat-forward-copy"><b>{target.name}</b><small>{target.subtitle || target.username || target.employeeNo || '可接收消息'}</small></span>
                </label>
              ))}
            </section>
          ))}
        </div>
        <footer><span>转发后会生成新的聊天消息，原消息不受影响。</span><div><button type="button" className="secondary" onClick={onClose} disabled={busy}>取消</button><button type="button" onClick={() => onConfirm([...selectedIds])} disabled={!selectedIds.length || busy}>{busy ? <LoaderCircle size={14} className="login-spinner" /> : <Forward size={14} />}{busy ? '转发中' : `确认转发${selectedIds.length ? `（${selectedIds.length}）` : ''}`}</button></div></footer>
      </section>
    </div>
  )
}

export function ChatTranslationDialog({ open, sourceText = '', result = null, loading = false, error = '', targetLanguage = 'en', onTargetLanguageChange, onClose, onRetry }) {
  if (!open) return null
  return (
    <div className="chat-action-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.() }}>
      <section className="chat-translation-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-translation-title">
        <header><div><span><Languages size={18} /></span><div><strong id="chat-translation-title">消息翻译</strong><small>原文不会修改，翻译结果仅用于当前查看</small></div></div><button type="button" onClick={onClose} aria-label="关闭翻译窗口"><X size={16} /></button></header>
        <div className="chat-translation-language"><span>翻译为</span><div><button type="button" className={targetLanguage === 'en' ? 'is-active' : ''} onClick={() => onTargetLanguageChange?.('en')}>英文</button><button type="button" className={targetLanguage === 'zh' ? 'is-active' : ''} onClick={() => onTargetLanguageChange?.('zh')}>中文</button></div></div>
        <div className="chat-translation-section"><header><span>原文</span></header><p>{sourceText || '没有可翻译的文本'}</p></div>
        <div className="chat-translation-section is-result"><header><span>翻译结果</span>{result?.engine && <em>{result.engine === 'ai' ? 'AI 翻译' : '基础词典'}</em>}</header>
          {loading ? <div className="chat-translation-loading"><LoaderCircle size={18} className="login-spinner" /><span>正在翻译...</span></div> : error ? <div className="chat-translation-error"><AlertTriangle size={16} /><span>{error}</span><button type="button" onClick={onRetry}>重试</button></div> : <p>{result?.translatedText || '暂无翻译结果'}</p>}
        </div>
        {result?.notice && <div className="chat-translation-notice">{result.notice}</div>}
        <footer><button type="button" className="secondary" onClick={onClose}>关闭</button></footer>
      </section>
    </div>
  )
}

const highlightSearchText = (text, keyword) => {
  const source = String(text || '')
  const index = source.toLowerCase().indexOf(String(keyword || '').toLowerCase())
  if (index < 0) return source
  return <>{source.slice(0, index)}<mark>{source.slice(index, index + keyword.length)}</mark>{source.slice(index + keyword.length)}</>
}

export function ChatSearchDialog({ open, messages = [], initialQuery = '', onClose, onLocate }) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (open) setQuery(initialQuery || '')
  }, [open, initialQuery])

  const normalized = query.trim().toLowerCase()
  const results = useMemo(() => {
    if (!normalized) return []
    return messages
      .filter((message) => [message.content, message.senderName, message.attachment?.name, message.recalledAt ? '消息已撤回' : '', message.forwardedFromId ? '转发消息' : ''].filter(Boolean).join(' ').toLowerCase().includes(normalized))
      .slice()
      .reverse()
  }, [messages, normalized])

  if (!open) return null
  return (
    <div className="chat-action-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.() }}>
      <section className="chat-search-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-search-title">
        <header><div><span><Search size={18} /></span><div><strong id="chat-search-title">查找聊天记录</strong><small>只搜索当前会话中已有的历史消息</small></div></div><button type="button" onClick={onClose} aria-label="关闭查找窗口"><X size={16} /></button></header>
        <label className="chat-search-dialog-input"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入聊天记录中已有的字词" autoFocus />{query && <button type="button" onClick={() => setQuery('')} aria-label="清空查找内容"><X size={12} /></button>}</label>
        <div className="chat-search-dialog-summary"><span>{normalized ? `找到 ${results.length} 条历史记录` : '输入关键词后显示匹配历史消息'}</span><em>仅当前会话</em></div>
        <div className="chat-search-result-list">
          {!normalized ? <div className="chat-search-state"><Search size={23} /><strong>输入字词开始查找</strong><span>不会查询其他会话，也不会显示聊天记录中不存在的内容</span></div> : results.length === 0 ? <div className="chat-search-state"><Search size={23} /><strong>没有找到匹配记录</strong><span>换一个历史记录中出现过的词试试</span></div> : results.map((message) => (
            <button type="button" className="chat-search-result" key={message.id} onClick={() => onLocate?.(message)}>
              <span className="chat-search-result-avatar">{message.senderType === 'employee' ? (message.employeeName || '员').slice(0, 1) : '管'}</span>
              <span className="chat-search-result-copy"><b>{message.senderName}</b><small>{new Date(message.createdAt).toLocaleString('zh-CN', { hour12: false })}</small><p>{message.recalledAt ? '消息已撤回' : highlightSearchText(chatMessageText(message), query.trim())}</p></span>
              <span className="chat-search-result-open">定位</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

export function ChatDeleteConfirmDialog({ open, count = 0, busy = false, onClose, onConfirm }) {
  if (!open) return null
  return (
    <div className="chat-action-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose?.() }}>
      <section className="chat-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-delete-title">
        <header><span><AlertTriangle size={19} /></span><div><strong id="chat-delete-title">删除消息</strong><small>删除只影响当前账号的聊天记录</small></div></header>
        <p>确定删除选中的 <b>{count}</b> 条消息吗？对方仍保留自己的聊天记录，管理员仍可通过沟通日志审计。</p>
        <footer><button type="button" className="secondary" onClick={onClose} disabled={busy}>取消</button><button type="button" className="danger" onClick={onConfirm} disabled={busy}>{busy ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{busy ? '删除中' : '确认删除'}</button></footer>
      </section>
    </div>
  )
}
