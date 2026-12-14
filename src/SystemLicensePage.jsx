import { useEffect, useState } from 'react'
import { Building2, CalendarClock, CheckCircle2, Copy, KeyRound, LoaderCircle, RefreshCw, Save, Server, ShieldAlert, ShieldCheck, Users } from 'lucide-react'
import { fetchSystemLicense, updateSystemLicense } from './api'
import { localDateTimeMin } from './dateTimeInput'
import './application-control.css'
import './system-license.css'

const EDITIONS = { trial: '试用版', standard: '标准版', professional: '专业版', enterprise: '企业版' }
const STATUS = {
  active: { label: '授权正常', tone: 'success' },
  expiring: { label: '即将到期', tone: 'warning' },
  expired: { label: '授权已过期', tone: 'danger' },
  limit: { label: '席位已用完', tone: 'warning' },
  unlicensed: { label: '尚未授权', tone: 'danger' },
}
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const toInputDate = (value) => {
  if (!value) return localDateTimeMin(new Date(Date.now() + 30 * 86400000))
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function SystemLicensePage() {
  const [data, setData] = useState(null)
  const [form, setForm] = useState({ licenseKey: '', organization: '', edition: 'standard', maxDevices: 50, expiresAt: localDateTimeMin(new Date(Date.now() + 365 * 86400000)), note: '' })
  const [status, setStatus] = useState('loading')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)

  const load = async () => {
    setStatus('loading')
    setError('')
    try {
      const result = await fetchSystemLicense()
      setData(result)
      setForm({
        licenseKey: result.license.licenseKey,
        organization: result.license.organization,
        edition: result.license.edition,
        maxDevices: result.license.maxDevices,
        expiresAt: toInputDate(result.license.expiresAt),
        note: result.license.note || '',
      })
      setDirty(false)
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '授权信息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { load() }, [])
  const updateField = (key, value) => { setForm((current) => ({ ...current, [key]: value })); setDirty(true); setError('') }
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const result = await updateSystemLicense({ ...form, expiresAt: new Date(form.expiresAt).toISOString() })
      setData(result)
      setForm((current) => ({ ...current, expiresAt: toInputDate(result.license.expiresAt), maxDevices: result.license.maxDevices }))
      setDirty(false)
      setNotice('系统授权已更新并立即生效')
      window.setTimeout(() => setNotice(''), 2600)
    } catch (saveError) {
      setError(saveError.message || '授权保存失败')
    } finally {
      setSaving(false)
    }
  }
  const copyKey = async () => {
    if (!form.licenseKey) return
    try { await navigator.clipboard.writeText(form.licenseKey) } catch { const input = document.createElement('textarea'); input.value = form.licenseKey; document.body.appendChild(input); input.select(); document.execCommand('copy'); input.remove() }
    setNotice('授权码已复制')
    window.setTimeout(() => setNotice(''), 1800)
  }

  const state = STATUS[data?.status] || STATUS.active
  const usedPercent = data ? Math.min(100, Math.round((data.usage.used / Math.max(data.license.maxDevices, 1)) * 100)) : 0
  return (
    <section className="application-control-page system-license-page">
      <header className="app-control-head"><div><span><KeyRound size={19} /></span><div><h2>系统授权</h2><p>维护产品授权、终端席位和到期时间，并控制 Agent 新增接入</p></div></div><div className="system-license-head-actions"><button type="button" className="secondary" onClick={load} disabled={status === 'loading' || saving}><RefreshCw size={14} />重新加载</button><button type="button" onClick={save} disabled={!dirty || saving || status !== 'success'}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '保存中' : '保存授权'}</button></div></header>
      {notice && <div className="system-license-notice"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="system-license-error"><ShieldAlert size={14} />{error}</div>}
      {status === 'loading' ? <div className="system-license-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在读取授权信息...</strong></div> : status === 'error' ? <div className="system-license-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={load}>重新加载</button></div> : <>
        <div className={`system-license-banner is-${state.tone}`}><span>{data.status === 'active' ? <ShieldCheck size={22} /> : <ShieldAlert size={22} />}</span><div><strong>{state.label}</strong><p>{data.status === 'expired' ? '授权已过期，新 Agent 将无法接入。请更新授权后再继续安装。' : data.status === 'limit' ? `授权席位已用完（${data.usage.used}/${data.license.maxDevices}），新 Agent 将无法接入。` : data.status === 'expiring' ? `授权将在 ${data.remainingDays} 天后到期，请提前续期。` : '系统授权有效，当前 Agent 接入和终端管理功能正常。'}</p></div><em>{formatDate(data.license.expiresAt)} 到期</em></div>
        <div className="system-license-layout">
          <div className="system-license-main">
            <section className="system-license-card">
              <header><span><KeyRound size={16} /></span><div><strong>授权信息</strong><small>授权码、版本、授权单位和终端席位</small></div><em>{EDITIONS[data.license.edition] || data.license.edition}</em></header>
              <div className="system-license-form">
                <label className="is-wide"><span>授权码</span><div className="system-license-key-input"><input value={form.licenseKey} onChange={(event) => updateField('licenseKey', event.target.value)} maxLength={200} /><button type="button" onClick={copyKey}><Copy size={13} />复制</button></div></label>
                <label className="is-wide"><span><Building2 size={12} />授权单位</span><input value={form.organization} onChange={(event) => updateField('organization', event.target.value)} maxLength={200} /></label>
                <label><span>授权版本</span><select value={form.edition} onChange={(event) => updateField('edition', event.target.value)}>{Object.entries(EDITIONS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
                <label><span><Users size={12} />授权终端数</span><input type="number" min="1" max="100000" value={form.maxDevices} onChange={(event) => updateField('maxDevices', Number(event.target.value))} /></label>
                <label className="is-wide"><span><CalendarClock size={12} />授权到期时间</span><input type="datetime-local" min={localDateTimeMin()} value={form.expiresAt} onChange={(event) => updateField('expiresAt', event.target.value)} /></label>
                <label className="is-wide"><span>授权备注</span><textarea value={form.note} onChange={(event) => updateField('note', event.target.value)} maxLength={500} rows={3} /></label>
              </div>
            </section>
            <section className="system-license-card system-license-seats">
              <header><span><Server size={16} /></span><div><strong>终端席位使用情况</strong><small>席位按已接入且未吊销的 Agent 数量计算</small></div></header>
              <div className="system-license-seat-summary"><div><small>已使用席位</small><b>{data.usage.used}</b><em>/ {data.license.maxDevices}</em></div><div><small>剩余席位</small><b>{data.remainingSeats}</b></div><div><small>在线 Agent</small><b>{data.usage.onlineAgents}</b></div></div>
              <div className="system-license-progress"><span><i style={{ width: `${usedPercent}%` }} /></span><em>{usedPercent}%</em></div>
              <div className="system-license-seat-note"><ShieldCheck size={13} /><span>授权到期或席位用完后，已有 Agent 不受影响，但新的 Agent 注册会被拒绝。</span></div>
            </section>
          </div>
          <aside className="system-license-summary">
            <span className="system-license-kicker">LICENSE SUMMARY</span>
            <div className={`system-license-status is-${state.tone}`}><ShieldCheck size={26} /><strong>{state.label}</strong><small>{EDITIONS[data.license.edition] || data.license.edition}</small></div>
            <div className="system-license-summary-list"><div><span>授权单位</span><b>{data.license.organization || '未填写'}</b></div><div><span>授权终端</span><b>{data.license.maxDevices} 台</b></div><div><span>当前使用</span><b>{data.usage.used} 台</b></div><div><span>剩余天数</span><b>{data.remainingDays > 0 ? `${data.remainingDays} 天` : '已到期'}</b></div><div><span>最近更新</span><b>{formatDate(data.license.updatedAt)}</b></div></div>
            <p>授权码仅保存在当前控制台数据库中。更新授权后，新的 Agent 注册会立即使用最新授权状态。</p>
          </aside>
        </div>
      </>}
    </section>
  )
}