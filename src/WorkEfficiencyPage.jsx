import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, BriefcaseBusiness, Clock3, Gauge, LoaderCircle, Monitor, RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react'
import { fetchDeviceActivity } from './api'
import { aiToolInfoFromEvent } from './aiToolAudit'
import './application-control.css'
import './work-efficiency.css'

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}

const CATEGORY_META = [
  { key: 'office', label: '日常办公', color: '#3f7edb', productive: true },
  { key: 'development', label: '开发工具', color: '#4f9f72', productive: true },
  { key: 'design', label: '设计工具', color: '#9a67c7', productive: true },
  { key: 'ai', label: 'AI辅助', color: '#8b5cb0', productive: true },
  { key: 'communication', label: '沟通协作', color: '#e5a33f', productive: false },
  { key: 'browser', label: '浏览器', color: '#35aaba', productive: false },
  { key: 'media', label: '媒体娱乐', color: '#db6d63', productive: false },
  { key: 'other', label: '其他应用', color: '#8593a7', productive: false },
]

const summarizeStatus = (heartbeats, date) => {
  const dayStart = new Date(`${date}T00:00:00+08:00`).getTime()
  const nextDay = new Date(`${date}T00:00:00+08:00`).getTime() + 86400000
  const dayEnd = Math.min(Date.now(), nextDay)
  let onlineSeconds = 0
  let awaySeconds = 0
  const sorted = [...(heartbeats || [])].sort((left, right) => new Date(left.receivedAt) - new Date(right.receivedAt))
  sorted.forEach((heartbeat, index) => {
    const received = new Date(heartbeat.receivedAt).getTime()
    if (received < dayStart || received > dayEnd) return
    const nextReceived = index + 1 < sorted.length ? new Date(sorted[index + 1].receivedAt).getTime() : dayEnd
    const end = Math.min(nextReceived, received + 90000, dayEnd)
    const seconds = Math.max(0, (end - received) / 1000)
    if (heartbeat.active) onlineSeconds += seconds
    else awaySeconds += seconds
  })
  return { onlineSeconds, awaySeconds }
}

