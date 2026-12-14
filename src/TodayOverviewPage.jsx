import { useEffect, useMemo, useState } from 'react'
import {
  Activity, Clock3, FileText, Globe2, LoaderCircle, Mail, Maximize2,
  MessageCircle, Printer, RefreshCw, Search, Settings, ShieldAlert, Usb,
} from 'lucide-react'
import { fetchDeviceActivity } from './api'
import './today-overview.css'

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatDuration = (seconds) => {
  if (!seconds) return '0min'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}min`
  return `${Math.floor(minutes / 60)}h${minutes % 60}min`
}

const sumStatusSeconds = (dataByDevice, date) => {
  const now = new Date()
  const dayEnd = date === localDateKey(now) ? now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 : 24 * 60
  let onlineSeconds = 0
  let awaySeconds = 0
  dataByDevice.forEach((data) => {
    const heartbeats = [...(data.heartbeats || [])].sort((left, right) => new Date(left.receivedAt) - new Date(right.receivedAt))
    heartbeats.forEach((heartbeat, index) => {
      const received = new Date(heartbeat.receivedAt)
      const startMinute = received.getHours() * 60 + received.getMinutes() + received.getSeconds() / 60
      if (startMinute > dayEnd) return
      const next = heartbeats[index + 1]
      const nextMinute = next ? (() => {
        const value = new Date(next.receivedAt)
        return value.getHours() * 60 + value.getMinutes() + value.getSeconds() / 60
      })() : dayEnd
      const seconds = Math.max(0, Math.min(90, (Math.min(dayEnd, startMinute + 1.5, nextMinute) - startMinute) * 60))
      if (heartbeat.active) onlineSeconds += seconds
      else awaySeconds += seconds
    })
  })
  return { onlineSeconds, awaySeconds }
}

const AUDIT_META = [
  { key: 'browse', label: '浏览网站', icon: Globe2 },
  { key: 'message', label: '即时通讯', icon: MessageCircle },
  { key: 'mail', label: '邮件发送', icon: Mail },
  { key: 'search', label: '网络搜索', icon: Search },
  { key: 'print', label: '终端打印', icon: Printer },
  { key: 'file', label: '文件操作', icon: FileText },
  { key: 'usb', label: 'USB文件操作', icon: Usb },
]

export default function TodayOverviewPage({ devices = [], scopeName = '' }) {
  const [activityGroups, setActivityGroups] = useState([])
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [animatedChartSeconds, setAnimatedChartSeconds] = useState(0)
  const [animatedOfficeAngle, setAnimatedOfficeAngle] = useState(0)
  const [animatedRingAngle, setAnimatedRingAngle] = useState(0)
  const [ringAnimationDone, setRingAnimationDone] = useState(true)
  const date = localDateKey()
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
        setError(loadError.message || '今日概览数据加载失败')
        setStatus('error')
      }
    }
    load(true)
    const timer = window.setInterval(() => load(false), 30000)
    return () => {
      active = false
      controller?.abort()
      window.clearInterval(timer)
    }
  }, [date, deviceKey, reloadKey])

  const overview = useMemo(() => {
    const activities = activityGroups.flatMap((group) => group.activities || [])
    const statusSeconds = sumStatusSeconds(activityGroups, date)
    const totalSeconds = statusSeconds.onlineSeconds + statusSeconds.awaySeconds
    const officeSeconds = activities
      .filter((activity) => activity.category === 'office')
      .reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0)
    const otherSeconds = activities.reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0) - officeSeconds
    return {
      ...statusSeconds,
      totalSeconds,
      onlinePercent: totalSeconds ? Math.round((statusSeconds.onlineSeconds / totalSeconds) * 100) : 0,
      awayPercent: totalSeconds ? 100 - Math.round((statusSeconds.onlineSeconds / totalSeconds) * 100) : 0,
      officeSeconds: Math.max(0, officeSeconds),
      otherSeconds: Math.max(0, otherSeconds),
      audits: {
        browse: activities.filter((activity) => activity.category === 'browser').length,
        message: activities.filter((activity) => activity.category === 'communication').length,
        mail: activities.filter((activity) => /mail|outlook|邮件|邮箱/i.test(`${activity.appName} ${activity.windowTitle}`)).length,
        search: activities.filter((activity) => activity.category === 'browser' && /搜索|百度|google|bing|必应|search/i.test(`${activity.appName} ${activity.windowTitle}`)).length,
        print: activities.filter((activity) => /print|打印/i.test(`${activity.appName} ${activity.windowTitle}`)).length,
        file: activities.filter((activity) => activity.category === 'office' && /explorer|文件|folder/i.test(`${activity.appName} ${activity.windowTitle}`)).length,
        usb: activities.filter((activity) => /usb|u盘/i.test(`${activity.appName} ${activity.windowTitle}`)).length,
      },
    }
  }, [activityGroups, date])

  const chartTotal = overview.officeSeconds + overview.otherSeconds
  const officeAngle = chartTotal ? Math.round((overview.officeSeconds / chartTotal) * 360) : 0

  useEffect(() => {
    if (!chartTotal) {
      setAnimatedChartSeconds(0)
      setAnimatedOfficeAngle(0)
      setAnimatedRingAngle(0)
      setRingAnimationDone(true)
      return undefined
    }
    setRingAnimationDone(false)
    let frame = 0
    let startedAt = 0
    const duration = 1600
    const tick = (timestamp) => {
      if (!startedAt) startedAt = timestamp
      const progress = Math.min(1, (timestamp - startedAt) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setAnimatedChartSeconds(chartTotal * eased)
      setAnimatedOfficeAngle(officeAngle * eased)
      setAnimatedRingAngle(360 * eased)
      if (progress < 1) frame = window.requestAnimationFrame(tick)
      else setRingAnimationDone(true)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [chartTotal, officeAngle])

  return (
    <section className="today-overview-page" aria-label={`${scopeName || '当前范围'}的今日一览`}>
      <header className="today-overview-head">
        <div>
          <span className="today-overview-mark"><Activity size={17} /></span>
          <div><strong>全局概览</strong><small>{scopeName || '当前范围'} · {date}</small></div>
        </div>
        <div className="today-overview-actions">
          {updatedAt && <span><Clock3 size={12} />更新于 {updatedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>}
          <button type="button" title="刷新" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} /></button>
          <button type="button" title="全屏"><Maximize2 size={14} /></button>
          <button type="button" title="设置"><Settings size={14} /></button>
        </div>
      </header>

      {status === 'loading' ? (
        <div className="today-overview-loading"><LoaderCircle size={24} className="login-spinner" />正在汇总今日数据...</div>
      ) : status === 'error' ? (
        <div className="today-overview-error"><ShieldAlert size={17} /><span>{error}</span><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div>
      ) : (
        <div className="today-overview-grid">
          <section className="today-panel today-summary-panel">
            <header><i /><strong>今日概览</strong></header>
            <div className="today-summary-list">
              <div className="today-summary-item is-active">
                <span><Activity size={22} /></span>
                <div><small>活动时长</small><b>{formatDuration(overview.onlineSeconds)}</b></div>
                <em>{overview.onlinePercent}%</em>
              </div>
              <div className="today-summary-item is-away">
                <span><Clock3 size={22} /></span>
                <div><small>离开时长</small><b>{formatDuration(overview.awaySeconds)}</b></div>
                <em>{overview.awayPercent}%</em>
              </div>
            </div>
          </section>

          <section className="today-panel today-audit-panel">
            <header><i /><strong>今日审计</strong></header>
            <div className="today-audit-grid">
              {AUDIT_META.map((item) => {
                const Icon = item.icon
                return <div className="today-audit-item" key={item.key}><span><Icon size={24} /></span><b>{overview.audits[item.key]}</b><small>{item.label}</small></div>
              })}
            </div>
          </section>

          <section className="today-panel today-chart-panel">
            <header><i /><strong>活动时长概况</strong></header>
            <div className="today-donut-wrap">
              <div key={`${officeAngle}-${chartTotal}`} className="today-donut" style={{ '--today-office-angle': `${animatedOfficeAngle}deg`, '--today-ring-angle': `${animatedRingAngle}deg` }}>
                {!ringAnimationDone && <span className="today-donut-sweep" style={{ transform: `rotate(${animatedRingAngle}deg)` }} />}
                <div><b>{formatDuration(animatedChartSeconds)}</b><small>程序使用</small></div>
              </div>
              <div className="today-chart-legend">
                <span><i className="is-other" />其它 <b>{formatDuration(overview.otherSeconds)}</b></span>
                <span><i className="is-office" />日常办公 <b>{formatDuration(overview.officeSeconds)}</b></span>
              </div>
            </div>
          </section>

          <section className="today-panel today-alert-panel">
            <header><i /><strong>实时告警</strong></header>
            <div className="today-alert-table">
              <div className="today-alert-row is-head"><span>客户端名</span><span>部门</span><span>IP地址</span><span>类型</span><span>标题</span><span>描述</span><span>时间</span></div>
              <div className="today-alert-empty"><ShieldAlert size={26} /><span>暂无实时告警</span></div>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
