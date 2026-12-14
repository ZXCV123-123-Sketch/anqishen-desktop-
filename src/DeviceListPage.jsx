import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, Usb } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './device-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const isNormalStatus = (value) => !value || ['ok', 'normal', 'connected', 'online', '已连接', '正常'].includes(String(value).toLowerCase())
const statusLabel = (value) => isNormalStatus(value) ? '正常' : '异常'

export default function DeviceListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ devices: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsDeviceList = !capabilityKnown || device.capabilities.includes('device-list')

  const executeDeviceList = async () => {
    if (!device?.id) return
    if (!supportsDeviceList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持设备列表，请升级到 0.1.16-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'device-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const devices = Array.isArray(result.devices) ? result.devices : []
          setSnapshot({
            devices,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || devices.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '设备采集指令已过期' : '设备采集失败'))
      }
      throw new Error('设备采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '设备列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ devices: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    setStatusFilter('all')
    if (device?.id) executeDeviceList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsDeviceList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeDeviceList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleDevices = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return snapshot.devices.filter((item) => {
      if (statusFilter === 'normal' && !isNormalStatus(item.status)) return false
      if (statusFilter === 'abnormal' && isNormalStatus(item.status)) return false
      if (!query) return true
      return [item.name, item.category, item.manufacturer, item.status, item.connectionType, item.deviceId, item.driver, item.driverVersion, item.location, item.source].join(' ').toLowerCase().includes(query)
    })
  }, [snapshot.devices, keyword, statusFilter])
  const normalCount = snapshot.devices.filter((item) => isNormalStatus(item.status)).length
  const abnormalCount = snapshot.devices.length - normalCount
  const categoryCount = new Set(snapshot.devices.map((item) => item.category).filter(Boolean)).size

  return (
    <section className="application-control-page device-list-page">
      <header className="app-control-head">
        <div><span><Monitor size={19} /></span><div><h2>设备列表</h2><p>{device ? `${device.employeeName || device.name} · 查看终端硬件设备和驱动状态` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="device-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeDeviceList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats device-list-stats">
            <article><span className="is-blue"><Monitor size={17} /></span><div><small>设备数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>正常设备</small><b>{normalCount}</b></div></article>
            <article><span className="is-red"><AlertTriangle size={17} /></span><div><small>异常设备</small><b>{abnormalCount}</b></div></article>
            <article><span className="is-cyan"><Usb size={17} /></span><div><small>设备类别</small><b>{categoryCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="device-list-toolbar"><div className="device-list-toolbar-controls"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索设备名称、类别、制造商、连接方式或设备 ID" /></label><select className="device-status-filter" aria-label="状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="normal">正常</option><option value="abnormal">异常</option></select></div><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 1000 个设备' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑设备列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeDeviceList}>重试</button></div> : visibleDevices.length ? (
            <div className="device-list-table">
              <div className="device-list-row is-head"><span>设备名称 / 类别</span><span>制造商</span><span>状态</span><span>连接方式</span><span>驱动 / 版本</span><span>设备 ID</span><span>位置</span></div>
              {visibleDevices.map((item, index) => (
                <article className="device-list-row" key={`${item.deviceId}-${item.name}-${index}`}>
                  <span title={item.name}><Monitor size={14} /><b>{item.name}</b><small>{item.category || '未分类'}</small></span>
                  <span title={item.manufacturer}>{item.manufacturer || '—'}</span>
                  <span title={item.status || ''}><em className={isNormalStatus(item.status) ? 'is-normal' : 'is-error'}>{statusLabel(item.status)}</em></span>
                  <span>{item.connectionType || item.source || '—'}</span>
                  <span title={[item.driver, item.driverVersion].filter(Boolean).join(' / ')}>{item.driver || '—'}{item.driverVersion ? ` / ${item.driverVersion}` : ''}</span>
                  <span title={item.deviceId}>{item.deviceId || '—'}</span>
                  <span title={item.location}>{item.location || '—'}</span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Monitor size={25} /><strong>没有找到硬件设备</strong><span>请确认 Agent 在线，并具有读取系统设备信息的权限。</span></div>}
        </>
      )}
    </section>
  )
}