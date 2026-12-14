import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Clock3, Folder, LoaderCircle, Monitor, Power, RefreshCw, Search, ShieldAlert, UserRound, XCircle } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './startup-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const scopeLabel = (scope) => scope === 'user' ? '当前用户' : scope === 'machine' ? '所有用户' : scope || '—'

export default function StartupListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ items: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsStartupList = !capabilityKnown || device.capabilities.includes('startup-list')

  const executeStartupList = async () => {
    if (!device?.id) return
    if (!supportsStartupList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持启动项列表，请升级到 0.1.12-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'startup-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const items = Array.isArray(result.items) ? result.items : []
          setSnapshot({
            items,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || items.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '启动项采集指令已过期' : '启动项采集失败'))
      }
      throw new Error('启动项采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '启动项列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ items: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeStartupList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsStartupList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeStartupList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleItems = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.items
    return snapshot.items.filter((item) => [item.name, item.command, item.location, item.source, item.scope, item.user].join(' ').toLowerCase().includes(query))
  }, [snapshot.items, keyword])
  const enabledCount = snapshot.items.filter((item) => item.enabled).length
  const disabledCount = snapshot.items.length - enabledCount

  return (
    <section className="application-control-page startup-list-page">
      <header className="app-control-head">
        <div><span><Power size={19} /></span><div><h2>启动项</h2><p>{device ? `${device.employeeName || device.name} · 查看终端登录后自动运行的程序和服务` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="startup-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeStartupList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats startup-list-stats">
            <article><span className="is-blue"><Power size={17} /></span><div><small>启动项数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已启用</small><b>{enabledCount}</b></div></article>
            <article><span className="is-red"><XCircle size={17} /></span><div><small>已禁用</small><b>{disabledCount}</b></div></article>
            <article><span className="is-cyan"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="startup-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索启动项名称、命令、来源或用户" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 500 个启动项' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑启动项...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeStartupList}>重试</button></div> : visibleItems.length ? (
            <div className="startup-list-table">
              <div className="startup-list-row is-head"><span>启动项</span><span>状态</span><span>范围</span><span>来源</span><span>启动命令 / 路径</span><span>用户</span></div>
              {visibleItems.map((item, index) => <article className="startup-list-row" key={`${item.location}-${item.name}-${index}`}><span title={item.name}><Power size={14} /><b>{item.name}</b><small>{item.location || '—'}</small></span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已禁用'}</em></span><span>{scopeLabel(item.scope)}</span><span><Folder size={13} />{item.source || '—'}</span><span title={item.command}>{item.command || '—'}</span><span title={item.user}><UserRound size={12} />{item.user || '—'}</span></article>)}
            </div>
          ) : <div className="app-control-empty"><Power size={25} /><strong>没有找到启动项</strong><span>请确认 Agent 在线，或检查当前用户是否有可读取的登录启动配置。</span></div>}
        </>
      )}
    </section>
  )
}
