import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, Database, HardDrive, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './disk-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const formatBytes = (value) => {
  const bytes = Number(value || 0)
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const number = bytes / (1024 ** index)
  return `${number >= 100 ? number.toFixed(0) : number.toFixed(1)} ${units[index]}`
}

export default function DiskListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ disks: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsDiskList = !capabilityKnown || device.capabilities.includes('disk-list')

  const executeDiskList = async () => {
    if (!device?.id) return
    if (!supportsDiskList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持磁盘信息，请升级到 0.1.18-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'disk-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const disks = Array.isArray(result.disks) ? result.disks : []
          setSnapshot({
            disks,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || disks.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '磁盘采集指令已过期' : '磁盘采集失败'))
      }
      throw new Error('磁盘采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '磁盘信息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ disks: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    setStatusFilter('all')
    if (device?.id) executeDiskList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsDiskList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeDiskList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const diskStatusKey = (item) => item.readOnly ? 'readOnly' : Number(item.usedPercent || 0) >= 90 ? 'warning' : 'normal'
  const visibleDisks = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return snapshot.disks.filter((item) => {
      if (statusFilter !== 'all' && diskStatusKey(item) !== statusFilter) return false
      if (!query) return true
      return [item.name, item.device, item.mountPoint, item.fileSystem, item.diskType, item.source].join(' ').toLowerCase().includes(query)
    })
  }, [snapshot.disks, keyword, statusFilter])
  const totalBytes = snapshot.disks.reduce((total, item) => total + Number(item.totalBytes || 0), 0)
  const usedBytes = snapshot.disks.reduce((total, item) => total + Number(item.usedBytes || 0), 0)
  const freeBytes = snapshot.disks.reduce((total, item) => total + Number(item.freeBytes || 0), 0)
  const warningCount = snapshot.disks.filter((item) => Number(item.usedPercent || 0) >= 90).length

  return (
    <section className="application-control-page disk-list-page">
      <header className="app-control-head">
        <div><span><HardDrive size={19} /></span><div><h2>磁盘信息</h2><p>{device ? `${device.employeeName || device.name} · 查看终端分区容量和使用情况` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="disk-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeDiskList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats disk-list-stats">
            <article><span className="is-blue"><Database size={17} /></span><div><small>分区数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><HardDrive size={17} /></span><div><small>总容量</small><b>{formatBytes(totalBytes)}</b></div></article>
            <article><span className="is-cyan"><CheckCircle2 size={17} /></span><div><small>已使用</small><b>{formatBytes(usedBytes)}</b></div></article>
            <article><span className="is-red"><AlertTriangle size={17} /></span><div><small>可用 / 告警</small><b>{formatBytes(freeBytes)} / {warningCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="disk-list-toolbar"><div className="disk-list-toolbar-controls"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索磁盘、挂载点、文件系统或类型" /></label><select className="disk-status-filter" aria-label="状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="normal">正常</option><option value="warning">空间不足</option><option value="readOnly">只读</option></select></div><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 200 个分区' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑磁盘信息...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeDiskList}>重试</button></div> : visibleDisks.length ? (
            <div className="disk-list-table">
              <div className="disk-list-row is-head"><span>磁盘 / 设备</span><span>挂载点 / 文件系统</span><span>类型</span><span>总容量</span><span>已用 / 可用</span><span>使用率</span><span>状态</span></div>
              {visibleDisks.map((item, index) => {
                const usedPercent = Number(item.usedPercent || 0)
                const warning = usedPercent >= 90
                return (
                  <article className="disk-list-row" key={`${item.device}-${item.mountPoint}-${index}`}>
                    <span title={item.name}><HardDrive size={14} /><b>{item.name || item.device}</b><small>{item.device || '—'}</small></span>
                    <span title={item.mountPoint}>{item.mountPoint || '—'}<small>{item.fileSystem || '未知文件系统'}</small></span>
                    <span>{item.diskType || '本地磁盘'}</span>
                    <span>{formatBytes(item.totalBytes)}</span>
                    <span><small>已用 {formatBytes(item.usedBytes)}</small><small>可用 {formatBytes(item.freeBytes)}</small></span>
                    <span className="disk-usage-cell"><div className={warning ? 'disk-usage is-warning' : 'disk-usage'}><i style={{ width: `${Math.min(100, Math.max(0, usedPercent))}%` }} /></div><small>{usedPercent.toFixed(1)}%</small></span>
                    <span><em className={item.readOnly ? 'is-warning' : warning ? 'is-warning' : 'is-normal'}>{item.readOnly ? '只读' : warning ? '空间不足' : '正常'}</em></span>
                  </article>
                )
              })}
            </div>
          ) : <div className="app-control-empty"><HardDrive size={25} /><strong>没有找到磁盘分区</strong><span>请确认 Agent 在线，并具有读取系统分区信息的权限。</span></div>}
        </>
      )}
    </section>
  )
}