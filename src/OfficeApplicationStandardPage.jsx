import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, BriefcaseBusiness, Check, Clock3, Gauge, LoaderCircle, Monitor, RefreshCw, Save, ShieldAlert, Target } from 'lucide-react'
import { fetchOfficeApplicationStandard, saveOfficeApplicationStandard } from './api'
import './application-control.css'
import './behavior-website-report.css'

const RANGES = [7, 14, 30, 90]
const CATEGORY_META = [
  { key: 'office', label: '日常办公' },
  { key: 'development', label: '开发工具' },
  { key: 'design', label: '设计工具' },
  { key: 'ai', label: 'AI辅助' },
  { key: 'communication', label: '沟通协作' },
  { key: 'browser', label: '浏览器' },
  { key: 'media', label: '媒体娱乐' },
]
const emptyData = { items: [], dailyTrend: [], categoryTotals: [], config: { threshold: 70, standardCategories: ['office', 'development', 'design', 'ai'] }, stats: { devices: 0, compliantDevices: 0, overallRate: 0, standardSeconds: 0, totalSeconds: 0 } }
const formatDuration = (seconds) => {
  const value = Math.max(0, Number(seconds || 0))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分钟`
  return `${Math.round(value)}秒`
}

export default function OfficeApplicationStandardPage({ devices = [], scopeName = '' }) {
  const [days, setDays] = useState(7)
  const [data, setData] = useState(emptyData)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [threshold, setThreshold] = useState(70)
  const [categories, setCategories] = useState(['office', 'development', 'design', 'ai'])
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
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
    fetchOfficeApplicationStandard(devices.map((device) => device.id), days).then((result) => {
      if (!active) return
      setData(result)
      setThreshold(result.config.threshold)
      setCategories(result.config.standardCategories)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '办公应用标准加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [days, deviceKey, reloadKey])

  const topCategories = useMemo(() => [...data.categoryTotals].sort((left, right) => right.seconds - left.seconds).slice(0, 6), [data.categoryTotals])
  const maxCategorySeconds = Math.max(1, ...topCategories.map((item) => item.seconds))
  const trend = data.dailyTrend.slice(days > 14 ? -14 : 0)
  const toggleCategory = (key) => setCategories((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  const saveConfig = async () => {
    if (!categories.length) { setNotice('请至少选择一个标准应用分类'); return }
    setSaving(true)
    setNotice('')
    try {
      await saveOfficeApplicationStandard({ threshold: Number(threshold), standardCategories: categories })
      setNotice('办公应用标准已保存')
      setReloadKey((value) => value + 1)
    } catch (saveError) {
      setNotice(saveError.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="behavior-website-report office-standard-page">
      <header className="behavior-report-head">
        <div><span><BriefcaseBusiness size={19} /></span><div><h2>办公应用标准</h2><p>{scopeName || '当前范围'} · 标准应用占比与终端达标情况</p></div></div>
        <div className="behavior-report-actions">{RANGES.map((range) => <button type="button" key={range} className={days === range ? 'is-active' : ''} onClick={() => setDays(range)}>近{range}天</button>)}<button type="button" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div>
      </header>
      <section className="office-standard-config">
        <div className="office-standard-config-head"><Target size={16} /><div><strong>达标规则</strong><small>应用使用时长中，标准应用分类所占比例达到目标即视为达标</small></div></div>
        <label className="office-threshold"><span>达标线</span><input type="number" min="0" max="100" value={threshold} onChange={(event) => setThreshold(event.target.value)} /><em>%</em></label>
        <div className="office-category-options">{CATEGORY_META.map((item) => <label key={item.key} className={categories.includes(item.key) ? 'is-selected' : ''}><input type="checkbox" checked={categories.includes(item.key)} onChange={() => toggleCategory(item.key)} /><span>{categories.includes(item.key) && <Check size={11} />}</span>{item.label}</label>)}</div>
        <button type="button" className="office-standard-save" disabled={saving} onClick={saveConfig}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}保存标准</button>
        {notice && <em className="office-standard-notice">{notice}</em>}
      </section>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在计算办公应用标准...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div> : !devices.length ? <div className="app-control-empty"><Monitor size={25} /><strong>当前范围没有可用终端</strong><span>请选择包含已登录 Agent 员工的部门或员工。</span></div> : (
        <>
          <div className="behavior-report-stats">
            <article><span className="is-blue"><Gauge size={18} /></span><div><small>综合标准占比</small><b>{data.stats.overallRate}%</b></div></article>
            <article><span className="is-cyan"><Check size={18} /></span><div><small>达标终端</small><b>{data.stats.compliantDevices} / {data.stats.devices}</b></div></article>
            <article><span className="is-green"><Clock3 size={18} /></span><div><small>标准应用时长</small><b>{formatDuration(data.stats.standardSeconds)}</b></div></article>
            <article><span className="is-red"><Activity size={18} /></span><div><small>应用总时长</small><b>{formatDuration(data.stats.totalSeconds)}</b></div></article>
          </div>
          {data.stats.totalSeconds ? (
            <div className="behavior-report-content">
              <section className="behavior-report-panel ranking-panel">
                <header><Gauge size={16} /><div><strong>终端达标情况</strong><small>按标准应用占比从低到高排序</small></div></header>
                <div className="behavior-report-table">
                  <div className="behavior-report-row is-head"><span>员工 / 终端</span><span>标准应用</span><span>应用总时长</span><span>标准占比</span><span>状态</span><span>主要分类</span></div>
                  {data.items.map((item) => <div className="behavior-report-row" key={item.id}><span><b>{item.employeeName || item.deviceName}</b><small className="behavior-provider-kind">{item.deviceName}</small></span><span>{formatDuration(item.standardSeconds)}</span><span>{formatDuration(item.totalSeconds)}</span><span>{item.complianceRate}%</span><span className={item.status === 'compliant' ? 'office-status is-compliant' : 'office-status'}>{item.status === 'compliant' ? '已达标' : item.status === 'below' ? '未达标' : '无数据'}</span><span>{item.topCategories.map((category) => CATEGORY_META.find((meta) => meta.key === category.key)?.label || category.key).join('、') || '—'}</span></div>)}
                </div>
              </section>
              <section className="behavior-report-panel top-panel">
                <header><BarChart3 size={16} /><div><strong>应用分类占比</strong><small>标准分类带有绿色标记</small></div></header>
                <div className="office-category-list">{topCategories.map((item) => <div key={item.key}><span className={item.standard ? 'is-standard' : ''}>{item.standard ? <Check size={10} /> : null}</span><div><b>{item.label}</b><i><em style={{ width: `${(item.seconds / maxCategorySeconds) * 100}%` }} /></i></div><em>{formatDuration(item.seconds)}</em></div>)}</div>
              </section>
              <section className="behavior-report-panel trend-panel">
                <header><Activity size={16} /><div><strong>每日标准占比</strong><small>{days > 14 ? '展示最近 14 个自然日' : `近 ${days} 天`}</small></div></header>
                <div className="behavior-trend-chart office-rate-chart">{trend.map((day) => <div key={day.date} title={`${day.date} · 标准应用 ${formatDuration(day.standardSeconds)} · 总时长 ${formatDuration(day.totalSeconds)} · ${day.rate}%`}><div><i style={{ height: `${Math.max(3, day.rate)}%` }} /></div><b>{day.rate}%</b><small>{day.date.slice(5)}</small></div>)}</div>
              </section>
            </div>
          ) : <div className="app-control-empty"><BriefcaseBusiness size={25} /><strong>暂无应用标准数据</strong><span>Agent 采集到应用活动后会计算标准应用占比。</span></div>}
        </>
      )}
    </section>
  )
}
