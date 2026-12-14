import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, Boxes, Building2, Clock3, LoaderCircle, Monitor, Package, RefreshCw, Search, ShieldAlert } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './software-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const formatInstallDate = (value) => {
  if (!value) return '—'
  if (/^\d{8}$/.test(value)) return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
  return formatTime(value)
}

export default function SoftwareListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ software: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsSoftwareList = !capabilityKnown || device.capabilities.includes('software-list')

  const executeSoftwareList = async () => {
    if (!device?.id) return
    if (!supportsSoftwareList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持软件列表，请升级到 0.1.15-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'software-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const software = Array.isArray(result.software) ? result.software : []
          setSnapshot({
            software,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || software.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '软件采集指令已过期' : '软件采集失败'))
      }
      throw new Error('软件采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '软件列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ software: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeSoftwareList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsSoftwareList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeSoftwareList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleSoftware = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.software
    return snapshot.software.filter((item) => [item.name, item.version, item.publisher, item.architecture, item.source, item.installLocation, item.installDate, item.uninstallString].join(' ').toLowerCase().includes(query))
  }, [snapshot.software, keyword])
  const publisherCount = new Set(snapshot.software.map((item) => item.publisher).filter(Boolean)).size
  const sourceCount = new Set(snapshot.software.map((item) => item.source).filter(Boolean)).size

  return (
    <section className="application-control-page software-list-page">
      <header className="app-control-head">
        <div><span><Package size={19} /></span><div><h2>软件列表</h2><p>{device ? `${device.employeeName || device.name} · 查看终端已安装软件和安装信息` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="software-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status ==='loading'} onClick={executeSoftwareList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats software-list-stats">
            <article><span className="is-blue"><Package size={17} /></span><div><small>软件数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><Building2 size={17} /></span><div><small>发布者数量</small><b>{publisherCount}</b></div></article>
            <article><span className="is-cyan"><Boxes size={17} /></span><div><small>来源数量</small><b>{sourceCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="software-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索软件名称、版本、发布者、来源或安装位置" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 1000 个软件' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑软件列表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeSoftwareList}>重试</button></div> : visibleSoftware.length ? (
            <div className="software-list-table">
              <div className="software-list-row is-head"><span>软件名称 / 版本</span><span>发布者</span><span>来源</span><span>架构</span><span>安装位置</span><span>安装时间</span><span>类型</span></div>
              {visibleSoftware.map((item, index) => (
                <article className="software-list-row" key={`${item.source}-${item.name}-${item.version}-${index}`}>
                  <span title={item.name}><AppWindow size={14} /><b>{item.name}</b><small>{item.version || '版本未知'}</small></span>
                  <span title={item.publisher}>{item.publisher || '—'}</span>
                  <span>{item.source || '—'}</span>
                  <span>{item.architecture || '—'}</span>
                  <span title={item.installLocation}>{item.installLocation || '—'}</span>
                  <span>{formatInstallDate(item.installDate)}</span>
                  <span><em className={item.systemComponent ? 'is-system' : ''}>{item.systemComponent ? '系统组件' : '用户软件'}</em></span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Package size={25} /><strong>没有找到已安装软件</strong><span>请确认 Agent 在线，并具有读取系统软件信息的权限。</span></div>}
        </>
      )}
    </section>
  )
}