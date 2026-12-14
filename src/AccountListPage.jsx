import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, ShieldCheck, UserRound, Users, XCircle } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import './application-control.css'
import './account-list.css'

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatClock = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '—'
const typeLabel = (value) => ({ local: '本地账户', microsoft: 'Microsoft 账户', azure: 'Azure AD 账户', domain: '域账户' }[value] || value || '—')
const groupLabel = (groups) => Array.isArray(groups) && groups.length ? groups.join('、') : '—'

export default function AccountListPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ accounts: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const activeRequest = useRef(0)
  const capabilityKnown = Array.isArray(device?.capabilities) && device.capabilities.length > 0
  const supportsAccountList = !capabilityKnown || device.capabilities.includes('account-list')

  const executeAccountList = async () => {
    if (!device?.id) return
    if (!supportsAccountList) {
      setError(`当前终端 Agent${device.agentVersion ? `（${device.agentVersion}）` : ''}暂不支持账户列表，请升级到 0.1.14-go 或更高版本`)
      setStatus('error')
      return
    }
    const requestId = ++activeRequest.current
    setStatus('loading')
    setError('')
    try {
      const command = await createDeviceCommand(device.id, 'account-list', {})
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        await sleep(900)
        if (activeRequest.current !== requestId) return
        const commands = await fetchDeviceCommands(device.id, 30)
        const current = commands.find((item) => item.id === command.id)
        if (!current) continue
        if (current.status === 'succeeded') {
          const result = current.result || {}
          const accounts = Array.isArray(result.accounts) ? result.accounts : []
          setSnapshot({
            accounts,
            capturedAt: result.capturedAt || current.completedAt,
            platform: result.platform || '',
            totalCount: Number(result.totalCount || accounts.length),
            truncated: Boolean(result.truncated),
          })
          setStatus('success')
          return
        }
        if (['failed', 'expired'].includes(current.status)) throw new Error(current.errorMessage || (current.status === 'expired' ? '账户采集指令已过期' : '账户采集失败'))
      }
      throw new Error('账户采集超时，请确认 Agent 在线后重试')
    } catch (loadError) {
      if (activeRequest.current !== requestId) return
      setError(loadError.message || '账户列表加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    activeRequest.current += 1
    setSnapshot({ accounts: [], capturedAt: null, platform: '', totalCount: 0, truncated: false })
    setKeyword('')
    if (device?.id) executeAccountList()
    else setStatus('idle')
    return () => { activeRequest.current += 1 }
  }, [device?.id, supportsAccountList])

  useEffect(() => {
    if (!autoRefresh || !device?.id) return undefined
    const timer = window.setInterval(() => { if (status !== 'loading') executeAccountList() }, 30000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, device?.id, status])

  const visibleAccounts = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return snapshot.accounts
    return snapshot.accounts.filter((item) => [item.name, item.displayName, item.accountType, item.domain, item.computer, item.source, item.description, ...(item.groups || [])].join(' ').toLowerCase().includes(query))
  }, [snapshot.accounts, keyword])
  const administratorCount = snapshot.accounts.filter((item) => item.administrator).length
  const enabledCount = snapshot.accounts.filter((item) => item.enabled).length
  const disabledCount = snapshot.accounts.length - enabledCount

  return (
    <section className="application-control-page account-list-page">
      <header className="app-control-head">
        <div><span><Users size={19} /></span><div><h2>账户列表</h2><p>{device ? `${device.employeeName || device.name} · 查看终端本地系统账户和登录状态` : '请先在左侧选择员工或终端'}</p></div></div>
        <div><label className="account-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />自动刷新</label><button type="button" className="secondary" disabled={!device || status === 'loading'} onClick={executeAccountList}><RefreshCw size={14} />刷新</button></div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats account-list-stats">
            <article><span className="is-blue"><Users size={17} /></span><div><small>账户数量</small><b>{snapshot.totalCount}</b></div></article>
            <article><span className="is-green"><ShieldCheck size={17} /></span><div><small>管理员账户</small><b>{administratorCount}</b></div></article>
            <article><span className="is-cyan"><CheckCircle2 size={17} /></span><div><small>已启用</small><b>{enabledCount}</b></div></article>
            <article><span className="is-red"><XCircle size={17} /></span><div><small>已禁用</small><b>{disabledCount}</b></div></article>
            <article><span className="is-blue"><Clock3 size={17} /></span><div><small>采集时间</small><b title={formatTime(snapshot.capturedAt)}>{formatClock(snapshot.capturedAt)}</b></div></article>
          </div>
          <div className="account-list-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索账户名、显示名称、类型、组或域" /></label><span>{snapshot.platform || '当前系统'}{snapshot.truncated ? ' · 仅显示前 500 个账户' : ''}</span></div>
          {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在请求员工电脑账户信息...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={executeAccountList}>重试</button></div> : visibleAccounts.length ? (
            <div className="account-list-table">
              <div className="account-list-row is-head"><span>账户</span><span>类型</span><span>管理员权限</span><span>状态</span><span>域 / 计算机</span><span>所属组</span><span>上次登录</span></div>
              {visibleAccounts.map((item) => (
                <article className="account-list-row" key={`${item.domain}-${item.name}`}>
                  <span title={item.name}><UserRound size={14} /><b>{item.name}</b><small>{item.displayName || '—'}</small></span>
                  <span>{typeLabel(item.accountType)}</span>
                  <span><em className={item.administrator ? 'is-admin' : ''}>{item.administrator ? '管理员' : '标准账户'}</em></span>
                  <span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已禁用'}</em></span>
                  <span title={[item.domain, item.computer].filter(Boolean).join(' / ')}>{item.domain || item.computer || '—'}</span>
                  <span title={groupLabel(item.groups)}>{groupLabel(item.groups)}</span>
                  <span title={item.lastLogin || ''}>{formatTime(item.lastLogin)}</span>
                </article>
              ))}
            </div>
          ) : <div className="app-control-empty"><Users size={25} /><strong>没有找到本地账户</strong><span>请确认 Agent 在线，并具有读取本机账户信息的权限。</span></div>}
        </>
      )}
    </section>
  )
}