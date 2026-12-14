import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, FilePlus2, FileText, FolderSync, LoaderCircle, Monitor, PenLine, RefreshCw, Search, ShieldAlert, Trash2 } from 'lucide-react'
import { fetchBehaviorFileReport } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const emptyData = { items: [], dailyTrend: [], stats: { operations: 0, created: 0, modified: 0, deleted: 0, size: 0, locations: 0, devices: 0, users: 0 } }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatBytes = (value) => {
  const bytes = Math.max(0, Number(value || 0))
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export default function BehaviorFileReportPage({ devices = [], scopeName = '' }) {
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
      fetchBehaviorFileReport(devices.map((device) => device.id), days, keyword).then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      }).catch((loadError) => {
        if (!active) return
        setError(loadError.message || '文件操作报表加载失败')
        setStatus('error')
      })
    }, keyword ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [days, keyword, deviceKey, reloadKey])

  const topLocations = useMemo(() => data.items.slice(0, 6), [data.items])
  const maxOperations = Math.max(1, ...topLocations.map((item) => item.operations))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const maxTrendOperations = Math.max(1, ...trend.map((day) => day.operations))

  return (
    <section className="behavior-website-report behavior-file-report">
      <header className="behavior-report-head">
        <div><span><FolderSync size={19} /></span><div><h2>文件操作</h2><p>{scopeName || '当前范围'} · 文件新增、修改、删除和目录分布汇总</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="behavior-report-note"><Activity size={15} /><span>Agent 默认每 15 秒扫描桌面、文档和下载目录，通过文件大小与修改时间判断新增、修改和删除，不读取文件正文。终端需启用文件操作审计策略。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在生成文件操作报表...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><FileText size={18} /></span><div><small>文件操作</small><b>{data.stats.operations}</b></div></article>
            <article><span className="is-cyan"><FilePlus2 size={18} /></span><div><small>新增文件</small><b>{data.stats.created}</b></div></article>
            <article><span className="is-green"><PenLine size={18} /></span><div><small>修改文件</small><b>{data.stats.modified}</b></div></article>
            <article><span className="is-red"><Trash2 size={18} /></span><div><small>删除文件</small><b>{data.stats.deleted}</b></div></article>
          </div>
          <div className="behavior-report-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索文件路径、员工或设备" /></label><span><Monitor size={13} />{data.stats.users} 人 · {data.stats.devices} 台终端 · 涉及 {formatBytes(data.stats.size)}</span></div>
          {data.items.length ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><FolderSync size={16} /><div><strong>文件位置排行</strong><small>按目录操作次数排序，相同时按涉及文件大小排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>文件位置</span><span>操作次数</span><span>新增 / 修改 / 删除</span><span>员工 / 终端</span><span>涉及文件 / 大小</span><span>最近文件</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.location}><span><b>{item.location}</b></span><span>{item.operations}</span><span>{item.created} / {item.modified} / {item.deleted}</span><span>{item.userCount} 人 / {item.deviceCount} 台</span><span>{item.fileCount} 个 / {formatBytes(item.size)}</span><span title={`${formatTime(item.lastChangedAt)} · ${item.sampleFile || ''}`}>{item.sampleFile || '未知文件'} · {formatTime(item.lastChangedAt)}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>目录操作 Top 6</strong><small>按文件所在目录的操作次数统计</small></div></header>
                <div className="behavior-top-list">{topLocations.map((item, index) => <div key={item.location}><span>{index + 1}</span><div><b>{item.location}</b><i><em style={{ width: `${(item.operations / maxOperations) * 100}%` }} /></i></div><em>{item.operations} 次</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日文件操作趋势</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · 新增 ${day.created} · 修改 ${day.modified} · 删除 ${day.deleted} · ${formatBytes(day.size)}`}><div><i style={{ height: `${Math.max(3, (day.operations / maxTrendOperations) * 100)}%` }} /></div><b>{day.operations}</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><FolderSync size={25} /><strong>暂无文件操作数据</strong><span>启用文件操作审计策略并产生文件变化后会显示在这里。</span></div>}
        </>
      )}
    </section>
  )
}
