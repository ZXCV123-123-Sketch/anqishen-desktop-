import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Clock3, Download, FileDown, FileUp, HardDrive, LoaderCircle, Monitor, RefreshCw, Search, Trash2, UploadCloud, Users } from 'lucide-react'
import { deleteFileTransferEvents, fetchFileTransferEvents } from './api'
import { fileNameFromPath } from './fileTransfer'
import { collectTerminalNodes } from './orgUtils'
import './application-control.css'
import './network-access.css'
import './upload-download.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatSize = (value) => {
  const bytes = Math.max(0, Number(value || 0))
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}
const emptyData = { items: [], total: 0, stats: { downloads: 0, uploads: 0, devices: 0, last24Hours: 0 } }

export default function UploadDownloadPage({ scopeNode }) {
  const [data, setData] = useState(emptyData)
  const [activeDirection, setActiveDirection] = useState('download')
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
  useEffect(() => { setSelectedIds([]) }, [activeDirection])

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
    fetchFileTransferEvents(300, keyword, filterDeviceIds).then((result) => {
      if (!active) return
      setData(result)
      setSelectedIds([])
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '上传下载记录加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [keyword, reloadKey, filterKey])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const visibleItems = useMemo(() => data.items.filter((event) => event.direction === activeDirection), [data.items, activeDirection])
  const allSelected = visibleItems.length > 0 && visibleItems.every((event) => selectedIds.includes(event.id))
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedIds.length > 0 && !allSelected
  }, [selectedIds, allSelected])

  const scopeName = showAll || scopeIsCompany ? '全部员工' : (scopeNode?.name || '当前范围')
  const scopeEmpty = Array.isArray(filterDeviceIds) && !filterDeviceIds.length
  const toggleAll = () => setSelectedIds(allSelected ? [] : visibleItems.map((event) => event.id))
  const toggleOne = (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const removeRecords = async (ids = selectedIds, direction = activeDirection) => {
    if (!ids.length || !window.confirm(`确定删除选中的 ${ids.length} 条${direction === 'upload' ? '上传' : '下载'}记录吗？`)) return
    setDeleting(true)
    setNotice('')
    try {
      const result = await deleteFileTransferEvents(ids)
      const deleted = Number(result.deleted ?? ids.length)
      const removedIds = new Set(ids)
      setData((current) => {
        const removedEvents = current.items.filter((event) => removedIds.has(event.id))
        return {
          ...current,
          items: current.items.filter((event) => !removedIds.has(event.id)),
          total: Math.max(0, current.total - deleted),
          stats: {
            ...current.stats,
            downloads: Math.max(0, current.stats.downloads - removedEvents.filter((event) => event.direction === 'download').length),
            uploads: Math.max(0, current.stats.uploads - removedEvents.filter((event) => event.direction === 'upload').length),
          },
        }
      })
      setNotice(`已删除 ${deleted} 条${direction === 'upload' ? '上传' : '下载'}记录`)
      setSelectedIds([])
      silentReloadRef.current = true
      setReloadKey((value) => value + 1)
    } catch (removeError) {
      setNotice(removeError.message || '删除上传下载记录失败')
    } finally {
      setDeleting(false)
    }
  }

  const DirectionIcon = activeDirection === 'upload' ? ArrowUpFromLine : ArrowDownToLine
  return (
    <section className="application-control-page network-access-page upload-download-page">
      <header className="app-control-head">
        <div><span><HardDrive size={19} /></span><div><h2>上传下载</h2><p>查看终端文件下载记录；上传记录入口已预留，需后续 Agent 深度采集。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><Download size={17} /></span><div><small>下载记录</small><b>{data.stats.downloads}</b></div></article>
        <article><span className="is-cyan"><UploadCloud size={17} /></span><div><small>上传记录</small><b>{data.stats.uploads}</b></div></article>
        <article><span className="is-green"><Monitor size={17} /></span><div><small>终端数量</small><b>{data.stats.devices}</b></div></article>
        <article><span className="is-red"><Clock3 size={17} /></span><div><small>最近24小时</small><b>{data.stats.last24Hours}</b></div></article>
      </div>
      <div className="upload-download-tabs">
        <button type="button" className={activeDirection === 'download' ? 'is-active' : ''} onClick={() => setActiveDirection('download')}><FileDown size={14} />下载记录<b>{data.stats.downloads}</b></button>
        <button type="button" className={activeDirection === 'upload' ? 'is-active' : ''} onClick={() => setActiveDirection('upload')}><FileUp size={14} />上传记录<b>{data.stats.uploads}</b></button>
        <span>当前版本可自动识别“下载”目录中的新增和修改文件。</span>
      </div>
      <div className="network-access-toolbar"><label className="network-access-search"><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索文件名、路径或设备" /></label><label className="network-access-select-all"><input ref={selectAllRef} type="checkbox" checked={allSelected} onChange={toggleAll} />{selectedIds.length ? `已选 ${selectedIds.length} 条` : '全选当前列表'}</label><div className="network-access-scope"><span><Users size={13} />范围：{scopeName}</span>{!scopeIsCompany && <button type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? '查看当前范围' : '查看全部员工'}</button>}<em>显示最近 {visibleItems.length} 条</em><button type="button" className="network-access-delete-selected" disabled={!selectedIds.length || deleting} onClick={() => removeRecords()}><Trash2 size={13} />删除选中{selectedIds.length ? ` (${selectedIds.length})` : ''}</button></div></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载上传下载记录...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}</div> : scopeEmpty ? <div className="app-control-empty"><HardDrive size={25} /><strong>当前员工没有可用电脑</strong><span>员工登录 Agent 后即可查看其上传下载记录。</span></div> : visibleItems.length ? (
        <div className="network-access-list">
          {visibleItems.map((event) => {
            const isUpload = event.direction === 'upload'
            return (
              <article key={event.id}>
                <label className="network-access-check"><input type="checkbox" checked={selectedIds.includes(event.id)} onChange={() => toggleOne(event.id)} /></label>
                <span className={`network-access-icon transfer-icon ${isUpload ? 'is-upload' : 'is-download'}`}>{isUpload ? <FileUp size={16} /> : <FileDown size={16} />}</span>
                <div className="network-access-main"><header><b>{fileNameFromPath(event.target)}</b><em className={isUpload ? 'is-upload' : 'is-download'}>{isUpload ? '上传' : '下载'}</em></header><p>{event.target || '未知文件路径'}</p><small><Monitor size={11} />{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div>
                <div className="network-access-meta"><span>{formatTime(event.createdAt)}</span><small>{formatSize(event.detail?.size)}</small></div>
                <button type="button" className="network-access-delete-one" title="删除记录" onClick={() => removeRecords([event.id], event.direction)}><Trash2 size={13} /></button>
              </article>
            )
          })}
        </div>
      ) : <div className="app-control-empty"><DirectionIcon size={25} /><strong>{activeDirection === 'upload' ? '暂未采集到上传记录' : '暂无下载记录'}</strong><span>{activeDirection === 'upload' ? '当前 Agent 尚未采集浏览器或系统级上传行为。' : '下载目录出现新增或修改文件后会显示在这里。'}</span></div>}
      {notice && <div className="network-access-notice">{notice}</div>}
    </section>
  )
}
