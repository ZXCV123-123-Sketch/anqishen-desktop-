import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock3, LoaderCircle, Monitor, Moon, RefreshCw, Timer, Users } from 'lucide-react'
import { fetchOvertimeAnalysis } from './api'
import './application-control.css'
import './overtime.css'

const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return value > 0 ? `${Math.max(1, Math.round(value))}秒` : '0秒'
}

const formatTime = (value) => value ? new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
const DAY_PARTS = [
  { key: 'morning', label: '上午', start: 0, end: 12 * 60 },
  { key: 'midday', label: '午间', start: 12 * 60, end: 14 * 60 },
  { key: 'afternoon', label: '下午', start: 14 * 60, end: 19 * 60 },
  { key: 'evening', label: '晚间', start: 19 * 60, end: 24 * 60 },
]
const dayPartSummary = (day) => {
  const dayStart = new Date(`${day.date}T00:00:00+08:00`).getTime()
  const totals = Object.fromEntries(DAY_PARTS.map((part) => [part.key, 0]))
  ;(day.intervals || []).forEach((interval) => {
    const start = new Date(interval.startAt).getTime()
    const end = new Date(interval.endAt).getTime()
    DAY_PARTS.forEach((part) => {
      const rangeStart = dayStart + part.start * 60000
      const rangeEnd = dayStart + part.end * 60000
      totals[part.key] += Math.max(0, Math.min(end, rangeEnd) - Math.max(start, rangeStart)) / 1000
    })
  })
  return DAY_PARTS.filter((part) => totals[part.key] > 0).map((part) => `${part.label} ${formatDuration(totals[part.key])}`)
}
const intervalLabel = (interval) => `${formatTime(interval.startAt)}–${formatTime(interval.endAt)}`
const RANGES = [7, 14, 30]
const emptyData = { items: [], stats: { devices: 0, overtimeEmployees: 0, totalOvertimeSeconds: 0, averageOvertimeSeconds: 0 } }

export default function OvertimePage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
  const [morningStart, setMorningStart] = useState('09:00')
  const [morningEnd, setMorningEnd] = useState('12:00')
  const [afternoonStart, setAfternoonStart] = useState('14:00')
  const [afternoonEnd, setAfternoonEnd] = useState('19:00')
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
    fetchOvertimeAnalysis(devices.map((device) => device.id), days, { morningStart, morningEnd, afternoonStart, afternoonEnd }).then((result) => {
      if (!active) return
      setData(result)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '加班数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [days, morningStart, morningEnd, afternoonStart, afternoonEnd, deviceKey, reloadKey])

  const dailySummary = useMemo(() => data.items.flatMap((item) => (item.daily || []).map((day) => ({ ...day, name: item.employeeName || item.deviceName }))).sort((left, right) => right.seconds - left.seconds).slice(0, 6), [data.items])

  return (
    <section className="overtime-page">
      <header className="overtime-head">
        <div><span><Moon size={19} /></span><div><h2>员工加班</h2><p>{scopeName || '当前范围'} · 标准工作时段之外的活跃应用使用参考</p></div></div>
        <div className="overtime-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<label>上午上班<input aria-label="上午上班" type="time" value={morningStart} onChange={(event) => setMorningStart(event.target.value)} /></label><label>上午下班<input aria-label="上午下班" type="time" value={morningEnd} onChange={(event) => setMorningEnd(event.target.value)} /></label><label>下午上班<input aria-label="下午上班" type="time" value={afternoonStart} onChange={(event) => setAfternoonStart(event.target.value)} /></label><label>下午下班<input aria-label="下午下班" type="time" value={afternoonEnd} onChange={(event) => setAfternoonEnd(event.target.value)} /></label><button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="overtime-disclaimer"><AlertTriangle size={15} /><span>加班时长按活跃应用使用时间估算，不代表正式考勤、审批或工时结算结果。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在分析加班时长...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="overtime-stats">
            <article className="is-blue"><span><Timer size={18} /></span><div><small>加班总时长</small><b>{formatDuration(data.stats.totalOvertimeSeconds)}</b></div></article>
            <article className="is-amber"><span><Users size={18} /></span><div><small>加班人数</small><b>{data.stats.overtimeEmployees}</b></div></article>
            <article className="is-green"><span><Clock3 size={18} /></span><div><small>人均加班</small><b>{formatDuration(data.stats.averageOvertimeSeconds)}</b></div></article>
            <article className="is-gray"><span><Monitor size={18} /></span><div><small>分析终端</small><b>{data.stats.devices}</b></div></article>
          </div>
          <div className="overtime-grid">
            <section className="overtime-panel overtime-ranking">
              <header><Moon size={16} /><div><strong>加班人员</strong><small>工作日按 {morningStart}–{morningEnd}、{afternoonStart}–{afternoonEnd}，午休不计加班，周末全天计入</small></div></header>
              <div className="overtime-table">
                <div className="overtime-row is-head"><span>员工 / 终端</span><span>加班时长</span><span>加班天数</span><span>最晚结束</span><span>最近加班时段</span></div>
                {data.items.length ? data.items.map((item) => <div className="overtime-row" key={item.id}><span><b>{item.employeeName || item.deviceName}</b><small>{item.deviceName}</small></span><span className="overtime-value">{formatDuration(item.overtimeSeconds)}</span><span>{item.overtimeDays} 天</span><span>{formatTime(item.latestEndedAt)}</span><span className="overtime-days">{item.daily.slice(0, 3).map((day) => <div className="overtime-day-item" key={day.date}><em>{day.date.slice(5)} · {formatDuration(day.seconds)}</em><small>{dayPartSummary(day).join(' · ')}</small><details><summary>查看时段（{day.intervals.length}）</summary><div className="overtime-interval-chips">{day.intervals.map((interval, index) => <span key={`${interval.startAt}-${index}`}>{intervalLabel(interval)}</span>)}</div></details></div>)}</span></div>) : <div className="overtime-empty">当前周期暂无加班记录</div>}
              </div>
            </section>
            <section className="overtime-panel overtime-highlights">
              <header><Timer size={16} /><div><strong>加班日期排行</strong><small>按单日加班时长排序</small></div></header>
              {dailySummary.length ? <div className="overtime-highlight-list">{dailySummary.map((day, index) => <div key={`${day.name}-${day.date}`}><span>{index + 1}</span><div><b>{day.name}</b><small>{day.date} · {dayPartSummary(day).join(' · ')}</small></div><em>{formatDuration(day.seconds)}</em></div>)}</div> : <div className="overtime-empty">暂无加班日期数据</div>}
            </section>
          </div>
        </>
      )}
    </section>
  )
}
