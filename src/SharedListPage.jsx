import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Clock3, Folder, LoaderCircle, Monitor, Network, RefreshCw, Search, ShieldAlert, Users } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './shared-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'

export default function SharedListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ shares: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsShareList = !capabilityKnown || device.capabilities.includes('share-list')

  const executeShareList = async () => {
    if (!device?.id) return
    if (!supportsShareList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持共享列表，请升级到 0.1.17-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'share-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const shares = Array.isArray(result.shares) ? result.shares : []
          setSnapshot({
            shares,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || shares.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '共享采集指令已过期' : '共享采集失败'))
      }
      throw new Error('共享采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '共享列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ shares: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeShareList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsShareList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeShareList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleShares = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.shares
    return snapshot.shares.filter((item) => [item.name, item.path, item.description, item.shareType, item.permissions, item.status, item.scope, item.source].join(' ').toLowerCase().includes(query))
  }, [snapshot.shares, keyword])
  const availableCount = snapshot.shares.filter((item) => item.enabled).length
  const specialCount = snapshot.shares.filter((item) => item.special).length
  const connectionCount = snapshot.shares.reduce((total, item) => total + Number(item.connectionCount || 0), 0)

  return (
    <section className="application-control-page shared-list-page">
      <header className="app-control-head">
        <div><span><Folder size={19} /></span><div><h2>共享列表</h2><p>{device ? `${device.employeeName || device.name} · 查看终端共享目录、权限和连接状态` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="shared-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeShareList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats shared-list-stats">
            <article><span className="is-blue"><Folder size={17} /></span><div><small>共享数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>可用共享</small><b>{availableCount}</b></div></article>
            <article><span className="is-red"><ShieldAlert size={17} /></span><div><small>特殊共享</small><b>{specialCount}</b></div></article>
            <article><span className="is-cyan"><Users size={17} /></span><div><small>当前连接</small><b>{connectionCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="shared-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索共享名称、路径、权限、描述或来源" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 500 个共享' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑共享列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeShareList}>重试</button></div> : visibleShares.length ? (
            <div className="shared-list-table">
              <div className="shared-list-row is-head"><span>共享名称 / 路径</span><span>类型</span><span>权限</span><span>描述</span><span>连接</span><span>状态</span><span>来源 / 范围</span></div>
              {visibleShares.map((item, index) => (
                <article className="shared-list-row" key={`${item.name}-${item.path}-${index}`}>
                  <span title={item.name}><Folder size={14} /><b>{item.name}</b><small>{item.path || '—'}</small></span>
                  <span>{item.shareType || '共享'}</span>
                  <span title={item.permissions}>{item.permissions || '—'}</span>
                  <span title={item.description}>{item.description || '—'}</span>
                  <span>{Number(item.connectionCount || 0)}</span>
                  <span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '可用' : '不可用'}</em></span>
                  <span title={[item.source, item.scope].filter(Boolean).join(' / ')}><Network size={12} />{item.source || item.scope || '—'}</span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Folder size={25} /><strong>没有找到共享目录</strong><span>当前终端可能没有配置文件共享，或 Agent 没有读取共享配置的权限。</span></div>}
        </>
      )}
    </section>
  )
}