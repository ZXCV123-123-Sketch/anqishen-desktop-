import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Clock3, Cpu, HardDrive, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, Users } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './process-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const formatBytes = (value) => {
  const bytes = Math.max(0, Number(value || 0))
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export default function ProcessListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ processes: [], capturedAt: null, platform: '', totalProcessCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsProcessList = !capabilityKnown || device.capabilities.includes('process-list')

  const executeProcessList = async () => {
    if (!device?.id) return
    if (!supportsProcessList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持进程列表，请升级到 0.1.10-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'process-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          setSnapshot({ processes: Array.isArray(result.processes) ? result.processes : [], capturedAt: result.capturedAt || current.completedAt, platform: result.platform || '', totalProcessCount: Number(result.totalProcessCount || result.processes?.length || 0), truncated: Boolean(result.truncated) })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '进程采集指令已过期' : '进程采集失败'))
      }
      throw new Error('进程采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '进程列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ processes: [], capturedAt: null, platform: '', totalProcessCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeProcessList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsProcessList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeProcessList() }, 15000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleProcesses = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.processes
    return snapshot.processes.filter((item) => [item.name, item.pid, item.parentPid, item.username, item.executable, item.commandLine].join(' ').toLowerCase().includes(query))
  }, [snapshot.processes, keyword])
  const users = new Set(snapshot.processes.map((item) => item.username).filter(Boolean)).size
  const totalMemory = snapshot.processes.reduce((total, item) => total + Number(item.memoryBytes || 0), 0)

  return (
    <section className="application-control-page process-list-page">
      <header className="app-control-head">
        <div><span><Cpu size={19} /></span><div><h2>进程列表</h2><p>{device ? `${device.employeeName || device.name} · 查看当前终端的运行进程` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="process-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeProcessList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats process-list-stats">
            <article><span className="is-blue"><Cpu size={17} /></span><div><small>进程数量</small><b>{snapshot.totalProcessCount}</b></div></article>
            <article><span className="is-cyan"><Users size={17} /></span><div><small>用户数量</small><b>{users}</b></div></article>
            <article><span className="is-green"><HardDrive size={17} /></span><div><small>内存占用</small><b>{formatBytes(totalMemory)}</b></div></article>
            <article><span className="is-red"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="process-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索进程名、PID、用户或路径" /></label><span>{snapshot.platform ? snapshot.platform : '当前系统'}{snapshot.truncated ? ' · 仅显示内存占用最高的 1000 个进程' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑进程列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeProcessList}>重试</button></div> : visibleProcesses.length ? (
            <div className="process-list-table">
              <div className="process-list-row is-head"><span>进程名称</span><span>用户</span><span>内存</span><span>可执行路径</span><span>状态 / 启动时间</span></div>
              {visibleProcesses.map((item) => <article className="process-list-row" key={item.pid}><span><Cpu size={14} /><b>{item.name || '未知进程'}</b><small>PID {item.pid} · 父进程 {item.parentPid || '—'}</small></span><span title={item.username}>{item.username}</span><span>{formatBytes(item.memoryBytes)}</span><span title={item.executable || item.commandLine}>{item.executable || item.commandLine || '—'}</span><span>{item.status || '—'}<small>{formatTime(item.createdAt)}</small></span></article>)}
            </div>
          ) : <div className="app-control-empty"><Activity size={25} /><strong>没有找到进程</strong><span>请确认 Agent 在线并具有读取系统进程的权限。</span></div>}
        </>
      )}
    </section>
  )
}
