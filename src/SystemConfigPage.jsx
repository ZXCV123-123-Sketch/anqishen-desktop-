import { useEffect, useState } from 'react'
import { Activity, Building2, CheckCircle2, Clock3, Database, HardDrive, LoaderCircle, Mail, Phone, RefreshCw, Save, Server, Settings2, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { cleanupSystemData, fetchSystemConfig, updateSystemConfig } from './api'
import './application-control.css'
import './system-config.css'

const EMPTY_CONFIG = {
  companyName: '',
  systemName: '',
  loginSubtitle: '',
  loginNotice: '',
  supportEmail: '',
  supportPhone: '',
  presenceTimeoutSeconds: 60,
  operationLogRetentionDays: 180,
  loginAuditRetentionDays: 180,
  activityRetentionDays: 90,
}
const EMPTY_MAINTENANCE = {
  databaseSizeBytes: 0,
  operationLogs: 0,
  loginAudits: 0,
  activeSessions: 0,
  devices: 0,
  employees: 0,
  communicationMessages: 0,
  agentHeartbeats: 0,
  activityEvents: 0,
}
const formatBytes = (value) => {
  const bytes = Number(value || 0)
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '尚未保存'

export default function SystemConfigPage({ onOrganizationChanged }) {
  const [config, setConfig] = useState(EMPTY_CONFIG)
  const [maintenance, setMaintenance] = useState(EMPTY_MAINTENANCE)
  const [status, setStatus] = useState('loading')
  const [saving, setSaving] = useState(false)
  const [cleaning, setCleaning] = useState('')
  const [cleanupScope, setCleanupScope] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)

  const load = async () => {
    setStatus('loading')
    setError('')
    try {
      const result = await fetchSystemConfig()
      setConfig({ ...EMPTY_CONFIG, ...result.config })
      setMaintenance({ ...EMPTY_MAINTENANCE, ...result.maintenance })
      setDirty(false)
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '系统配置加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { load() }, [])

  const updateField = (key, value) => {
    setConfig((current) => ({ ...current, [key]: value }))
    setDirty(true)
    setError('')
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const result = await updateSystemConfig(config)
      setConfig({ ...EMPTY_CONFIG, ...result.config })
      setMaintenance({ ...EMPTY_MAINTENANCE, ...result.maintenance })
      setDirty(false)
      setNotice('系统配置已保存并立即生效')
      onOrganizationChanged?.()
      window.setTimeout(() => setNotice(''), 2600)
    } catch (saveError) {
      setError(saveError.message || '系统配置保存失败')
    } finally {
      setSaving(false)
    }
  }

  const clean = async () => {
    if (!cleanupScope) return
    setCleaning(cleanupScope)
    setError('')
    try {
      const result = await cleanupSystemData(cleanupScope)
      setMaintenance({ ...EMPTY_MAINTENANCE, ...result.maintenance })
      setNotice(`数据清理完成：操作日志 ${result.operationLogs} 条，登录审计 ${result.loginAudits} 条，活动记录 ${result.activityEvents || 0} 条，心跳记录 ${result.agentHeartbeats || 0} 条`)
      setCleanupScope('')
      window.setTimeout(() => setNotice(''), 3200)
    } catch (cleanError) {
      setError(cleanError.message || '数据清理失败')
    } finally {
      setCleaning('')
    }
  }

  return (
    <section className="application-control-page system-config-page">
      <header className="app-control-head">
        <div><span><Settings2 size={19} /></span><div><h2>系统配置</h2><p>维护平台品牌、登录入口、在线状态和数据保留策略</p></div></div>
        <div className="system-config-head-actions"><button type="button" className="secondary" onClick={load} disabled={status === 'loading' || saving}><RefreshCw size={14} />重新加载</button><button type="button" onClick={save} disabled={!dirty || saving || status !== 'success'}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '保存中' : '保存配置'}</button></div>
      </header>
      {notice && <div className="system-config-notice"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="system-config-error"><ShieldAlert size={14} />{error}</div>}
      {status === 'loading' ? <div className="system-config-state"><LoaderCircle size={26} className="login-spinner" /><strong>正在加载系统配置...</strong></div> : status === 'error' ? <div className="system-config-state is-error"><ShieldAlert size={26} /><strong>{error}</strong><button type="button" onClick={load}>重新加载</button></div> : <>
        <div className="system-config-stats">
          <article><span><Database size={16} /></span><div><small>数据库占用</small><b>{formatBytes(maintenance.databaseSizeBytes)}</b></div></article>
          <article><span><Server size={16} /></span><div><small>终端设备</small><b>{maintenance.devices}</b></div></article>
          <article><span><Building2 size={16} /></span><div><small>员工账号</small><b>{maintenance.employees}</b></div></article>
          <article><span><Activity size={16} /></span><div><small>活动记录</small><b>{maintenance.activityEvents}</b></div></article>
        </div>
        <div className="system-config-layout">
          <div className="system-config-main">
            <section className="system-config-card">
              <header><span><Building2 size={16} /></span><div><strong>品牌与登录入口</strong><small>保存后会同步到登录页和组织架构根节点</small></div><em>{formatTime(config.updatedAt)}</em></header>
              <div className="system-config-form-grid">
                <label><span>公司名称</span><input value={config.companyName} onChange={(event) => updateField('companyName', event.target.value)} maxLength={100} placeholder="请输入公司名称" /></label>
                <label><span>系统名称</span><input value={config.systemName} onChange={(event) => updateField('systemName', event.target.value)} maxLength={50} placeholder="例如：安企神" /></label>
                <label className="is-wide"><span>登录页副标题</span><input value={config.loginSubtitle} onChange={(event) => updateField('loginSubtitle', event.target.value)} maxLength={120} placeholder="显示在品牌名称下方" /></label>
                <label className="is-wide"><span>登录页公告</span><textarea value={config.loginNotice} onChange={(event) => updateField('loginNotice', event.target.value)} maxLength={500} placeholder="例如：系统将于本周六 22:00 进行维护" /></label>
                <label><span><Mail size={12} />技术支持邮箱</span><input type="email" value={config.supportEmail} onChange={(event) => updateField('supportEmail', event.target.value)} maxLength={200} placeholder="support@example.com" /></label>
                <label><span><Phone size={12} />技术支持电话</span><input value={config.supportPhone} onChange={(event) => updateField('supportPhone', event.target.value)} maxLength={80} placeholder="例如：400-000-0000" /></label>
              </div>
            </section>
            <section className="system-config-card">
              <header><span><Clock3 size={16} /></span><div><strong>运行与保留策略</strong><small>在线超时会直接影响员工和终端在线状态</small></div></header>
              <div className="system-config-form-grid is-three">
                <label><span>终端在线超时（秒）</span><input type="number" min="30" max="600" value={config.presenceTimeoutSeconds} onChange={(event) => updateField('presenceTimeoutSeconds', Number(event.target.value))} /><small>员工心跳超过该时间未更新后显示离线，范围 30-600 秒</small></label>
                <label><span>操作日志保留（天）</span><input type="number" min="7" max="3650" value={config.operationLogRetentionDays} onChange={(event) => updateField('operationLogRetentionDays', Number(event.target.value))} /><small>用于手动清理较早的操作日志</small></label>
                <label><span>登录审计保留（天）</span><input type="number" min="7" max="3650" value={config.loginAuditRetentionDays} onChange={(event) => updateField('loginAuditRetentionDays', Number(event.target.value))} /><small>用于手动清理较早的登录审计</small></label>
                <label><span>活动与心跳保留（天）</span><input type="number" min="7" max="3650" value={config.activityRetentionDays} onChange={(event) => updateField('activityRetentionDays', Number(event.target.value))} /><small>每天自动清理超过该天数的活动记录和心跳记录，默认 90 天</small></label>
              </div>
            </section>
            <section className="system-config-card system-config-maintenance">
              <header><span><HardDrive size={16} /></span><div><strong>数据维护</strong><small>清理只删除超过保留天数的历史记录，不影响当前业务数据</small></div></header>
              <div className="system-config-data-grid">
                <div><span>操作日志</span><b>{maintenance.operationLogs}</b><small>保留 {config.operationLogRetentionDays} 天</small><button type="button" onClick={() => setCleanupScope('operation')}>清理操作日志</button></div>
                <div><span>登录审计</span><b>{maintenance.loginAudits}</b><small>保留 {config.loginAuditRetentionDays} 天</small><button type="button" onClick={() => setCleanupScope('login')}>清理登录审计</button></div>
                <div><span>实时会话</span><b>{maintenance.activeSessions}</b><small>当前保持登录状态的会话</small><em>业务数据</em></div>
                <div><span>沟通消息</span><b>{maintenance.communicationMessages}</b><small>当前沟通记录总量</small><em>业务数据</em></div>
                <div><span>活动与心跳</span><b>{maintenance.activityEvents + maintenance.agentHeartbeats}</b><small>活动 {maintenance.activityEvents} 条 / 心跳 {maintenance.agentHeartbeats} 条，保留 {config.activityRetentionDays} 天</small><button type="button" onClick={() => setCleanupScope('activity')}>清理活动和心跳</button></div>
              </div>
              {cleanupScope && <div className="system-config-cleanup-confirm"><ShieldAlert size={15} /><span>确定清理{cleanupScope === 'operation' ? '超过保留天数的操作日志' : cleanupScope === 'login' ? '超过保留天数的登录审计' : '超过保留天数的活动和心跳记录'}吗？</span><button type="button" onClick={() => setCleanupScope('')} disabled={Boolean(cleaning)}>取消</button><button type="button" className="danger" onClick={clean} disabled={Boolean(cleaning)}>{cleaning ? <LoaderCircle size={12} className="login-spinner" /> : <Trash2 size={12} />}{cleaning ? '清理中' : '确认清理'}</button></div>}
            </section>
          </div>
          <aside className="system-config-preview">
            <span className="system-config-preview-kicker">登录页预览</span>
            <div className="system-config-preview-brand"><span><ShieldCheck size={20} /></span><div><strong>{config.systemName || '系统名称'}</strong><small>{config.loginSubtitle || '登录页副标题'}</small></div></div>
            <div className="system-config-preview-card"><small>{config.companyName || '公司名称'}</small><strong>登录{config.systemName || '系统'}平台</strong><p>{config.loginNotice || '管理员和员工使用各自账号登录'}</p><button type="button" tabIndex={-1}>登录</button></div>
            <div className="system-config-preview-contact"><span><Mail size={12} />{config.supportEmail || '未配置技术支持邮箱'}</span><span><Phone size={12} />{config.supportPhone || '未配置技术支持电话'}</span></div>
            <div className="system-config-preview-note"><ShieldCheck size={14} /><span>配置保存后，新的登录页会自动读取最新品牌信息。</span></div>
          </aside>
        </div>
      </>}
    </section>
  )
}