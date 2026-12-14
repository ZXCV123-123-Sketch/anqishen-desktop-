import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BriefcaseBusiness, Clock3, Eye, LoaderCircle, Monitor, RefreshCw, ShieldAlert, UserRoundSearch } from 'lucide-react'
import { fetchAttritionRisk } from './api'
import './application-control.css'
import './attrition-risk.css'

const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}

const RISK_RANGES = [
  { days: 7, label: '近7天' },
  { days: 14, label: '近14天' },
  { days: 30, label: '近30天' },
]

export default function AttritionRiskPage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
  const [data, setData] = useState({ items: [], stats: { devices: 0, high: 0, medium: 0, watch: 0, insufficient: 0 } })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const deviceKey = devices.map((device) => device.id).join(',')

  useEffect(() => {
    if (!devices.length) {
      setData({ items: [], stats: { devices: 0, high: 0, medium: 0, watch: 0, insufficient: 0 } })
      setStatus('success')
      return undefined
    }
    let active = true
    setStatus('loading')
    setError('')
    fetchAttritionRisk(devices.map((device) => device.id), days).then((result) => {
      if (!active) return
      setData(result)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '离职风险数据加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [days, deviceKey, reloadKey])

  const attentionCount = useMemo(() => data.stats.high + data.stats.medium + data.stats.watch, [data.stats])

  return (
    <section className="attrition-page">
      <header className="attrition-head">
        <div><span><UserRoundSearch size={19} /></span><div><h2>离职风险</h2><p>{scopeName || '当前范围'} · 基于招聘访问与工作活跃趋势的风险参考</p></div></div>
        <div className="attrition-actions">{RISK_RANGES.map((range) => <button type="button" key={range.days} className={days === range.days ? 'is-active' : ''} onClick={() => setDays(range.days)}>{range.label}</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <div className="attrition-disclaimer"><ShieldAlert size={15} /><span>风险指数仅用于管理关注，不代表员工已经产生离职意向，也不能作为人事处理结论。</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在分析离职风险...</div> : status === 'error' ? <div className="app-control-state is-error"><AlertTriangle size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="attrition-stats">
            <article className="is-high"><span><AlertTriangle size={18} /></span><div><small>高风险</small><b>{data.stats.high}</b></div></article>
            <article className="is-medium"><span><Eye size={18} /></span><div><small>中风险</small><b>{data.stats.medium}</b></div></article>
            <article className="is-watch"><span><Clock3 size={18} /></span><div><small>需关注</small><b>{data.stats.watch}</b></div></article>
            <article className="is-device"><span><Monitor size={18} /></span><div><small>分析终端</small><b>{data.stats.devices}</b></div></article>
          </div>
          <div className="attrition-summary-line"><BriefcaseBusiness size={14} /><span>当前周期需要关注 <b>{attentionCount}</b> 人，数据不足 <b>{data.stats.insufficient}</b> 人。</span></div>
          <section className="attrition-panel">
            <header><UserRoundSearch size={16} /><div><strong>风险人员</strong><small>招聘网站访问、效率下降和活跃天数变化综合评估</small></div></header>
            <div className="attrition-table">
              <div className="attrition-row is-head"><span>员工 / 终端</span><span>风险等级</span><span>风险分</span><span>招聘访问</span><span>高效应用</span><span>活跃天数</span><span>风险依据</span></div>
              {data.items.length ? data.items.map((item) => <div className="attrition-row" key={item.id}><span><b>{item.employeeName || item.deviceName}</b><small>{item.deviceName}</small></span><span><em className={`risk-badge is-${item.riskLevel}`}>{item.riskLabel}</em></span><span><div className="risk-score"><i><em style={{ width: `${item.riskScore}%` }} /></i><b>{item.riskScore}</b></div></span><span>{item.jobSearchCount} 次</span><span>{formatDuration(item.productiveSeconds)}</span><span>{item.activeDays} 天</span><span className="risk-reasons">{item.reasons.map((reason, index) => <em key={`${item.id}-${index}`}>{reason}</em>)}</span></div>) : <div className="attrition-empty">暂无风险分析数据</div>}
            </div>
          </section>
        </>
      )}
    </section>
  )
}
