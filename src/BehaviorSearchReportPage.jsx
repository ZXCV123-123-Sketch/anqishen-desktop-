import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Clock3, LoaderCircle, Monitor, RefreshCw, Search, ShieldAlert, TrendingUp, Users } from 'lucide-react'
import { fetchBehaviorSearchReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { searches: 0, engines: 0, keywords: 0, devices: 0, users: 0, durationSeconds: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function BehaviorSearchReportPage({ devices = [], scopeName = '' }) {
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
      fetchBehaviorSearchReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || '网络搜索报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topEngines = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxSearches = Math.max(1, ...topEngines.map((item) => item.searches))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendSearches = Math.max(1, ...trend.map((day) => day.searches))

  return (
    <section className="behavior-website-report behavior-search-report">
      <header className="behavior-report-head">
        <div><span><Search size={19} /></span><div><h2>网络搜索</h2><p>{scopeName || '当前范围'} · 搜索引擎、搜索关键词和每日趋势汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>报表从浏览器窗口标题中提取搜索引擎和搜索词；若浏览器标题不包含搜索词，则无法计入。系统不采集搜索结果页正文。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成网络搜索报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><Search size={18} /></span><div><small>搜索活动</small><b>{data.stats.searches}</b></div></article>
            <article><span className="is-cyan"><TrendingUp size={18} /></span><div><small>搜索引擎</small><b>{data.stats.engines}</b></div></article>
            <article><span className="is-green"><Activity size={18} /></span><div><small>独立关键词</small><b>{data.stats.keywords}</b></div></article>
            <article><span className="is-red"><Clock3 size={18} /></span><div><small>搜索时长</small><b>{formatDuration(data.stats.durationSeconds)}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索关键词、搜索引擎或设备" /></label><span><Monitor size={13} />{data.stats.users} 人 · {data.stats.devices} 台终端</span></div>
          {data.items.length ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Search size={16} /><div><strong>搜索引擎排行</strong><small>按搜索活动次数排序，相同时按使用时长排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>搜索引擎</span><span>搜索次数</span><span>使用时长</span><span>员工 / 终端</span><span>独立关键词</span><span>最近搜索</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.engine}><span><b>{item.engine}</b></span><span>{item.searches}</span><span>{formatDuration(item.durationSeconds)}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{item.keywordCount}</span><span title={`${formatTime(item.lastSearchedAt)} · ${item.sampleTitle || ''}`}>{item.sampleKeyword || '—'} · {formatTime(item.lastSearchedAt)}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>搜索次数 Top 6</strong><small>按搜索引擎活动次数统计</small></div></header>
                <div className="behavior-top-list">{topEngines.map((item, index) => <div key={item.engine}><span>{index + 1}</span><div><b>{item.engine}</b><i><em style={{ width: `${(item.searches / maxSearches) * 100}%` }} /></i></div><em>{item.searches} 次</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日搜索趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · ${day.searches} 次搜索 · ${formatDuration(day.durationSeconds)}`}><div><i style={{ height: `${Math.max(3, (day.searches / maxTrendSearches) * 100)}%` }} /></div><b>{day.searches}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><Search size={25} /><strong>暂无网络搜索报表数据</strong><span>Agent 采集到包含搜索引擎和关键词的浏览器窗口后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
