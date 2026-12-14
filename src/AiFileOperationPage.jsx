import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Bot, Clock3, FilePenLine, FileText, LoaderCircle, Monitor, RefreshCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { deleteAiFileAuditEvents, fetchAiFileAuditEvents } from './api'
import { fileNameFromPath } from './fileTransfer'
import { collectTerminalNodes } from './orgUtils'
import './application-control.css'
import './network-access.css'
import './ai-file-operation.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatSize = (value) => {
  const bytes = Math.max(0, Number(value || 0))
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}
const changeLabel = (value) => ({ created: '新增', modified: '修改', deleted: '删除' }[value] || '变化')
const emptyData = { items: [], total: 0, stats: { files: 0, tools: 0, devices: 0, last24Hours: 0 } }

export default function AiFileOperationPage({ scopeNode }) {
  const [data, setData] = useState(emptyData)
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

  useEffect(() => { setShowAll(false); setSelectedIds([]) }, [scopeNode?.id])
  useEffect(() => {
    let active = true
    if (!silentReloadRef.current) setStatus('loading')
    silentReloadRef.current = false
    setError('')
    if (Array.isArray(filterDeviceIds) && !filterDeviceIds.length) {
      setData(emptyData)
      setStatus('success')
      return () => { active = false }
    }
    fetchAiFileAuditEvents(300, keyword, filterDeviceIds).then((result) => {
      if (!active) return
      setData(result)
      setSelectedIds([])
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || 'AI 文件操作记录加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [keyword, reloadKey, filterKey])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const allSelected = data.items.length > 0 && data.items.every((event) => selectedIds.includes(event.id))
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedIds.length > 0 && !allSelected
  }, [selectedIds, allSelected])

  const scopeName = showAll || scopeIsCompany ? '全部员工' : (scopeNode?.name || '当前范围')
  const scopeEmpty = Array.isArray(filterDeviceIds) && !filterDeviceIds.length
  const toggleAll = () => setSelectedIds(allSelected ? [] : data.items.map((event) => event.id))
  const toggleOne = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const removeRecords = async (ids = selectedIds) => {
    if (!ids.length || !window.confirm(`确定删除选中的 ${ids.length} 条AI文件操作记录吗？`)) return
    setDeleting(true)
    setNotice('')
    try {
      const result = await deleteAiFileAuditEvents(ids)
      const deleted = Number(result.deleted ?? ids.length)
      const removedIds = new Set(ids)
      setData((current) => {
        const remainingItems = current.items.filter((event) => !removedIds.has(event.id))
        return {
          ...current,
          items: remainingItems,
          total: Math.max(0, current.total - deleted),
          stats: {
            ...current.stats,
            files: Math.max(0, current.stats.files - deleted),
            tools: new Set(remainingItems.map((event) => event.detail?.aiTool).filter(Boolean)).size,
          },
        }
      })
      setNotice(`已删除 ${deleted} 条AI文件操作记录`)
      setSelectedIds([])
      silentReloadRef.current = true
      setReloadKey((value) => value + 1)
    } catch (removeError) {
      setNotice(removeError.message || '删除AI文件操作记录失败')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="application-control-page network-access-page ai-file-operation-page">
      <header className="app-control-head">
        <div><span><Bot size={19} /></span><div><h2>AI文件操作</h2><p>查看 AI 工具活跃期间关联到的文件新增、修改和删除记录。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><FilePenLine size={17} /></span><div><small>AI文件变化</small><b>{data.stats.files}</b></div></article>
        <article><span className="is-cyan"><Bot size={17} /></span><div><small>AI工具</small><b>{data.stats.tools}</b></div></article>
        <article><span className="is-green"><Monitor size={17} /></span><div><small>终端数量</small><b>{data.stats.devices}</b></div></article>
        <article><span className="is-red"><Clock3 size={17} /></span><div><small>最近24小时</small><b>{data.stats.last24Hours}</b></div></article>
      </div>
      <div className="ai-file-hint"><ShieldCheck size={14} /><span>关联方式：文件变化被检测时，AI 工具处于当前前台活跃窗口。</span></div>
      <div className="network-access-toolbar"><label className="network-access-search"><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索文件名、AI工具或设备" /></label><label className="network-access-select-all"><input ref={selectAllRef} type="checkbox" checked={allSelected} onChange={toggleAll} />{selectedIds.length ? `已选 ${selectedIds.length} 条` : '全选当前列表'}</label><div className="network-access-scope"><span><Users size={13} />范围：{scopeName}</span>{!scopeIsCompany && <button type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? '查看当前范围' : '查看全部员工'}</button>}<em>显示最近 {data.items.length} 条</em><button type="button" className="network-access-delete-selected" disabled={!selectedIds.length || deleting} onClick={() => removeRecords()}><Trash2 size={13} />删除选中{selectedIds.length ? ` (${selectedIds.length})` : ''}</button></div></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载AI文件操作记录...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : scopeEmpty ? <div className="app-control-empty"><Bot size={25} /><strong>当前员工没有可用电脑</strong><span>员工登录 Agent 后即可查看其AI文件操作记录。</span></div> : data.items.length ? (
        <div className="network-access-list">
          {data.items.map((event) => (
            <article key={event.id}>
              <label className="network-access-check"><input type="checkbox" checked={selectedIds.includes(event.id)} onChange={() => toggleOne(event.id)} /></label>
              <span className="network-access-icon ai-file-icon"><FileText size={16} /></span>
              <div className="network-access-main"><header><b>{fileNameFromPath(event.target)}</b><em>{event.detail?.aiTool || 'AI工具'} · {changeLabel(event.detail?.changeType)}</em></header><p>{event.target || '未知文件路径'}</p><small><Monitor size={11} />{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div>
              <div className="network-access-meta"><span>{formatTime(event.createdAt)}</span><small>{formatSize(event.detail?.size)}</small></div>
              <button type="button" className="network-access-delete-one" title="删除记录" onClick={() => removeRecords([event.id])}><Trash2 size={13} /></button>
            </article>
          ))}
        </div>
      ) : <div className="app-control-empty"><Bot size={25} /><strong>暂无AI文件操作记录</strong><span>AI 工具活跃期间检测到文件变化后会显示在这里。</span></div>}
      {notice && <div className="network-access-notice">{notice}</div>}
    </section>
  )
}
