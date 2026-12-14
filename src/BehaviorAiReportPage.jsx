import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Bot, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, Sparkles, TrendingUp } from 'lucide-react'
import { fetchBehaviorAiReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { activities: 0, tools: 0, devices: 0, users: 0, durationSeconds: 0, webActivities: 0, desktopActivities: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function BehaviorAiReportPage({ devices = [], scopeName = '' }) {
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
      fetchBehaviorAiReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || 'AI工具使用报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topTools = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxActivities = Math.max(1, ...topTools.map((item) => item.activities))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendActivities = Math.max(1, ...trend.map((day) => day.activities))

  return (
    <section className="behavior-website-report behavior-ai-report">
      <header className="behavior-report-head">
        <div><span><Sparkles size={19} /></span><div><h2>AI工具使用</h2><p>{scopeName || '当前范围'} · AI工具使用次数、时长和人员汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>报表根据应用、进程和窗口标题识别 AI 工具使用，不采集聊天内容、输入提示词或模型回复。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成 AI 工具使用报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><Bot size={18} /></span><div><small>AI活动</small><b>{data.stats.activities}</b></div></article>
            <article><span className="is-cyan"><TrendingUp size={18} /></span><div><small>AI工具</small><b>{data.stats.tools}</b></div></article>
            <article><span className="is-green"><Sparkles size={18} /></span><div><small>网页 / 桌面</small><b>{data.stats.webActivities} / {data.stats.desktopActivities}</b></div></article>
            <article><span className="is-red"><Clock3 size={18} /></span><div><small>使用时长</small><b>{formatDuration(data.stats.durationSeconds)}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索AI工具、窗口标题或设备" /></label><span><Monitor size={13} />{data.stats.users} 人 · {data.stats.devices} 台终端</span></div>
          {data.items.length ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Bot size={16} /><div><strong>AI工具排行</strong><small>按 AI 活动次数排序，相同时按使用时长排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>AI工具</span><span>活动次数</span><span>使用时长</span><span>员工 / 终端</span><span>类型</span><span>最近活动 / 窗口</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.tool}><span><b>{item.tool}</b></span><span>{item.activities}</span><span>{formatDuration(item.durationSeconds)}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{item.kind}</span><span title={`${formatTime(item.lastActiveAt)} · ${item.sampleTitle || ''}`}>{formatTime(item.lastActiveAt)} · {item.sampleTitle || '—'}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>AI活动 Top 6</strong><small>按 AI 工具活动次数统计</small></div></header>
                <div className="behavior-top-list">{topTools.map((item, index) => <div key={item.tool}><span>{index + 1}</span><div><b>{item.tool}</b><i><em style={{ width: `${(item.activities / maxActivities) * 100}%` }} /></i></div><em>{item.activities} 次</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日AI使用趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · 网页 ${day.webActivities} · 桌面 ${day.desktopActivities} · ${formatDuration(day.durationSeconds)}`}><div><i style={{ height: `${Math.max(3, (day.activities / maxTrendActivities) * 100)}%` }} /></div><b>{day.activities}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><Sparkles size={25} /><strong>暂无 AI 工具使用数据</strong><span>Agent 采集到 AI 网页或桌面应用窗口后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
