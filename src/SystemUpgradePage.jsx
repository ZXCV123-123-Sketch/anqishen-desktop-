import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowUpCircle, CheckCircle2, Clock3, Download, HardDrive, History, LoaderCircle, Monitor, RefreshCw, Search, Server, ShieldAlert, Wifi, WifiOff, XCircle } from 'lucide-react'
import { batchUpgradeAgents, fetchSystemUpgrade } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './system-upgrade.css'

const STATUS_META = {
  pending: { label: '等待领取', tone: 'pending', Icon: Clock3 },
  delivered: { label: '正在升级', tone: 'processing', Icon: LoaderCircle },
  succeeded: { label: '升级成功', tone: 'success', Icon: CheckCircle2 },
  failed: { label: '升级失败', tone: 'error', Icon: XCircle },
  expired: { label: '已过期', tone: 'error', Icon: AlertTriangle },
}
const VERSION_STATE = {
  current: { label: '已是最新', tone: 'current' },
  outdated: { label: '需要升级', tone: 'outdated' },
  unknown: { label: '版本未知', tone: 'unknown' },
}
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatBytes = (value) => {
  const bytes = Number(value || 0)
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function SystemUpgradePage() {
  const [data, setData] = useState({ consoleVersion: '', latestPackage: null, devices: [], commands: [], versionCounts: {}, stats: {} })
  const [status, setStatus] = useState('loading')
  const [tab, setTab] = useState('devices')
  const [keyword, setKeyword] = useState('')
  const [deviceFilter, setDeviceFilter] = useState('all')
  const [selectedIds, setSelectedIds] = useState([])
  const [confirmTargets, setConfirmTargets] = useState(null)
  const [upgrading, setUpgrading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const load = async (silent = false) => {
    if (!silent) setStatus('loading')
    setError('')
    try {
      const result = await fetchSystemUpgrade()
      setData(result)
      setStatus('success')
      setSelectedIds((current) => current.filter((id) => result.devices.some((device) => device.id === id && device.state !== 'revoked')))
    } catch (loadError) {
      setError(loadError.message || '升级信息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { load() }, [reloadKey])
  useEffect(() => {
    const timer = window.setInterval(() => load(true), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const filteredDevices = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.devices.filter((device) => {
      if (deviceFilter === 'outdated' && device.versionState !== 'outdated') return false
      if (deviceFilter === 'current' && device.versionState !== 'current') return false
      if (deviceFilter === 'upgrading' && !['pending', 'delivered'].includes(device.upgradeState)) return false
      if (deviceFilter === 'online' && device.state !== 'online') return false
      if (deviceFilter === 'offline' && device.state !== 'offline') return false
      if (!query) return true
      return [device.name, device.computerName, device.departmentName, device.employeeName, device.agentVersion, device.ip, device.os].filter(Boolean).join(' ').toLowerCase().includes(query)
    })
  }, [data.devices, deviceFilter, keyword])

  const selectableDevices = filteredDevices.filter((device) => device.state !== 'revoked')
  const selectedCount = selectedIds.length
  const allVisibleSelected = selectableDevices.length > 0 && selectableDevices.every((device) => selectedIds.includes(device.id))
  const selectedDevices = data.devices.filter((device) => selectedIds.includes(device.id))
  const outdatedIds = data.devices.filter((device) => device.versionState === 'outdated' && device.state !== 'revoked').map((device) => device.id)

  const toggleDevice = (deviceId) => setSelectedIds((current) => current.includes(deviceId) ? current.filter((id) => id !== deviceId) : [...current, deviceId])
  const toggleAllVisible = () => setSelectedIds(allVisibleSelected ? selectedIds.filter((id) => !selectableDevices.some((device) => device.id === id)) : [...new Set([...selectedIds, ...selectableDevices.map((device) => device.id)])])
  const askUpgrade = (devices) => { if (devices.length) setConfirmTargets(devices) }
  const upgrade = async () => {
    if (!confirmTargets?.length) return
    setUpgrading(true)
    setError('')
    try {
      const result = await batchUpgradeAgents(confirmTargets.map((device) => device.id))
      setNotice(`已向 ${result.count} 台终端下发 Agent ${result.meta?.version || ''} 升级指令${result.meta?.pushed ? `，${result.meta.pushed} 台已通过 WebSocket 实时推送` : ''}`)
      setConfirmTargets(null)
      setSelectedIds([])
      await load(true)
      window.setTimeout(() => setNotice(''), 3200)
    } catch (upgradeError) {
      setError(upgradeError.message || '批量升级失败')
    } finally {
      setUpgrading(false)
    }
  }

  return (
    <section className="application-control-page system-upgrade-page">
      <header className="app-control-head">
        <div><span><ArrowUpCircle size={19} /></span><div><h2>系统升级</h2><p>集中查看 Agent 版本分布、批量下发升级并跟踪升级结果</p></div></div>
        <div className="system-upgrade-head-actions"><span>每 15 秒自动刷新</span><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />立即刷新</button></div>
      </header>
      {notice && <div className="system-upgrade-notice"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="system-upgrade-error"><ShieldAlert size={14} />{error}</div>}
      {status === 'loading' ? <div className="system-upgrade-state"><LoaderCircle size={26} className="login-spinner" /><strong>正在读取版本和升级信息...</strong></div> : status === 'error' ? <div className="system-upgrade-state is-error"><ShieldAlert size={26} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : <>
        <div className="system-upgrade-versions">
          <article className="is-console"><span><Server size={18} /></span><div><small>管理控制台</small><strong>v{data.consoleVersion || '—'}</strong><em>当前运行版本</em></div></article>
          <article className={data.latestPackage ? 'is-package' : 'is-missing'}><span><HardDrive size={18} /></span><div><small>最新 Agent 安装包</small><strong>{data.latestPackage ? `v${data.latestPackage.version}` : '尚未生成'}</strong><em>{data.latestPackage ? `${formatBytes(data.latestPackage.size)} · ${formatDate(data.latestPackage.updatedAt)}` : '请先执行 Agent 打包脚本'}</em></div>{data.latestPackage && <a href="/api/agent-package" title="下载最新 Agent 安装包"><Download size={14} />下载</a>}</article>
          <article className="is-distribution"><span><Monitor size={18} /></span><div><small>版本分布</small><strong>{Object.keys(data.versionCounts || {}).length} 个版本</strong><em>{Object.entries(data.versionCounts || {}).map(([version, count]) => `${version}：${count}`).join(' · ') || '暂无版本数据'}</em></div></article>
        </div>
        <div className="system-upgrade-stats">
          <article><small>终端总数</small><b>{data.stats.total || 0}</b><span>在线 {data.stats.online || 0}</span></article>
          <article className="is-good"><small>已是最新</small><b>{data.stats.current || 0}</b><span>版本一致</span></article>
          <article className="is-warn"><small>需要升级</small><b>{data.stats.outdated || 0}</b><span>版本落后</span></article>
          <article className="is-process"><small>升级中</small><b>{data.stats.upgrading || 0}</b><span>等待结果</span></article>
        </div>
        <div className="system-upgrade-tabs"><button type="button" className={tab === 'devices' ? 'is-active' : ''} onClick={() => setTab('devices')}><Monitor size={13} />终端升级</button><button type="button" className={tab === 'history' ? 'is-active' : ''} onClick={() => setTab('history')}><History size={13} />升级记录</button></div>
        {tab === 'devices' ? <>
          <div className="system-upgrade-toolbar">
            <label><Search size={13} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索终端、员工、部门、IP 或版本" /></label>
            <select value={deviceFilter} onChange={(event) => setDeviceFilter(event.target.value)} aria-label="终端升级筛选"><option value="all">全部终端</option><option value="outdated">需要升级</option><option value="current">已是最新</option><option value="upgrading">升级中</option><option value="online">在线</option><option value="offline">离线</option></select>
            <button type="button" className="secondary" onClick={toggleAllVisible} disabled={!selectableDevices.length}>{allVisibleSelected ? '取消全选' : '全选当前'}</button>
            <button type="button" className="secondary" onClick={() => setSelectedIds(outdatedIds)} disabled={!outdatedIds.length}>选择落后终端</button>
            <button type="button" onClick={() => askUpgrade(selectedDevices)} disabled={!selectedCount || !data.latestPackage}>{selectedCount ? `升级已选（${selectedCount}）` : '批量升级'}</button>
          </div>
          <div className="system-upgrade-table">
            <header><span><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label="全选终端" /></span><span>终端信息</span><span>所属部门 / 员工</span><span>当前版本</span><span>升级状态</span><span>在线状态</span><span>操作</span></header>
            <div className="system-upgrade-table-body">
              {filteredDevices.length === 0 ? <div className="system-upgrade-empty"><Monitor size={25} /><strong>没有符合条件的终端</strong></div> : filteredDevices.map((device) => {
                const versionState = VERSION_STATE[device.versionState] || VERSION_STATE.unknown
                const upgradeState = STATUS_META[device.upgradeState]
                return <div className={`system-upgrade-row${selectedIds.includes(device.id) ? ' is-selected' : ''}`} key={device.id}>
                  <span><input type="checkbox" checked={selectedIds.includes(device.id)} onChange={() => toggleDevice(device.id)} disabled={device.state === 'revoked'} aria-label={`选择 ${device.name}`} /></span>
                  <span className="system-upgrade-device"><b>{device.name}</b><small>{device.computerName || device.ip || '未上报电脑名'} · {device.os || '系统未知'}</small></span>
                  <span className="system-upgrade-owner"><b>{device.departmentName}</b><small>{device.employeeName || '当前无员工登录'}</small></span>
                  <span><em className={`system-upgrade-version is-${versionState.tone}`}>{device.agentVersion || '未上报'}</em><small>{device.targetVersion ? `目标 ${device.targetVersion}` : '目标版本未知'}</small></span>
                  <span>{upgradeState ? <em className={`system-upgrade-command is-${upgradeState.tone}`}>{upgradeState.label}</em> : <em className="system-upgrade-command">未升级</em>}</span>
                  <span className={device.state === 'online' ? 'system-upgrade-online' : 'system-upgrade-offline'}>{device.state === 'online' ? <Wifi size={12} /> : <WifiOff size={12} />}{device.state === 'online' ? '在线' : device.state === 'revoked' ? '已吊销' : '离线'}</span>
                  <span><button type="button" className="system-upgrade-row-action" disabled={!data.latestPackage || device.state === 'revoked' || ['pending', 'delivered'].includes(device.upgradeState)} onClick={() => askUpgrade([device])}><ArrowUpCircle size={12} />{['pending', 'delivered'].includes(device.upgradeState) ? '升级中' : '升级'}</button></span>
                </div>
              })}
            </div>
          </div>
        </> : <div className="system-upgrade-history">
          <header><span>终端</span><span>目标版本</span><span>执行状态</span><span>下发人</span><span>发起时间</span><span>完成时间</span><span>说明</span></header>
          <div>
            {data.commands.length === 0 ? <div className="system-upgrade-empty"><History size={25} /><strong>还没有 Agent 升级记录</strong></div> : data.commands.map((command) => {
              const state = STATUS_META[command.status] || STATUS_META.pending
              return <div className="system-upgrade-history-row" key={command.id}><span><b>{command.deviceName}</b><small>{command.departmentName}</small></span><span>{command.payload?.version || '—'}</span><span><em className={`system-upgrade-command is-${state.tone}`}>{state.label}</em></span><span>{command.createdByName}</span><span>{formatDate(command.createdAt)}</span><span>{formatDate(command.completedAt)}</span><span>{command.errorMessage || command.result?.message || '—'}</span></div>
            })}
          </div>
        </div>}
      </>}
      {confirmTargets && <DialogShell title="确认升级 Agent" description={`目标版本 v${data.latestPackage?.version || '—'}`} onClose={() => !upgrading && setConfirmTargets(null)} className="system-upgrade-confirm"><div className="system-upgrade-confirm-body"><div><ArrowUpCircle size={24} /></div><strong>将向 {confirmTargets.length} 台终端下发升级指令</strong><p>在线终端会立即收到指令，离线终端会在有效期内上线后领取。升级过程中请保持 Agent 服务运行。</p><ul>{confirmTargets.slice(0, 6).map((device) => <li key={device.id}><span>{device.name}</span><small>{device.agentVersion || '版本未知'} → {data.latestPackage?.version}</small></li>)}{confirmTargets.length > 6 && <li><span>其余 {confirmTargets.length - 6} 台终端</span></li>}</ul>{error && <em><ShieldAlert size={13} />{error}</em>}<footer><button type="button" className="secondary" onClick={() => setConfirmTargets(null)} disabled={upgrading}>取消</button><button type="button" onClick={upgrade} disabled={upgrading}>{upgrading ? <LoaderCircle size={14} className="login-spinner" /> : <ArrowUpCircle size={14} />}{upgrading ? '正在下发' : '确认升级'}</button></footer></div></DialogShell>}
    </section>
  )
}