export default function WorkEfficiencyPage({ devices = [], scopeName = '' }) {
  const [date, setDate] = useState(localDateKey())
  const [activityGroups, setActivityGroups] = useState([])
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [updatedAt, setUpdatedAt] = useState(null)
  const deviceKey = devices.map((device) => device.id).join(',')

  useEffect(() => {
    if (!devices.length) {
      setActivityGroups([])
      setStatus('success')
      return undefined
    }
    let active = true
    let controller = null
    const load = async (initial = false) => {
      controller?.abort()
      controller = new AbortController()
      if (initial) setStatus('loading')
      setError('')
      try {
        const groups = await Promise.all(devices.map((device) => fetchDeviceActivity(device.id, date, controller.signal)))
        if (!active) return
        setActivityGroups(groups)
        setUpdatedAt(new Date())
        setStatus('success')
      } catch (loadError) {
        if (!active || loadError.name === 'AbortError') return
        setError(loadError.message || '工作效率数据加载失败')
        setStatus('error')
      }
    }
    load(true)
    const timer = date === localDateKey() ? window.setInterval(() => load(false), 30000) : null
    return () => {
      active = false
      controller?.abort()
      if (timer) window.clearInterval(timer)
    }
  }, [date, deviceKey, reloadKey])

  const summary = useMemo(() => {
    const categorySeconds = Object.fromEntries(CATEGORY_META.map((item) => [item.key, 0]))
    const rows = activityGroups.map((group, index) => {
      const activities = (group.activities || []).filter((activity) => activity.active !== 0)
      const appTotals = new Map()
      activities.forEach((activity) => {
        const seconds = Math.max(0, Number(activity.durationSeconds || 0))
        const isAIActivity = aiToolInfoFromEvent(activity.windowTitle, activity.appName, activity.processName).isAI
        const category = isAIActivity ? 'ai' : categorySeconds[activity.category] === undefined ? 'other' : activity.category
        categorySeconds[category] += seconds
        appTotals.set(activity.appName || '未知应用', (appTotals.get(activity.appName || '未知应用') || 0) + seconds)
      })
      const statusSeconds = summarizeStatus(group.heartbeats, date)
      const productiveSeconds = activities.reduce((total, activity) => {
        const isAIActivity = aiToolInfoFromEvent(activity.windowTitle, activity.appName, activity.processName).isAI
        return total + (isAIActivity || ['office', 'development', 'design'].includes(activity.category) ? Number(activity.durationSeconds || 0) : 0)
      }, 0)
      const appSeconds = activities.reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0)
      const topApp = [...appTotals.entries()].sort((left, right) => right[1] - left[1])[0]
      return {
        id: group.device?.id || devices[index]?.id || `${index}`,
        name: group.device?.employeeName || group.device?.name || devices[index]?.name || `终端 ${index + 1}`,
        deviceName: group.device?.name || devices[index]?.name || `终端 ${index + 1}`,
        onlineSeconds: statusSeconds.onlineSeconds,
        awaySeconds: statusSeconds.awaySeconds,
        productiveSeconds,
        appSeconds,
        efficiency: appSeconds ? Math.round((productiveSeconds / appSeconds) * 100) : 0,
        topApp: topApp?.[0] || '暂无应用数据',
      }
    })
    const totalAppSeconds = rows.reduce((total, row) => total + row.appSeconds, 0)
    const productiveSeconds = rows.reduce((total, row) => total + row.productiveSeconds, 0)
    const onlineSeconds = rows.reduce((total, row) => total + row.onlineSeconds, 0)
    const awaySeconds = rows.reduce((total, row) => total + row.awaySeconds, 0)
    return {
      categorySeconds,
      totalAppSeconds,
      productiveSeconds,
      onlineSeconds,
      awaySeconds,
      efficiency: totalAppSeconds ? Math.round((productiveSeconds / totalAppSeconds) * 100) : 0,
      rows: rows.sort((left, right) => right.efficiency - left.efficiency),
    }
  }, [activityGroups, date, deviceKey])

  const maxCategorySeconds = Math.max(1, ...Object.values(summary.categorySeconds))
  return (
    <section className="work-efficiency-page" aria-label={`${scopeName || '当前范围'}的工作效率`}>
      <header className="efficiency-head">
        <div><span><Gauge size={19} /></span><div><h2>工作效率</h2><p>{scopeName || '当前范围'} · 基于终端活跃时长和应用分类</p></div></div>
        <div className="efficiency-actions">
          {updatedAt && <span><Clock3 size={12} />更新于 {updatedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>}
          <input type="date" value={date} max={localDateKey()} onChange={(event) => setDate(event.target.value)} />
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button>
        </div>
      </header>

      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在计算工作效率...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="efficiency-stats">
            <article><span className="is-blue"><Gauge size={18} /></span><div><small>综合效率指数</small><b>{summary.efficiency}%</b></div></article>
            <article><span className="is-cyan"><Activity size={18} /></span><div><small>活跃时长</small><b>{formatDuration(summary.onlineSeconds)}</b></div></article>
            <article><span className="is-green"><BriefcaseBusiness size={18} /></span><div><small>高效应用时长</small><b>{formatDuration(summary.productiveSeconds)}</b></div></article>
            <article><span className="is-red"><Monitor size={18} /></span><div><small>覆盖终端</small><b>{devices.length}</b></div></article>
          </div>
          <div className="efficiency-grid">
            <section className="efficiency-panel category-panel">
              <header><BarChart3 size={16} /><div><strong>应用分类占比</strong><small>AI辅助应用也计入高效时长</small></div></header>
              <div className="category-bars">
                {CATEGORY_META.map((item) => {
                  const seconds = summary.categorySeconds[item.key]
                  const percent = summary.totalAppSeconds ? Math.round((seconds / summary.totalAppSeconds) * 100) : 0
                  return <div className="category-bar-row" key={item.key}><div><span><i style={{ background: item.color }} />{item.label}{item.productive && <em>高效</em>}</span><b>{formatDuration(seconds)} · {percent}%</b></div><div className="category-bar-track"><i style={{ width: `${(seconds / maxCategorySeconds) * 100}%`, background: item.color }} /></div></div>
                })}
              </div>
            </section>
            <section className="efficiency-panel ranking-panel">
              <header><TrendingUp size={16} /><div><strong>终端效率排行</strong><small>高效应用占比由办公、开发、设计、AI辅助应用计算</small></div></header>
              <div className="efficiency-table">
                <div className="efficiency-row is-head"><span>员工 / 终端</span><span>活跃时长</span><span>高效应用</span><span>效率</span><span>主要应用</span></div>
                {summary.rows.length ? summary.rows.map((row) => <div className="efficiency-row" key={row.id}><span><b>{row.name}</b><small>{row.deviceName}</small></span><span>{formatDuration(row.onlineSeconds)}</span><span>{formatDuration(row.productiveSeconds)}</span><span><em className={row.efficiency >= 60 ? 'is-good' : row.efficiency >= 30 ? 'is-mid' : 'is-low'}>{row.efficiency}%</em></span><span title={row.topApp}>{row.topApp}</span></div>) : <div className="efficiency-empty">暂无可统计的应用活动</div>}
              </div>
            </section>
            <section className="efficiency-panel formula-panel">
              <header><Gauge size={16} /><div><strong>计算说明</strong><small>当前版本使用可解释的应用分类口径</small></div></header>
              <p>综合效率指数 = 日常办公、开发工具、设计工具、AI辅助应用使用时长 ÷ 全部活跃应用使用时长。AI辅助包括 ChatGPT、Cursor、Claude、DeepSeek、豆包、千问、元宝、Mimo 等已识别工具。沟通协作、普通浏览器、媒体娱乐和其他应用会单独统计。</p>
            </section>
          </div>
        </>
      )}
    </section>
  )
}
