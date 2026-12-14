import { useEffect, useMemo, useState } from 'react'
import { Activity, AlertTriangle, BarChart3, Clock3, Gauge, LoaderCircle, Monitor, PieChart, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react'
import { fetchTerminalUsageAnalysis } from './api'
import './application-control.css'
import './terminal-usage.css'

const RANGES = [7, 14, 30]
const emptyData = { items: [], stats: { devices: 0, activeDevices: 0, highUsage: 0, lowUsage: 0, averageRate: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const levelLabel = { high: '高频使用', normal: '正常使用', low: '低使用率', unused: '未使用', 'no-schedule': '无标准工时' }

export default function TerminalUsagePage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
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
    fetchTerminalUsageAnalysis(devices.map((device) => device.id), days).then((result) => {
      if (!active) return
      setData(result)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '终端使用率数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [days, deviceKey, reloadKey])

  const dailyTrend = useMemo(() => {
    const byDate = new Map()
    data.items.forEach((item) => item.daily.forEach((day) => {
      const current = byDate.get(day.date) || { date: day.date, activeSeconds: 0, availableSeconds: 0 }
      current.activeSeconds += day.activeSeconds
      current.availableSeconds += day.availableSeconds
      byDate.set(day.date, current)
    }))
    return [...byDate.values()].map((day) => ({ ...day, usageRate: day.availableSeconds ? Math.min(100, Math.round((day.activeSeconds / day.availableSeconds) * 100)) : 0 }))
  }, [data.items])
  const chartDays = dailyTrend.slice(days > 14 ? -14 : 0)
  const distribution = useMemo(() => [
    { key: 'high', label: '高频使用 ≥75%', color: '#4e9b62', count: data.items.filter((item) => item.usageLevel === 'high').length },
    { key: 'normal', label: '正常使用 40–74%', color: '#4d77b3', count: data.items.filter((item) => item.usageLevel === 'normal').length },
    { key: 'low', label: '低使用率 1–39%', color: '#c78a3c', count: data.items.filter((item) => item.usageLevel === 'low').length },
    { key: 'unused', label: '未使用 / 无数据', color: '#9ba8b6', count: data.items.filter((item) => item.usageLevel === 'unused' || item.usageLevel === 'no-schedule').length },
  ], [data.items])

  return (
    <section className="terminal-usage-page">
      <header className="terminal-usage-head">
        <div><span><Gauge size={19} /></span><div><h2>终端使用率</h2><p>{scopeName || '当前范围'} · 周一至周五 09:00–12:00、14:00–19:00</p></div></div>
        <div className="terminal-usage-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="terminal-usage-disclaimer"><AlertTriangle size={15} /><span>使用率 = 标准工作时段内的活跃应用时长 ÷ 可用标准工时，午休和周末不计入分母。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在计算终端使用率...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="terminal-usage-stats">
            <article className="is-blue"><span><Gauge size={18} /></span><div><small>平均使用率</small><b>{data.stats.averageRate}%</b></div></article>
            <article className="is-green"><span><TrendingUp size={18} /></span><div><small>高频使用终端</small><b>{data.stats.highUsage}</b></div></article>
            <article className="is-amber"><span><TrendingDown size={18} /></span><div><small>低使用率终端</small><b>{data.stats.lowUsage}</b></div></article>
            <article className="is-gray"><span><Monitor size={18} /></span><div><small>活跃 / 分析终端</small><b>{data.stats.activeDevices} / {data.stats.devices}</b></div></article>
          </div>
          <section className="terminal-usage-panel">
            <header><Activity size={16} /><div><strong>终端使用率明细</strong><small>活跃证据来自工作时间段内的应用活动和 Agent 心跳</small></div></header>
            <div className="terminal-usage-table">
              <div className="terminal-usage-row is-head"><span>员工 / 终端</span><span>使用率</span><span>活跃时长</span><span>可用标准工时</span><span>活跃天数</span><span>最近活动</span><span>每日趋势</span></div>
              {data.items.length ? data.items.map((item) => <div className="terminal-usage-row" key={item.id}><span><b>{item.employeeName || item.deviceName}</b><small>{item.deviceName}</small></span><span className={`usage-rate is-${item.usageLevel}`}><i><em style={{ width: `${item.usageRate}%` }} /></i><b>{item.usageRate}%</b><small>{levelLabel[item.usageLevel]}</small></span><span>{formatDuration(item.activeSeconds)}</span><span>{formatDuration(item.availableSeconds)}</span><span>{item.activeDays} 天</span><span>{formatTime(item.lastActivityAt)}</span><span className="usage-trend">{item.daily.slice(-7).map((day) => <i key={day.date} title={`${day.date} · ${day.usageRate}%`} style={{ height: `${Math.max(3, day.usageRate)}px` }} />)}</span></div>) : <div className="terminal-usage-empty">当前周期暂无可统计终端</div>}
            </div>
          </section>
          <div className="terminal-usage-analytics">
            <section className="terminal-usage-panel usage-chart-panel">
              <header><BarChart3 size={16} /><div><strong>每日使用率趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `最近 ${days} 个自然日`}，按全部终端加权计算</small></div></header>
              <div className="usage-chart">
                {chartDays.map((day) => <div className="usage-chart-day" key={day.date} title={`${day.date} · ${day.usageRate}% · ${formatDuration(day.activeSeconds)} / ${formatDuration(day.availableSeconds)}`}><div className="usage-chart-bar"><i style={{ height: `${Math.max(2, day.usageRate)}%` }} /></div><b>{day.usageRate}%</b><small>{day.date.slice(5)}</small></div>)}
                {!chartDays.length && <div className="terminal-usage-empty">暂无每日使用率数据</div>}
              </div>
            </section>
            <section className="terminal-usage-panel usage-distribution-panel">
              <header><PieChart size={16} /><div><strong>使用率分布</strong><small>按当前终端数量统计</small></div></header>
              <div className="usage-distribution">
                {distribution.map((item) => <div key={item.key}><span style={{ background: item.color }} /><div><b>{item.label}</b><small>{data.stats.devices ? Math.round((item.count / data.stats.devices) * 100) : 0}%</small></div><em>{item.count} 台</em></div>)}
              </div>
              <div className="usage-distribution-note"><Activity size={14} /><span>使用率分母只包含所选周期内的工作日标准工时，因此周期越长，单日使用对整体结果影响越小。</span></div>
            </section>
          </div>
        </>
      )}
    </section>
  )
}
