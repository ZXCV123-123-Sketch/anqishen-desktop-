import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock3, LoaderCircle, Monitor, Moon, PowerOff, RefreshCw, Sun, Timer } from 'lucide-react'
import { fetchUnshutdownAnalysis } from './api'
import './application-control.css'
import './unshutdown.css'

const RANGES = [7, 14, 30]
const emptyData = { items: [], stats: { devices: 0, unshutdownDevices: 0, unshutdownNights: 0, lastDetectedAt: null } }
const formatTime = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
const formatDateTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatIntervals = (intervals = []) => {
  if (!intervals.length) return ''
  const labels = intervals.map((interval) => `${formatTime(interval.startAt)}–${formatTime(interval.endAt)}`)
  if (labels.length <= 2) return labels.join('、')
  return `${labels[0]}、${labels[1]} 等${labels.length}段`
}

export default function UnshutdownPage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
  const [nightStart, setNightStart] = useState('22:00')
  const [nightEnd, setNightEnd] = useState('06:00')
  const [data, setData] = useState(emptyData)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const deviceKey = devices.map((device) => device.id).join(',')

  useEffect(() => {
    if (!devices.length) {
      setData(emptyData)
      setStatus('success')
      return undefined
    }
    let active = true
    setStatus('loading')
    setError('')
    fetchUnshutdownAnalysis(devices.map((device) => device.id), days, nightStart, nightEnd).then((result) => {
      if (!active) return
      setData(result)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '终端未关机数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [days, nightStart, nightEnd, deviceKey, reloadKey])

  const recentEvents = useMemo(() => data.items.flatMap((item) => item.events.map((event) => ({ ...event, name: item.employeeName || item.deviceName, deviceName: item.deviceName }))).sort((left, right) => right.date.localeCompare(left.date)).slice(0, 8), [data.items])

  return (
    <section className="unshutdown-page">
      <header className="unshutdown-head">
        <div><span><PowerOff size={19} /></span><div><h2>终端未关机</h2><p>{scopeName || '当前范围'} · 夜间心跳和活动证据检测</p></div></div>
        <div className="unshutdown-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<label><Moon size={12} />夜间开始<input aria-label="夜间开始" type="time" value={nightStart} onChange={(event) => setNightStart(event.target.value)} /></label><label><Sun size={12} />夜间结束<input aria-label="夜间结束" type="time" value={nightEnd} onChange={(event) => setNightEnd(event.target.value)} /></label><button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="unshutdown-disclaimer"><AlertTriangle size={15} /><span>未关机记录依据 Agent 夜间心跳和应用活动推断，不能完全等同于设备电源状态。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在检测终端未关机记录...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="unshutdown-stats">
            <article className="is-red"><span><PowerOff size={18} /></span><div><small>未关机终端</small><b>{data.stats.unshutdownDevices}</b></div></article>
            <article className="is-amber"><span><Moon size={18} /></span><div><small>未关机夜次</small><b>{data.stats.unshutdownNights}</b></div></article>
            <article className="is-blue"><span><Clock3 size={18} /></span><div><small>最近发现</small><b>{data.stats.lastDetectedAt ? formatTime(data.stats.lastDetectedAt) : '无'}</b></div></article>
            <article className="is-gray"><span><Monitor size={18} /></span><div><small>分析终端</small><b>{data.stats.devices}</b></div></article>
          </div>
          <div className="unshutdown-grid">
            <section className="unshutdown-panel ranking">
              <header><PowerOff size={16} /><div><strong>未关机终端</strong><small>夜间检测范围 {nightStart}–次日 {nightEnd}</small></div></header>
              <div className="unshutdown-table">
                <div className="unshutdown-row is-head"><span>员工 / 终端</span><span>未关机夜次</span><span>最近发现</span><span>夜间在线时段</span></div>
                {data.items.length ? data.items.map((item) => <div className="unshutdown-row" key={item.id}><span><b>{item.employeeName || item.deviceName}</b><small>{item.deviceName}</small></span><span>{item.unshutdownDays} 夜</span><span>{formatDateTime(item.lastDetectedAt)}</span><span className="unshutdown-intervals">{item.events.slice(0, 3).map((event) => <em key={event.date} title={formatIntervals(event.intervals)}>{event.date.slice(5)} {formatIntervals(event.intervals)}</em>)}</span></div>) : <div className="unshutdown-empty">当前周期未发现终端未关机</div>}
              </div>
            </section>
            <section className="unshutdown-panel timeline">
              <header><Timer size={16} /><div><strong>最近未关机记录</strong><small>按夜间日期倒序</small></div></header>
              {recentEvents.length ? <div className="unshutdown-timeline">{recentEvents.map((event) => <div key={`${event.deviceName}-${event.date}`}><span><Moon size={12} /></span><div><b>{event.name}</b><small>{event.date} · {formatIntervals(event.intervals)}</small></div></div>)}</div> : <div className="unshutdown-empty">暂无夜间在线记录</div>}
            </section>
          </div>
        </>
      )}
    </section>
  )
}
