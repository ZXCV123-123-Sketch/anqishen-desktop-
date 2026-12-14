import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, CheckCircle2, Clock3, Download, LoaderCircle, Monitor, Network, RefreshCw, Search, ShieldAlert, Upload } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './traffic-list.css'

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
const formatRate = (value) => `${formatBytes(value)}/s`

export default function TrafficListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ interfaces: [], capturedAt: null, platform: '', sampleSeconds: 0, totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsTrafficList = !capabilityKnown || device.capabilities.includes('traffic-list')

  const executeTrafficList = async () => {
    if (!device?.id) return
    if (!supportsTrafficList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持实时流量，请升级到 0.1.20-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'traffic-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const interfaces = Array.isArray(result.interfaces) ? result.interfaces : []
          setSnapshot({
            interfaces,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            sampleSeconds: Number(result.sampleSeconds || 0),
            totalCount: Number(result.totalCount || interfaces.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '流量采集指令已过期' : '流量采集失败'))
      }
      throw new Error('流量采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '实时流量加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ interfaces: [], capturedAt: null, platform: '', sampleSeconds: 0, totalCount: 0, truncated: false })
    setKeyword('')
    setStatusFilter('all')
    if (device?.id) executeTrafficList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsTrafficList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeTrafficList() }, 5000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleInterfaces = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return snapshot.interfaces.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!query) return true
      return [item.name, item.status, item.mac, ...(item.addresses || [])].join(' ').toLowerCase().includes(query)
    })
  }, [snapshot.interfaces, keyword, statusFilter])
  const uploadRate = snapshot.interfaces.reduce((total, item) => total + Number(item.uploadBytesPerSecond || 0), 0)
  const downloadRate = snapshot.interfaces.reduce((total, item) => total + Number(item.downloadBytesPerSecond || 0), 0)
  const activeCount = snapshot.interfaces.filter((item) => item.status === 'up').length
  const totalBytes = snapshot.interfaces.reduce((total, item) => total + Number(item.totalUploadBytes || 0) + Number(item.totalDownloadBytes || 0), 0)

  return (
    <section className="application-control-page traffic-list-page">
      <header className="app-control-head">
        <div><span><Activity size={19} /></span><div><h2>实时流量</h2><p>{device ? `${device.employeeName || device.name} · 查看终端网卡实时上传下载速率` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="traffic-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeTrafficList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats traffic-list-stats">
            <article><span className="is-blue"><Upload size={17} /></span><div><small>总上传速率</small><b>{formatRate(uploadRate)}</b></div></article>
            <article><span className="is-green"><Download size={17} /></span><div><small>总下载速率</small><b>{formatRate(downloadRate)}</b></div></article>
            <article><span className="is-cyan"><Network size={17} /></span><div><small>启用网卡</small><b>{activeCount}</b></div></article>
            <article><span className="is-red"><CheckCircle2 size={17} /></span><div><small>累计流量</small><b>{formatBytes(totalBytes)}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="traffic-list-toolbar"><div className="traffic-list-toolbar-controls"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索网卡名称、IP 地址或 MAC" /></label><select className="traffic-status-filter" aria-label="状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="up">已连接</option><option value="down">未连接</option></select></div><span>{snapshot.platform || '当前系统'} · 采样 {snapshot.sampleSeconds ? snapshot.sampleSeconds.toFixed(1) : '—'} 秒</span></div>
          {status === 'loading' && snapshot.interfaces.length === 0 ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在采集员工电脑实时流量...</div> : status === 'error' && snapshot.interfaces.length === 0 ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeTrafficList}>重试</button></div> : visibleInterfaces.length ? (
            <div className="traffic-list-table">
              <div className="traffic-list-row is-head"><span>网卡 / 状态</span><span>IP / MAC</span><span>下载速率</span><span>上传速率</span><span>累计接收 / 发送</span><span>数据包 / 错误</span><span>MTU</span></div>
              {visibleInterfaces.map((item, index) => (
                <article className="traffic-list-row" key={`${item.name}-${index}`}>
                  <span title={item.name}><Network size={14} /><b>{item.name}</b><small className={item.status === 'up' ? 'is-up' : 'is-down'}>{item.status === 'up' ? '已连接' : '未连接'}{item.loopback ? ' · 回环' : ''}</small></span>
                  <span title={(item.addresses || []).join(', ')}><small>{(item.addresses || []).join(', ') || '—'}</small><small>{item.mac || '—'}</small></span>
                  <span className="traffic-rate is-download">{formatRate(item.downloadBytesPerSecond)}</span>
                  <span className="traffic-rate is-upload">{formatRate(item.uploadBytesPerSecond)}</span>
                  <span><small>接收 {formatBytes(item.totalDownloadBytes)}</small><small>发送 {formatBytes(item.totalUploadBytes)}</small></span>
                  <span><small>收 {item.packetsReceived || 0} / 发 {item.packetsSent || 0}</small><small>错误 {item.errors || 0} · 丢失 {item.dropped || 0}</small></span>
                  <span>{item.mtu || '—'}</span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Activity size={25} /><strong>没有找到网卡流量</strong><span>当前终端可能没有可用网卡，或 Agent 没有读取网络统计的权限。</span></div>}
          {status === 'error' && snapshot.interfaces.length > 0 && <div className="traffic-inline-error"><ShieldAlert size={15} />{error}<button type="button" onClick={executeTrafficList}>重试</button></div>}
        </>
      )}
    </section>
  )
}