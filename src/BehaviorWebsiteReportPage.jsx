import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Clock3, Globe2, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, TrendingUp, Users } from 'lucide-react'
import { fetchBehaviorWebsiteReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { activities: 0, recognizedActivities: 0, visits: 0, websites: 0, devices: 0, users: 0, durationSeconds: 0, recognizedDurationSeconds: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function BehaviorWebsiteReportPage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
  const [keyword, setKeyword] = useState('')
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
    const timer = window.setTimeout(() => {
      setStatus('loading')
      setError('')
      fetchBehaviorWebsiteReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || '网站访问报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topDomains = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxVisits = Math.max(1, ...topDomains.map((item) => item.visits))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendActivities = Math.max(1, ...trend.map((day) => day.activities))

  return (
    <section className="behavior-website-report">
      <header className="behavior-report-head">
        <div><span><Globe2 size={19} /></span><div><h2>浏览网站</h2><p>{scopeName || '当前范围'} · 浏览器活动、网站识别和趋势汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>近 {days} 天共采集 <b>{data.stats.activities}</b> 次浏览器活动，其中 <b>{data.stats.recognizedActivities}</b> 次能从窗口标题识别域名。无域名的记录只计入活动趋势，不进入网站排行。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成网站访问报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><Activity size={18} /></span><div><small>浏览器活动</small><b>{data.stats.activities}</b></div></article>
            <article><span className="is-cyan"><TrendingUp size={18} /></span><div><small>可识别网站</small><b>{data.stats.websites}</b></div></article>
            <article><span className="is-green"><Users size={18} /></span><div><small>使用员工</small><b>{data.stats.users}</b></div></article>
            <article><span className="is-red"><Clock3 size={18} /></span><div><small>浏览器时长</small><b>{formatDuration(data.stats.durationSeconds)}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索域名、窗口标题或浏览器" /></label><span><Monitor size={13} />使用终端：{data.stats.devices} 台</span></div>
          {data.stats.activities ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Globe2 size={16} /><div><strong>可识别网站排行</strong><small>仅统计窗口标题中能识别域名的浏览器活动</small></div></header>
                {data.items.length ? <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>网站</span><span>访问次数</span><span>访问时长</span><span>员工 / 终端</span><span>最近访问</span><span>最近窗口标题</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.domain}><span><b>{item.domain}</b></span><span>{item.visits}</span><span>{formatDuration(item.durationSeconds)}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{formatTime(item.lastVisitedAt)}</span><span title={item.sampleTitle}>{item.sampleTitle || '—'}</span></div>)}
                </div> : <div className="behavior-panel-empty"><Globe2 size={22} /><strong>暂无可识别的网站域名</strong><span>已有浏览器活动，但窗口标题中没有域名信息。</span></div>}
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>访问次数 Top 6</strong><small>按可识别网站访问次数统计</small></div></header>
                {data.items.length ? <div className="behavior-top-list">
                  {topDomains.map((item, index) => <div key={item.domain}><span>{index + 1}</span><div><b>{item.domain}</b><i><em style={{ width: `${(item.visits / maxVisits) * 100}%` }} /></i></div><em>{item.visits} 次</em></div>)}
                </div> : <div className="behavior-panel-empty"><BarChart3 size={22} /><strong>暂无网站排行</strong><span>识别到域名后会显示在这里。</span></div>}
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日网页活动趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · ${day.activities} 次浏览器活动 · ${day.visits} 次可识别网站访问 · ${formatDuration(day.durationSeconds)}`}><div><i style={{ height: `${Math.max(3, (day.activities / maxTrendActivities) * 100)}%` }} /></div><b>{day.activities}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><Globe2 size={25} /><strong>暂无浏览器活动</strong><span>Agent 采集到浏览器窗口活动后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
