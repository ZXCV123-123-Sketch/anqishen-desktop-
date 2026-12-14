import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Bot, Clock3, Globe2, LoaderCircle, Mail, MessageCircle, Monitor, RefreshCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { deleteAiToolAuditEvents, deleteEmailAuditEvents, deleteImToolAuditEvents, deleteNetworkAccessEvents, deleteWebsiteVisitEvents, fetchAiToolAuditEvents, fetchEmailAuditEvents, fetchImToolAuditEvents, fetchNetworkAccessEvents, fetchNetworkSearchEvents, fetchWebsiteVisitEvents } from './api'
import { collectTerminalNodes } from './orgUtils'
import { aiToolInfoFromEvent } from './aiToolAudit'
import { emailInfoFromTitle } from './emailAudit'
import { imToolInfoFromEvent } from './imToolAudit'
import { domainFromTitle, searchInfoFromTitle } from './networkSearch'
import './application-control.css'
import './network-access.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatDuration = (seconds) => seconds >= 60 ? `${Math.round(seconds / 60)} 分钟` : `${seconds || 0} 秒`

export default function NetworkAccessPage({ scopeNode, mode = 'access', aiTool = '', aiPageName = '', imTool = '', imPageName = '' }) {
  const isSearch = mode === 'search'
  const isWebsite = mode === 'website'
  const isEmail = mode === 'email'
  const isAI = mode === 'ai' || mode === 'ai-tool'
  const isIM = mode === 'im-tool'
  const PageIcon = isEmail ? Mail : isAI ? Bot : isIM ? MessageCircle : Globe2
  const [data, setData] = useState({ items: [], total: 0, stats: { devices: 0, apps: 0, websites: 0, providers: 0, tools: 0, conversations: 0, last24Hours: 0 } })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const selectAllRef = useRef(null)
  const silentReloadRef = useRef(false)
  const scopeDevices = useMemo(() => collectTerminalNodes(scopeNode), [scopeNode])
  const scopeDeviceIds = useMemo(() => [...new Set(scopeDevices.map((device) => device.id).filter(Boolean))], [scopeDevices])
  const scopeIsCompany = !scopeNode || scopeNode.kind === 'company'
  const filterDeviceIds = showAll || scopeIsCompany ? null : scopeDeviceIds
  const filterKey = Array.isArray(filterDeviceIds) ? filterDeviceIds.join(',') : 'all'

  useEffect(() => { setShowAll(false) }, [scopeNode?.id])

  useEffect(() => {
    let active = true
    if (!silentReloadRef.current) setStatus('loading')
    silentReloadRef.current = false
    setError('')
    if (Array.isArray(filterDeviceIds) && !filterDeviceIds.length) {
      setData({ items: [], total: 0, stats: { devices: 0, apps: 0, websites: 0, providers: 0, tools: 0, conversations: 0, last24Hours: 0 } })
      setStatus('success')
      return () => { active = false }
    }
    const loader = isSearch ? fetchNetworkSearchEvents : isWebsite ? fetchWebsiteVisitEvents : isEmail ? fetchEmailAuditEvents : isAI ? fetchAiToolAuditEvents : isIM ? fetchImToolAuditEvents : fetchNetworkAccessEvents
    const loadData = isAI ? loader(300, keyword, filterDeviceIds, aiTool) : isIM ? loader(300, keyword, filterDeviceIds, imTool) : loader(300, keyword, filterDeviceIds)
    loadData.then((result) => {
      if (!active) return
      setData(result)
      setSelectedIds([])
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '网络访问数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [keyword, reloadKey, filterKey, mode, aiTool, imTool])

  useEffect(() => {
    if (!isIM) return undefined
    const timer = window.setInterval(() => setReloadKey((value) => value + 1), 15000)
    return () => window.clearInterval(timer)
  }, [isIM])

  const scopeName = showAll || scopeIsCompany ? '全部员工' : (scopeNode?.name || '当前范围')
  const scopeEmpty = Array.isArray(filterDeviceIds) && !filterDeviceIds.length
  const aiDisplayName = aiPageName || aiTool
  const imDisplayName = imPageName || imTool
  const pageTitle = isSearch ? '网络搜索' : isWebsite ? '浏览网站' : isEmail ? '电子邮件' : isAI ? (aiDisplayName || 'AI调用程序') : isIM ? imDisplayName : '网络访问'
  const pageDescription = isSearch ? '查看终端浏览器搜索关键词、搜索引擎和设备信息。' : isWebsite ? '查看终端访问过的网站域名、访问窗口和设备信息。' : isEmail ? '查看网页邮箱和邮件客户端的邮件活动记录。' : isAI ? `查看终端使用「${aiDisplayName || 'AI 工具'}」的活动记录。` : isIM ? `查看终端使用「${imDisplayName}」的会话窗口活动记录。` : '查看终端浏览器访问活动、访问窗口和设备信息。'
  const recordLabel = isSearch ? '搜索记录' : isWebsite ? '网站访问记录' : isEmail ? '电子邮件记录' : isAI ? (aiDisplayName ? `${aiDisplayName}记录` : 'AI调用记录') : isIM ? `${imDisplayName}聊天记录` : '网络访问记录'
  const searchEngineCount = data.items.length ? new Set(data.items.map((event) => searchInfoFromTitle(event.windowTitle).engine)).size : 0
  const allSelected = data.items.length > 0 && data.items.every((event) => selectedIds.includes(event.id))
  const toggleAll = () => setSelectedIds(allSelected ? [] : data.items.map((event) => event.id))
  const toggleOne = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const removeRecords = async (ids) => {
    if (!ids.length || !window.confirm(`确定删除选中的 ${ids.length} 条${recordLabel}吗？`)) return
    setDeleting(true)
    setNotice('')
    try {
      const result = isIM ? await deleteImToolAuditEvents(ids) : isAI ? await deleteAiToolAuditEvents(ids) : isEmail ? await deleteEmailAuditEvents(ids) : isWebsite ? await deleteWebsiteVisitEvents(ids) : await deleteNetworkAccessEvents(ids)
      const deleted = Number(result.deleted ?? ids.length)
      const removedIds = new Set(ids)
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000
      setData((current) => {
        const removedEvents = current.items.filter((event) => removedIds.has(event.id))
        const removedLast24Hours = removedEvents.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length
        const remainingItems = current.items.filter((event) => !removedIds.has(event.id))
        return {
          ...current,
          items: remainingItems,
          total: Math.max(0, current.total - deleted),
          stats: {
            ...current.stats,
            websites: isWebsite ? new Set(remainingItems.map((event) => event.domain || domainFromTitle(event.windowTitle)).filter(Boolean)).size : current.stats.websites,
            providers: isEmail ? new Set(remainingItems.map((event) => event.email?.provider || emailInfoFromTitle(event.windowTitle, event.appName).provider).filter(Boolean)).size : current.stats.providers,
            tools: isAI ? new Set(remainingItems.map((event) => event.ai?.tool || aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName).tool).filter(Boolean)).size : current.stats.tools,
            conversations: isIM ? new Set(remainingItems.map((event) => event.im?.conversationTitle || imToolInfoFromEvent(event.windowTitle, event.appName, event.processName).conversationTitle).filter(Boolean)).size : current.stats.conversations,
            last24Hours: Math.max(0, current.stats.last24Hours - removedLast24Hours),
          },
        }
      })
      setNotice(`已删除 ${deleted} 条${recordLabel}`)
      setSelectedIds([])
      silentReloadRef.current = true
      setReloadKey((value) => value + 1)
    } catch (removeError) {
      setNotice(removeError.message || `删除${recordLabel}失败`)
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedIds.length > 0 && !allSelected
  }, [selectedIds, allSelected])

  return (
    <section className="application-control-page network-access-page">
      <header className="app-control-head">
        <div><span><PageIcon size={19} /></span><div><h2>{pageTitle}</h2><p>{pageDescription}</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><PageIcon size={17} /></span><div><small>{recordLabel}</small><b>{data.total}</b></div></article>
        <article><span className="is-cyan"><Monitor size={17} /></span><div><small>终端数量</small><b>{data.stats.devices}</b></div></article>
        <article><span className="is-green"><ShieldCheck size={17} /></span><div><small>{isSearch ? '搜索引擎' : isWebsite ? '网站数量' : isEmail ? '邮箱类型' : isAI ? 'AI工具' : isIM ? '会话窗口' : '浏览器类型'}</small><b>{isSearch ? searchEngineCount : isWebsite ? data.stats.websites : isEmail ? data.stats.providers : isAI ? data.stats.tools : isIM ? data.stats.conversations : data.stats.apps}</b></div></article>
        <article><span className="is-red"><Clock3 size={17} /></span><div><small>最近24小时</small><b>{data.stats.last24Hours}</b></div></article>
      </div>
      <div className="network-access-toolbar"><label className="network-access-search"><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={isIM ? (imDisplayName ? `搜索${imDisplayName}会话、窗口标题或设备` : '搜索聊天应用、窗口标题或设备') : isAI ? (aiDisplayName ? `搜索${aiDisplayName}活动、窗口标题或设备` : '搜索 AI 工具、窗口标题或设备') : isEmail ? '搜索邮件主题、邮箱类型或设备' : isWebsite ? '搜索网站域名、窗口标题或设备' : '搜索窗口标题、浏览器或域名'} /></label><label className="network-access-select-all"><input ref={selectAllRef} type="checkbox" checked={allSelected} onChange={toggleAll} />{selectedIds.length ? `已选 ${selectedIds.length} 条` : '全选当前列表'}</label><div className="network-access-scope"><span><Users size={13} />范围：{scopeName}</span>{!scopeIsCompany && <button type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? '查看当前范围' : '查看全部员工'}</button>}<em>显示最近 {data.items.length} 条{isIM ? ' · 15 秒自动刷新' : ''}</em><button type="button" className="network-access-delete-selected" disabled={!selectedIds.length || deleting} onClick={() => removeRecords(selectedIds)}><Trash2 size={13} />删除选中{selectedIds.length ? ` (${selectedIds.length})` : ''}</button></div></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载{recordLabel}...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : scopeEmpty ? <div className="app-control-empty"><PageIcon size={25} /><strong>当前员工没有可用电脑</strong><span>员工登录 Agent 后即可查看其{recordLabel}。</span></div> : data.items.length ? (
        <div className="network-access-list">
          {data.items.map((event) => {
            const domain = event.domain || domainFromTitle(event.windowTitle)
            const search = searchInfoFromTitle(event.windowTitle)
            const email = event.email || emailInfoFromTitle(event.windowTitle, event.appName)
            const ai = event.ai || aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName)
            const im = event.im || imToolInfoFromEvent(event.windowTitle, event.appName, event.processName)
            const title = isIM ? im.conversationTitle : isAI ? ai.tool : isSearch ? search.keyword : isEmail ? email.subject : (domain || event.windowTitle || '未识别页面')
            const badge = isIM ? `${im.tool} · ${im.kind}` : isAI ? `${ai.tool} · ${ai.kind}` : isSearch ? search.engine : isEmail ? `${email.provider}${email.kind ? ` · ${email.kind}` : ''}` : (domain ? event.appName : '')
            return (
              <article key={event.id}>
                <label className="network-access-check"><input type="checkbox" checked={selectedIds.includes(event.id)} onChange={() => toggleOne(event.id)} /></label>
                <span className="network-access-icon"><PageIcon size={16} /></span>
                <div className="network-access-main"><header><b>{title}</b>{badge && <em>{badge}</em>}</header><p>{event.windowTitle || '无窗口标题'}</p><small><Monitor size={11} />{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div>
                <div className="network-access-meta"><span>{formatTime(event.startedAt)}</span><small>{formatDuration(event.durationSeconds)}</small></div>
                <button type="button" className="network-access-delete-one" title="删除记录" onClick={() => removeRecords([event.id])}><Trash2 size={13} /></button>
              </article>
            )
          })}
        </div>
      ) : <div className="app-control-empty"><PageIcon size={25} /><strong>暂无{recordLabel}</strong><span>{isIM ? `请先将「${imDisplayName}」桌面客户端或网页聊天窗口切到前台，保持至少 10 秒后再查看。Agent 只记录前台窗口，最小化和托盘状态通常不会产生记录。` : `Agent 采集到${isAI ? ' AI ' : isEmail ? '邮件' : '浏览器'}活动后会显示在这里。`}</span></div>}
      {notice && <div className="network-access-notice">{notice}</div>}
    </section>
  )
}
