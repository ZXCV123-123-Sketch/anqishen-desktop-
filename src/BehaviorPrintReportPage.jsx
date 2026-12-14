import { useEffect, useMemo, useState } from 'react'
import { Activity, Ban, BarChart3, FileText, LoaderCircle, Monitor, Printer, RefreshCw, Search, ShieldAlert, TrendingUp } from 'lucide-react'
import { fetchBehaviorPrintReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { jobs: 0, pages: 0, blocked: 0, failed: 0, printers: 0, devices: 0, users: 0 } }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function BehaviorPrintReportPage({ devices = [], scopeName = '' }) {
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
      fetchBehaviorPrintReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || '终端打印报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topPrinters = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxJobs = Math.max(1, ...topPrinters.map((item) => item.jobs))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendJobs = Math.max(1, ...trend.map((day) => day.jobs))

  return (
    <section className="behavior-website-report behavior-print-report">
      <header className="behavior-report-head">
        <div><span><Printer size={19} /></span><div><h2>终端打印</h2><p>{scopeName || '当前范围'} · 打印任务、页数、打印机和每日趋势汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>打印记录来自 Agent 打印策略事件，终端需启用“仅审计”或“禁止打印”策略。Agent 每 5 秒检测打印队列，并对同一任务进行去重。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成终端打印报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><FileText size={18} /></span><div><small>打印任务</small><b>{data.stats.jobs}</b></div></article>
            <article><span className="is-cyan"><Printer size={18} /></span><div><small>打印页数</small><b>{data.stats.pages}</b></div></article>
            <article><span className="is-green"><Ban size={18} /></span><div><small>已阻止</small><b>{data.stats.blocked}</b></div></article>
            <article><span className="is-red"><TrendingUp size={18} /></span><div><small>打印机数量</small><b>{data.stats.printers}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索打印机、文档、员工或设备" /></label><span><Monitor size={13} />{data.stats.users} 人 · {data.stats.devices} 台终端{data.stats.failed ? ` · 失败 ${data.stats.failed}` : ''}</span></div>
          {data.items.length ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Printer size={16} /><div><strong>打印机排行</strong><small>按打印任务数量排序，相同时按打印页数排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>打印机</span><span>任务数</span><span>打印页数</span><span>员工 / 终端</span><span>拦截 / 失败</span><span>最近任务</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.printer}><span><b>{item.printer}</b></span><span>{item.jobs}</span><span>{item.pages}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{item.blocked} / {item.failed}</span><span title={`${formatTime(item.lastJobAt)} · ${item.sampleDocument || ''}`}>{item.sampleDocument || '打印任务'} · {formatTime(item.lastJobAt)}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>打印任务 Top 6</strong><small>按打印机任务数量统计</small></div></header>
                <div className="behavior-top-list">{topPrinters.map((item, index) => <div key={item.printer}><span>{index + 1}</span><div><b>{item.printer}</b><i><em style={{ width: `${(item.jobs / maxJobs) * 100}%` }} /></i></div><em>{item.jobs} 次</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日打印趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · ${day.jobs} 个任务 · ${day.pages} 页 · 拦截/失败 ${day.blocked}`}><div><i style={{ height: `${Math.max(3, (day.jobs / maxTrendJobs) * 100)}%` }} /></div><b>{day.jobs}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><Printer size={25} /><strong>暂无终端打印数据</strong><span>启用打印审计策略并产生打印任务后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
