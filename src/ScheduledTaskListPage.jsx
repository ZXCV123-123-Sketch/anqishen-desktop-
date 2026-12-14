import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, CheckCircle2, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, UserRound, XCircle } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './scheduled-task-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'

export default function ScheduledTaskListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ tasks: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsScheduledTaskList = !capabilityKnown || device.capabilities.includes('scheduled-task-list')

  const executeScheduledTaskList = async () => {
    if (!device?.id) return
    if (!supportsScheduledTaskList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持计划任务列表，请升级到 0.1.13-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'scheduled-task-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const tasks = Array.isArray(result.tasks) ? result.tasks : []
          setSnapshot({
            tasks,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || tasks.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '计划任务采集指令已过期' : '计划任务采集失败'))
      }
      throw new Error('计划任务采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '计划任务列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ tasks: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeScheduledTaskList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsScheduledTaskList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeScheduledTaskList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleTasks = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.tasks
    return snapshot.tasks.filter((item) => [item.name, item.path, item.state, item.trigger, item.command, item.user, item.lastRun, item.nextRun, item.source].join(' ').toLowerCase().includes(query))
  }, [snapshot.tasks, keyword])
  const enabledCount = snapshot.tasks.filter((item) => item.enabled).length
  const disabledCount = snapshot.tasks.length - enabledCount

  return (
    <section className="application-control-page scheduled-task-list-page">
      <header className="app-control-head">
        <div><span><CalendarClock size={19} /></span><div><h2>计划任务</h2><p>{device ? `${device.employeeName || device.name} · 查看终端注册的计划任务和触发器` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="scheduled-task-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeScheduledTaskList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats scheduled-task-list-stats">
            <article><span className="is-blue"><CalendarClock size={17} /></span><div><small>计划任务数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已启用</small><b>{enabledCount}</b></div></article>
            <article><span className="is-red"><XCircle size={17} /></span><div><small>已禁用</small><b>{disabledCount}</b></div></article>
            <article><span className="is-cyan"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="scheduled-task-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索任务名称、触发器、命令或运行账户" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 1000 个计划任务' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑计划任务...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeScheduledTaskList}>重试</button></div> : visibleTasks.length ? (
            <div className="scheduled-task-list-table">
              <div className="scheduled-task-list-row is-head"><span>任务名称</span><span>状态</span><span>触发器</span><span>执行命令</span><span>运行账户</span><span>上次 / 下次运行</span><span>来源</span></div>
              {visibleTasks.map((item, index) => <article className="scheduled-task-list-row" key={`${item.source}-${item.path}-${item.name}-${index}`}><span title={item.name}><CalendarClock size={14} /><b>{item.name || '未命名任务'}</b><small>{item.path || '—'}</small></span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已禁用'}</em><small>{item.state || '—'}</small></span><span title={item.trigger}>{item.trigger || '—'}</span><span title={item.command}>{item.command || '—'}</span><span title={item.user}><UserRound size={12} />{item.user || '—'}</span><span><small>上次：{formatTime(item.lastRun)}</small><small>下次：{formatTime(item.nextRun)}</small></span><span>{item.source || '—'}</span></article>)}
            </div>
          ) : <div className="app-control-empty"><CalendarClock size={25} /><strong>没有找到计划任务</strong><span>请确认 Agent 在线，或检查当前用户是否有可读取的计划任务配置。</span></div>}
        </>
      )}
    </section>
  )
}
