import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BarChart3, CalendarDays, FileText, Globe2, LoaderCircle, Mail, MessageCircle, Printer, Search, Usb } from 'lucide-react'
import { fetchDeviceActivity } from './api'

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const dateOptions = Array.from({ length: 8 }, (_, index) => {
  const date = new Date()
  date.setDate(date.getDate() - index)
  return {
    value: localDateKey(date),
    label: index === 0 ? '今天' : index === 1 ? '昨天' : localDateKey(date),
  }
})

const buildHourlySeries = (activities, getValue) => {
  const series = Array.from({ length: 24 }, () => 0)
  activities.forEach((activity) => {
    const hour = new Date(activity.startedAt).getHours()
    if (hour >= 0 && hour < 24) series[hour] += getValue(activity)
  })
  return series
}

const formatDuration = (seconds) => {
  if (!seconds) return '0秒'
  if (seconds < 60) return `${seconds}秒`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}分`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours}小时${rest}分` : `${hours}小时`
}

function PortraitChart({ series, date, empty = false }) {
  const max = Math.max(1, ...series)
  const points = series.map((value, index) => ({
    x: series.length === 1 ? 50 : (index / (series.length - 1)) * 100,
    y: 100 - (value / max) * 88,
  }))
  const line = points.map((point) => `${point.x},${point.y}`).join(' ')
  if (empty) {
    return (
      <div className="terminal-portrait-empty">
        <div className="terminal-portrait-empty-art"><BarChart3 size={42} strokeWidth={1.4} /><span>×</span></div>
        <b>暂无数据</b>
      </div>
    )
  }
  return (
    <div className="terminal-portrait-chart">
      <div className="terminal-portrait-y-axis">
        {[1, .8, .6, .4, .2, 0].map((value) => <span key={value}>{value}</span>)}
      </div>
      <div className="terminal-portrait-plot">
        <div className="terminal-portrait-gridlines">
          {[1, .8, .6, .4, .2, 0].map((value) => <i key={value} style={{ top: `${(1 - value) * 100}%` }} />)}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={line} fill="none" stroke="#8fb6ea" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          {points.filter((_, index) => series[index] > 0).map((point, index) => (
            <circle key={index} cx={point.x} cy={point.y} r="1.5" fill="#e46b61" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <div className="terminal-portrait-date-label">{date}</div>
      </div>
    </div>
  )
}

const CARD_META = [
  { id: 'usage', title: '使用时长一览', Icon: BarChart3 },
  { id: 'websites', title: '浏览网站', Icon: Globe2 },
  { id: 'searches', title: '网络搜索', Icon: Search },
  { id: 'emails', title: '邮件发送', Icon: Mail },
  { id: 'prints', title: '打印次数', Icon: Printer },
  { id: 'files', title: '文件次数', Icon: FileText },
  { id: 'usb', title: 'USB文件操作', Icon: Usb },
  { id: 'messages', title: '聊天信息', Icon: MessageCircle },
]

export default function TerminalPortraitPage({ employee }) {
  const [date, setDate] = useState(() => localDateKey())
  const [activities, setActivities] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!employee?.id) return undefined
    let active = true
    let controller = null
    const load = async (initial = false) => {
      controller?.abort()
      controller = new AbortController()
      if (initial) {
        setStatus('loading')
        setError('')
      }
      try {
        const data = await fetchDeviceActivity(employee.id, date, controller.signal)
        if (!active) return
        setActivities(data.activities || [])
        setStatus('success')
      } catch (loadError) {
        if (!active || loadError.name === 'AbortError') return
        if (initial) {
          setError(loadError.message || '终端画像数据加载失败')
          setStatus('error')
        }
      }
    }
    load(true)
    const timer = window.setInterval(() => load(false), 15000)
    return () => {
      active = false
      controller?.abort()
      window.clearInterval(timer)
    }
  }, [date, employee?.id, reloadKey])

  const cardData = useMemo(() => {
    const totalSeconds = activities.reduce((sum, activity) => sum + Number(activity.durationSeconds || 0), 0)
    const countWhere = (predicate) => activities.filter(predicate).length
    return {
      usage: { series: buildHourlySeries(activities, (activity) => Number(activity.durationSeconds || 0)), value: formatDuration(totalSeconds), empty: totalSeconds === 0 },
      websites: { series: buildHourlySeries(activities, (activity) => activity.category === 'browser' ? 1 : 0), value: `${countWhere((activity) => activity.category === 'browser')} 次` },
      searches: { series: Array(24).fill(0), value: '暂无采集' },
      emails: { series: Array(24).fill(0), value: '暂无采集' },
      prints: { series: Array(24).fill(0), value: '暂无采集' },
      files: { series: Array(24).fill(0), value: '暂无采集' },
      usb: { series: Array(24).fill(0), value: '暂无采集' },
      messages: { series: buildHourlySeries(activities, (activity) => activity.category === 'communication' ? 1 : 0), value: `${countWhere((activity) => activity.category === 'communication')} 次` },
    }
  }, [activities])

  return (
    <section className="terminal-portrait-page" aria-label="终端画像">
      <header className="terminal-portrait-head">
        <div>
          <span className="portrait-dot" />
          <strong>终端画像 - {employee?.name || '未选择终端'}</strong>
          {employee?.ip && <span>（{employee.ip}）</span>}
        </div>
        <label className="terminal-portrait-date">
          <CalendarDays size={14} />
          <select value={date} onChange={(event) => setDate(event.target.value)} aria-label="选择终端画像日期">
            {dateOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </header>

      {status === 'error' ? (
        <div className="terminal-portrait-error">
          <AlertTriangle size={24} />
          <strong>终端画像加载失败</strong>
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button>
        </div>
      ) : (
        <div className={`terminal-portrait-grid${status === 'loading' ? ' is-loading' : ''}`}>
          {status === 'loading' && <div className="terminal-portrait-loading"><LoaderCircle size={22} className="login-spinner" /><span>正在加载终端画像...</span></div>}
          {CARD_META.map(({ id, title, Icon }) => (
            <article className="terminal-portrait-card" key={id}>
              <header><Icon size={17} /><strong>{title}</strong><span>{cardData[id].value}</span></header>
              <PortraitChart series={cardData[id].series} date={date} empty={Boolean(cardData[id].empty)} />
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
