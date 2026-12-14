import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, CheckCircle2, Clock3, LoaderCircle, Monitor, Network, RefreshCw, Search, ShieldAlert, Users } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './communication-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const addressLabel = (address, port) => address ? `${address}:${port || 0}` : '—'
const statusLabel = (value) => ({
  ESTABLISHED: '已建立', LISTEN: '监听中', TIME_WAIT: '等待关闭', CLOSE_WAIT: '等待关闭',
  SYN_SENT: '正在连接', SYN_RECV: '正在连接', FIN_WAIT1: '正在关闭', FIN_WAIT2: '正在关闭',
  CLOSED: '已关闭', NONE: 'UDP', UDP: 'UDP 通信',
}[String(value || '').toUpperCase()] || value || '未知')

export default function CommunicationListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ connections: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [protocolFilter, setProtocolFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsCommunicationList = !capabilityKnown || device.capabilities.includes('communication-list')

  const executeCommunicationList = async () => {
    if (!device?.id) return
    if (!supportsCommunicationList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持通信列表，请升级到 0.1.21-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'communication-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const connections = Array.isArray(result.connections) ? result.connections : []
          setSnapshot({
            connections,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || connections.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '通信采集指令已过期' : '通信采集失败'))
      }
      throw new Error('通信采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '通信列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ connections: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    setProtocolFilter('all')
    setStatusFilter('all')
    if (device?.id) executeCommunicationList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsCommunicationList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeCommunicationList() }, 5000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const statusOptions = useMemo(() => [...new Set(snapshot.connections.map((item) => item.status).filter(Boolean))].sort(), [snapshot.connections])
  const visibleConnections = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return snapshot.connections.filter((item) => {
      if (protocolFilter !== 'all' && item.protocol !== protocolFilter) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!query) return true
      return [item.processName, item.processPath, item.pid, item.protocol, item.family, item.localAddress, item.localPort, item.remoteAddress, item.remotePort, item.status].join(' ').toLowerCase().includes(query)
    })
  }, [snapshot.connections, keyword, protocolFilter, statusFilter])
  const establishedCount = snapshot.connections.filter((item) => item.status === 'ESTABLISHED').length
  const listeningCount = snapshot.connections.filter((item) => item.status === 'LISTEN').length
  const processCount = new Set(snapshot.connections.map((item) => item.pid).filter(Boolean)).size

  return (
    <section className="application-control-page communication-list-page">
      <header className="app-control-head">
        <div><span><Network size={19} /></span><div><h2>通信列表</h2><p>{device ? `${device.employeeName || device.name} · 查看当前终端网络连接和通信进程` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="communication-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeCommunicationList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats communication-list-stats">
            <article><span className="is-blue"><Network size={17} /></span><div><small>连接总数</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已建立</small><b>{establishedCount}</b></div></article>
            <article><span className="is-cyan"><Activity size={17} /></span><div><small>监听中</small><b>{listeningCount}</b></div></article>
            <article><span className="is-red"><Users size={17} /></span><div><small>关联进程</small><b>{processCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="communication-list-toolbar">
            <div className="communication-list-toolbar-controls">
              <label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索进程、PID、本地或远程地址" /></label>
              <select className="communication-protocol-filter" aria-label="协议筛选" value={protocolFilter} onChange={(event) => setProtocolFilter(event.target.value)}><option value="all">全部协议</option><option value="TCP">TCP</option><option value="UDP">UDP</option><option value="OTHER">其他</option></select>
              <select className="communication-status-filter" aria-label="状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option>{statusOptions.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}</select>
            </div>
            <span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 1000 条连接' : ''}</span>
          </div>
          {status === 'loading' && snapshot.connections.length === 0 ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在采集员工电脑通信列表...</div> : status === 'error' && snapshot.connections.length === 0 ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeCommunicationList}>重试</button></div> : visibleConnections.length ? (
            <div className="communication-list-table">
              <div className="communication-list-row is-head"><span>进程 / PID</span><span>协议</span><span>状态</span><span>本地地址</span><span>远程地址</span><span>地址族</span></div>
              {visibleConnections.map((item, index) => (
                <article className="communication-list-row" key={`${item.protocol}-${item.localAddress}-${item.localPort}-${item.remoteAddress}-${item.remotePort}-${item.pid}-${index}`}>
                  <span title={item.processPath || item.processName}><Activity size={14} /><b>{item.processName || '系统进程'}</b><small>PID {item.pid || '—'}{item.processPath ? ` · ${item.processPath}` : ''}</small></span>
                  <span><em className={item.protocol === 'TCP' ? 'is-tcp' : item.protocol === 'UDP' ? 'is-udp' : ''}>{item.protocol}</em></span>
                  <span><em className={item.status === 'ESTABLISHED' ? 'is-established' : item.status === 'LISTEN' ? 'is-listening' : ''}>{statusLabel(item.status)}</em></span>
                  <span title={addressLabel(item.localAddress, item.localPort)}>{addressLabel(item.localAddress, item.localPort)}</span>
                  <span title={addressLabel(item.remoteAddress, item.remotePort)}>{addressLabel(item.remoteAddress, item.remotePort)}</span>
                  <span>{item.family || '—'}</span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Network size={25} /><strong>没有找到网络通信</strong><span>当前筛选条件下没有匹配连接，或 Agent 没有读取网络连接的权限。</span></div>}
          {status === 'error' && snapshot.connections.length > 0 && <div className="communication-inline-error"><ShieldAlert size={15} />{error}<button type="button" onClick={executeCommunicationList}>重试</button></div>}
        </>
      )}
    </section>
  )
}