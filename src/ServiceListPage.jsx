import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, CheckCircle2, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ServerCog, ShieldAlert, XCircle } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './service-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const statusLabel = (value) => ({ running: '运行中', stopped: '已停止', paused: '已暂停', start_pending: '启动中', stop_pending: '停止中', active: '运行中', inactive: '未运行', failed: '异常' }[value] || value || '未知')
const startTypeLabel = (value) => ({ automatic: '自动', manual: '手动', disabled: '禁用', loaded: '已加载', launchd: 'launchd', enabled: '已启用' }[value] || value || '—')

export default function ServiceListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ services: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsServiceList = !capabilityKnown || device.capabilities.includes('service-list')

  const executeServiceList = async () => {
    if (!device?.id) return
    if (!supportsServiceList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持服务列表，请升级到 0.1.11-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'service-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          setSnapshot({ services: Array.isArray(result.services) ? result.services : [], capturedAt: result.capturedAt || current.completedAt, platform: result.platform || '', totalCount: Number(result.totalCount || result.services?.length || 0), truncated: Boolean(result.truncated) })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '服务采集指令已过期' : '服务采集失败'))
      }
      throw new Error('服务采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '服务列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ services: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeServiceList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsServiceList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeServiceList() }, 15000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleServices = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.services
    return snapshot.services.filter((item) => [item.name, item.displayName, item.status, item.startType, item.account, item.description, item.processId].join(' ').toLowerCase().includes(query))
  }, [snapshot.services, keyword])
  const runningCount = snapshot.services.filter((item) => ['running', 'active'].includes(item.status)).length
  const stoppedCount = snapshot.services.filter((item) => ['stopped', 'inactive'].includes(item.status)).length

  return (
    <section className="application-control-page service-list-page">
      <header className="app-control-head">
        <div><span><ServerCog size={19} /></span><div><h2>服务列表</h2><p>{device ? `${device.employeeName || device.name} · 查看当前终端的系统服务` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="service-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeServiceList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats service-list-stats">
            <article><span className="is-blue"><ServerCog size={17} /></span><div><small>服务数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>运行中</small><b>{runningCount}</b></div></article>
            <article><span className="is-red"><XCircle size={17} /></span><div><small>已停止</small><b>{stoppedCount}</b></div></article>
            <article><span className="is-cyan"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="service-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索服务名称、状态、账户或描述" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 1000 个服务' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑服务列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeServiceList}>重试</button></div> : visibleServices.length ? (
            <div className="service-list-table">
              <div className="service-list-row is-head"><span>服务名称</span><span>状态</span><span>启动类型</span><span>PID / 账户</span><span>描述</span></div>
              {visibleServices.map((item) => <article className="service-list-row" key={item.name}><span><ServerCog size={14} /><b>{item.displayName || item.name}</b><small>{item.name}</small></span><span><em className={['running', 'active'].includes(item.status) ? 'is-running' : ''}>{statusLabel(item.status)}</em></span><span>{startTypeLabel(item.startType)}</span><span>{item.processId || '—'}<small>{item.account || '系统账户'}</small></span><span title={item.description}>{item.description || '—'}</span></article>)}
            </div>
          ) : <div className="app-control-empty"><Activity size={25} /><strong>没有找到系统服务</strong><span>请确认 Agent 在线并具有读取系统服务的权限。</span></div>}
        </>
      )}
    </section>
  )
}
