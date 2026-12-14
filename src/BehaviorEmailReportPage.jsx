import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Clock3, LoaderCircle, Mail, Monitor, PenLine, RefreshCw, Search, ShieldAlert, TrendingUp } from 'lucide-react'
import { fetchBehaviorEmailReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { activities: 0, composeActivities: 0, providers: 0, devices: 0, users: 0, durationSeconds: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function BehaviorEmailReportPage({ devices = [], scopeName = '' }) {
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
      fetchBehaviorEmailReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || '邮件发送报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topProviders = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxActivities = Math.max(1, ...topProviders.map((item) => item.activities))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendActivities = Math.max(1, ...trend.map((day) => day.activities))

  return (
    <section className="behavior-website-report behavior-email-report">
      <header className="behavior-report-head">
        <div><span><Mail size={19} /></span><div><h2>邮件发送</h2><p>{scopeName || '当前范围'} · 邮件活动、邮箱类型和每日趋势汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>报表按邮箱应用、进程和窗口标题识别邮件活动。“疑似撰写”仅依据标题关键词判断，不采集邮件正文、收发件人或附件。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成邮件发送报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><Mail size={18} /></span><div><small>邮件活动</small><b>{data.stats.activities}</b></div></article>
            <article><span className="is-cyan"><TrendingUp size={18} /></span><div><small>邮箱 / 客户端</small><b>{data.stats.providers}</b></div></article>
            <article><span className="is-green"><PenLine size={18} /></span><div><small>疑似撰写</small><b>{data.stats.composeActivities}</b></div></article>
            <article><span className="is-red"><Clock3 size={18} /></span><div><small>邮件时长</small><b>{formatDuration(data.stats.durationSeconds)}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索邮箱类型、邮件主题或设备" /></label><span><Monitor size={13} />{data.stats.users} 人 · {data.stats.devices} 台终端</span></div>
          {data.items.length ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Mail size={16} /><div><strong>邮件平台排行</strong><small>按邮件活动次数排序，相同时按使用时长排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>邮箱服务</span><span>活动次数</span><span>使用时长</span><span>员工 / 终端</span><span>疑似撰写</span><span>最近活动 / 主题</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.provider}><span><b>{item.provider}</b><small className="behavior-provider-kind">{item.kind}</small></span><span>{item.activities}</span><span>{formatDuration(item.durationSeconds)}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{item.composeActivities}</span><span title={`${formatTime(item.lastActiveAt)} · ${item.sampleTitle || ''}`}>{formatTime(item.lastActiveAt)} · {item.sampleTitle || '—'}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>邮件活动 Top 6</strong><small>按邮箱服务活动次数统计</small></div></header>
                <div className="behavior-top-list">{topProviders.map((item, index) => <div key={item.provider}><span>{index + 1}</span><div><b>{item.provider}</b><i><em style={{ width: `${(item.activities / maxActivities) * 100}%` }} /></i></div><em>{item.activities} 次</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日邮件活动趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · ${day.activities} 次邮件活动 · ${day.composeActivities} 次疑似撰写 · ${formatDuration(day.durationSeconds)}`}><div><i style={{ height: `${Math.max(3, (day.activities / maxTrendActivities) * 100)}%` }} /></div><b>{day.activities}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><Mail size={25} /><strong>暂无邮件发送报表数据</strong><span>Agent 采集到网页邮箱或邮件客户端窗口后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
