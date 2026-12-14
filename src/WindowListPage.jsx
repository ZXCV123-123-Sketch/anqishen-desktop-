import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, CheckCircle2, Clock3, Cpu, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, SquareStack } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './window-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'

export default function WindowListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ windows: [], capturedAt: null, platform: '', sessionLabel: '', sessionId: null, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsWindowList = !capabilityKnown || device.capabilities.includes('window-list')

  const executeWindowList = async () => {
    if (!device?.id) return
    if (!supportsWindowList) {
      setError('当前终端 Agent 暂不支持窗口列表，请升级 Agent 或检查 macOS 辅助功能权限')
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'window-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          setSnapshot({ windows: Array.isArray(result.windows) ? result.windows : [], capturedAt: result.capturedAt || current.completedAt, platform: result.platform || '', sessionLabel: result.sessionLabel || '', sessionId: result.sessionId ?? null, truncated: Boolean(result.truncated) })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '窗口采集指令已过期' : '窗口采集失败'))
      }
      throw new Error('窗口采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '窗口列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ windows: [], capturedAt: null, platform: '', sessionLabel: '', sessionId: null, truncated: false })
    setKeyword('')
    if (device?.id) executeWindowList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsWindowList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => {
      if (status !== 'loading') executeWindowList()
    }, 15000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleWindows = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.windows
    return snapshot.windows.filter((item) => [item.title, item.processName, String(item.processId)].join(' ').toLowerCase().includes(query))
  }, [snapshot.windows, keyword])
  const foreground = snapshot.windows.find((item) => item.foreground)
  const processCount = new Set(snapshot.windows.map((item) => item.processId)).size

  return (
    <section className="application-control-page window-list-page">
      <header className="app-control-head">
        <div><span><AppWindow size={19} /></span><div><h2>窗口列表</h2><p>{device ? `${device.employeeName || device.name} · 查看当前登录用户会话中的可见窗口` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="window-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeWindowList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats window-list-stats">
            <article><span className="is-blue"><SquareStack size={17} /></span><div><small>窗口数量</small><b>{snapshot.windows.length}</b></div></article>
            <article><span className="is-cyan"><AppWindow size={17} /></span><div><small>前台窗口</small><b title={foreground?.title || ''}>{foreground?.processName || '—'}</b></div></article>
            <article><span className="is-green"><Cpu size={17} /></span><div><small>进程数量</small><b>{processCount}</b></div></article>
            <article><span className="is-red"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="window-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索窗口标题、进程名或 PID" /></label><span>{snapshot.sessionLabel || (snapshot.sessionId != null ? `Windows 会话 ${snapshot.sessionId}` : '当前用户会话')}{snapshot.truncated ? ' · 已截取前 500 个窗口' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑窗口列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeWindowList}>重试</button></div> : visibleWindows.length ? (
            <div className="window-list-table">
              <div className="window-list-row is-head"><span>窗口标题</span><span>进程</span><span>PID</span><span>窗口位置 / 大小</span><span>状态</span></div>
              {visibleWindows.map((item) => <article className={`window-list-row${item.foreground ? ' is-foreground' : ''}`} key={item.handle}><span title={item.title}><AppWindow size={14} /><b>{item.title}</b></span><span>{item.processName}</span><span>{item.processId}</span><span>{item.width} × {item.height} · ({item.x}, {item.y})</span><span>{item.foreground ? <em className="is-active"><CheckCircle2 size={11} />前台</em> : <em>后台</em>}</span></article>)}
            </div>
          ) : <div className="app-control-empty"><AppWindow size={25} /><strong>没有找到可见窗口</strong><span>请确认员工已经登录 Windows 桌面并保持 Agent 在线。</span></div>}
        </>
      )}
    </section>
  )
}
