import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock3, LoaderCircle, Plus, RefreshCw, Save, Search, ShieldAlert, Trash2, X } from 'lucide-react'
import { createSecurityKeywordRule, deleteSecurityKeywordRule, fetchSecurityAlertDetail, fetchSecurityAlertSummary, fetchSecurityAlerts, fetchSecurityKeywordRules, reviewSecurityAlert, scanSecurityAlerts, updateSecurityKeywordRule } from './api'
import './security-alerts.css'
import SecurityAlertSettingsPanel from './SecurityAlertSettingsPanel'
import SecurityAlertSourcePanel from './SecurityAlertSourcePanel'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const riskLabel = (level) => ({ low: '低风险', medium: '中风险', high: '高风险' }[level] || '未知')
const statusLabel = (status) => ({ pending: '待复核', confirmed: '已确认', dismissed: '误报', escalated: '已升级' }[status] || status)
const categoryLabel = (category) => ({ company: '公司相关', project: '项目相关', customer: '客户相关', other: '其他' }[category] || category)
const fieldLabel = (field) => ({ window_title: '窗口标题', app_name: '应用名称', process_name: '进程名称', category: '应用分类', target: '审计目标', detail: '审计详情', rule_type: '规则类型', event_type: '事件类型', action: '动作', file_name: '文件名', domain: '域名' }[field] || field || '元数据')
const defaultRuleForm = () => ({ keyword: '', category: 'company', riskWeight: 70, enabled: true })

export default function SecurityAlertsPage({ session = null, scopeName = '', devices = [] }) {
  const [tab, setTab] = useState('alerts')
  const [alerts, setAlerts] = useState([])
  const [summary, setSummary] = useState({ total: 0, pending: 0, high: 0, confirmed: 0, dismissed: 0, today: 0 })
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ status: 'all', riskLevel: 'all', q: '' })
  const [detail, setDetail] = useState(null)
  const [reviewForm, setReviewForm] = useState({ action: 'confirm', note: '' })
  const [ruleDialog, setRuleDialog] = useState(false)
  const [ruleForm, setRuleForm] = useState(defaultRuleForm())
  const [editingRuleId, setEditingRuleId] = useState('')
  const [savingRule, setSavingRule] = useState(false)
  const isSuperAdmin = session?.role === 'super_admin'

  const loadAlerts = async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const [alertData, summaryData] = await Promise.all([fetchSecurityAlerts({ ...filters, limit: 300 }), fetchSecurityAlertSummary()])
      setAlerts(alertData.items || [])
      setSummary(summaryData || {})
      setError('')
    } catch (loadError) {
      setError(loadError.message || '安全告警加载失败')
    } finally { if (!quiet) setLoading(false) }
  }

  const loadRules = async () => {
    try { const data = await fetchSecurityKeywordRules(); setRules(data.items || []) } catch (loadError) { setError(loadError.message || '关键字规则加载失败') }
  }

  useEffect(() => { loadAlerts(); loadRules() }, [])
  useEffect(() => {
    const timer = window.setInterval(() => loadAlerts(true), 60000)
    return () => window.clearInterval(timer)
  }, [filters])
  useEffect(() => { if (detail) fetchSecurityAlertDetail(detail.id).then((data) => setDetail(data.alert)).catch(() => {}) }, [detail?.id])

  const openRuleDialog = (rule = null) => {
    setEditingRuleId(rule?.id || '')
    setRuleForm(rule ? { keyword: rule.keyword, category: rule.category, riskWeight: rule.riskWeight, enabled: rule.enabled } : defaultRuleForm())
    setRuleDialog(true)
    setNotice('')
  }

  const saveRule = async () => {
    if (!ruleForm.keyword.trim()) return setError('请输入关键字')
    setSavingRule(true)
    setError('')
    try {
      const saved = editingRuleId ? await updateSecurityKeywordRule(editingRuleId, ruleForm) : await createSecurityKeywordRule(ruleForm)
      setRules((current) => editingRuleId ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current])
      setRuleDialog(false)
      setTab('keywords')
      setNotice(editingRuleId ? '关键词规则已更新' : '关键词规则已新增')
    } catch (saveError) { setError(saveError.message || '关键字规则保存失败') } finally { setSavingRule(false) }
  }

  const removeRule = async (rule) => {
    if (!window.confirm(`确定删除关键字「${rule.keyword}」吗？`)) return
    try {
      await deleteSecurityKeywordRule(rule.id)
      setRules((current) => current.filter((item) => item.id !== rule.id))
      setNotice('关键字规则已删除')
    } catch (removeError) { setError(removeError.message || '删除失败') }
  }

  const runScan = async () => {
    setScanning(true)
    setError('')
    try {
      const result = await scanSecurityAlerts({ hours: 24, limit: 3000 })
      setNotice(`扫描完成：检查 ${result.scanned} 条审计元数据，命中 ${result.matched} 条，新增告警 ${result.created} 条`)
      await loadAlerts(true)
    } catch (scanError) { setError(scanError.message || '扫描失败') } finally { setScanning(false) }
  }

  const openReview = (alert) => {
    setDetail(alert)
    setReviewForm({ action: 'confirm', note: '' })
  }

  const submitReview = async () => {
    if (!detail) return
    try {
      const reviewed = await reviewSecurityAlert(detail.id, reviewForm)
      setDetail(reviewed)
      setAlerts((current) => current.map((item) => item.id === reviewed.id ? reviewed : item))
      setNotice('复核结果已保存')
      await loadAlerts(true)
    } catch (reviewError) { setError(reviewError.message || '复核保存失败') }
  }

  const currentScope = scopeName || '当前范围'
  return (
    <section className="application-control-page security-alerts-page">
      <header className="app-control-head security-alerts-head">
        <div><span><ShieldAlert size={19} /></span><div><h2>安全事件告警</h2><p>基于审计元数据的关键字命中、模型风险评分与人工复核，不采集键盘或屏幕原文</p></div></div>
        <div className="security-alerts-actions">
          <button type="button" className="secondary" onClick={() => runScan()} disabled={scanning}>{scanning ? <LoaderCircle size={14} className="login-spinner" /> : <Clock3 size={14} />}扫描最近24小时</button>
          <button type="button" className="secondary" onClick={() => loadAlerts()} disabled={loading}><RefreshCw size={14} className={loading ? 'is-spinning' : ''} />刷新</button>
          {isSuperAdmin && <button type="button" className="primary" onClick={() => { setTab('keywords'); openRuleDialog() }}><Plus size={14} />新增关键词</button>}
        </div>
      </header>
      {notice && <div className="security-alerts-notice is-success"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="security-alerts-notice is-error"><AlertTriangle size={14} />{error}</div>}
      <div className="security-alert-stats">
        <article><span className="is-blue"><ShieldAlert size={17} /></span><div><small>告警总数</small><b>{summary.total || 0}</b></div></article>
        <article><span className="is-orange"><Clock3 size={17} /></span><div><small>待复核</small><b>{summary.pending || 0}</b></div></article>
        <article><span className="is-red"><AlertTriangle size={17} /></span><div><small>高风险</small><b>{summary.high || 0}</b></div></article>
        <article><span className="is-green"><ClipboardCheck size={17} /></span><div><small>已确认</small><b>{summary.confirmed || 0}</b></div></article>
      </div>
      <div className="security-alert-tabs">
        <button type="button" className={tab === 'alerts' ? 'is-active' : ''} onClick={() => setTab('alerts')}>告警记录</button>
        <button type="button" className={tab === 'keywords' ? 'is-active' : ''} onClick={() => setTab('keywords')}>关键字规则</button>
        <button type="button" className={tab === 'settings' ? 'is-active' : ''} onClick={() => setTab('settings')}>扫描设置</button>
      </div>
      {tab === 'alerts' ? (
        <section className="application-control-card security-alert-card">
          <header><span><ShieldAlert size={16} /></span><div><strong>告警记录</strong><small>{currentScope} · 仅展示元数据命中，不保存原文</small></div></header>
          <div className="security-alert-filters">
            <label><span>状态</span><select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="all">全部</option><option value="pending">待复核</option><option value="confirmed">已确认</option><option value="dismissed">误报</option><option value="escalated">已升级</option></select></label>
            <label><span>风险等级</span><select value={filters.riskLevel} onChange={(event) => setFilters({ ...filters, riskLevel: event.target.value })}><option value="all">全部</option><option value="high">高风险</option><option value="medium">中风险</option><option value="low">低风险</option></select></label>
            <label className="security-alert-search"><span><Search size={12} />搜索</span><input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="关键字、员工或终端" /></label>
            <button type="button" className="secondary" onClick={() => loadAlerts()}><RefreshCw size={13} />筛选</button>
          </div>
          {loading ? <div className="security-alert-empty"><LoaderCircle size={26} className="login-spinner" /><strong>正在加载告警</strong></div> : alerts.length ? <div className="security-alert-table"><div className="security-alert-table-head"><span>时间</span><span>员工</span><span>部门</span><span>终端</span><span>命中关键字</span><span>来源</span><span>风险</span><span>状态</span><span>操作</span></div>{alerts.map((alert) => <div className="security-alert-table-row" key={alert.id}><span>{formatTime(alert.occurredAt || alert.createdAt)}</span><span>{alert.employeeName}</span><span>{alert.departmentName}</span><span>{alert.deviceName}</span><span><em>{alert.keyword}</em><small>{fieldLabel(alert.matchedField)}</small></span><span>{alert.sourceLabel}</span><span className={`security-risk is-${alert.riskLevel}`}>{riskLabel(alert.riskLevel)} · {alert.riskScore}</span><span className={`security-status is-${alert.status}`}>{statusLabel(alert.status)}</span><button type="button" onClick={() => openReview(alert)}>复核</button></div>)}</div> : <div className="security-alert-empty"><ShieldAlert size={28} /><strong>暂未发现安全告警</strong><span>可以点击“扫描最近24小时”或等待系统自动扫描。</span></div>}
        </section>
      ) : tab === 'keywords' ? (
        <section className="application-control-card security-alert-card">
          <header><span><ClipboardCheck size={16} /></span><div><strong>关键字规则</strong><small>{isSuperAdmin ? '超级管理员可新增、修改和删除规则' : '当前账号只能查看规则'}</small></div></header>
          <div className="security-rule-list">{rules.length ? rules.map((rule) => <div className="security-rule-item" key={rule.id}><div><strong>{rule.keyword}</strong><small>{categoryLabel(rule.category)} · 风险权重 {rule.riskWeight}</small></div><span className={rule.enabled ? 'is-enabled' : 'is-disabled'}>{rule.enabled ? '已启用' : '已停用'}</span><div className="security-rule-actions"><small>更新于 {formatTime(rule.updatedAt)}</small>{isSuperAdmin && <><button type="button" onClick={() => openRuleDialog(rule)}>编辑</button><button type="button" onClick={() => removeRule(rule)}><Trash2 size={12} /></button></>}</div></div>) : <div className="security-alert-empty"><ClipboardCheck size={28} /><strong>还没有关键字规则</strong><span>超级管理员新增关键字后，系统会自动生成安全告警。</span></div>}</div>
        </section>
      ) : (
        <SecurityAlertSettingsPanel onNotice={setNotice} onError={setError} />
      )}

      {detail && <div className="security-alert-backdrop" onMouseDown={() => setDetail(null)}><section className="security-alert-dialog" onMouseDown={(event) => event.stopPropagation()}><header><div><strong>告警复核</strong><small>{detail.employeeName} · {formatTime(detail.occurredAt)}</small></div><button type="button" onClick={() => setDetail(null)}><X size={16} /></button></header><div className="security-alert-detail"><div className="security-alert-detail-grid"><div><small>命中关键字</small><b>{detail.keyword}</b></div><div><small>命中字段</small><b>{fieldLabel(detail.matchedField)}</b></div><div><small>审计来源</small><b>{detail.sourceLabel}</b></div><div><small>终端</small><b>{detail.deviceName}</b></div><div><small>部门</small><b>{detail.departmentName}</b></div><div><small>风险评分</small><b className={`security-risk is-${detail.riskLevel}`}>{riskLabel(detail.riskLevel)} · {detail.riskScore}</b></div></div><div className="security-alert-model"><strong>模型风险评分</strong><p>{detail.modelReason || '暂无模型分析'}</p><span>{detail.modelSuggestion || '建议人工复核原始审计记录。'}</span><small>模型：{detail.modelName || '规则评分'} · 置信度 {Math.round((detail.modelConfidence || 0) * 100)}%</small></div><SecurityAlertSourcePanel alertId={detail.id} />
          <label className="security-alert-review-note"><span>复核备注</span><textarea value={reviewForm.note} onChange={(event) => setReviewForm({ ...reviewForm, note: event.target.value })} placeholder="填写复核依据、处理结果或误报原因" /></label><div className="security-alert-review-actions"><button type="button" className="secondary" onClick={() => setReviewForm({ ...reviewForm, action: 'dismiss' })}>标记误报</button><button type="button" className="secondary" onClick={() => setReviewForm({ ...reviewForm, action: 'escalate' })}>升级处理</button><button type="button" className="primary" onClick={() => setReviewForm({ ...reviewForm, action: 'confirm' })}>确认风险</button><button type="button" className="primary" onClick={submitReview}>保存复核</button></div><div className="security-alert-privacy"><ShieldAlert size={13} />本模块只展示审计元数据，不保存键盘原文、聊天原文或屏幕内容。</div></div></section></div>}

      {ruleDialog && <div className="security-alert-backdrop" onMouseDown={() => setRuleDialog(false)}><section className="security-rule-dialog" onMouseDown={(event) => event.stopPropagation()}><header><div><strong>{editingRuleId ? '编辑关键字' : '新增关键字'}</strong><small>关键字只用于审计元数据匹配</small></div><button type="button" onClick={() => setRuleDialog(false)}><X size={16} /></button></header><div className="security-rule-form"><label><span>关键字</span><input value={ruleForm.keyword} onChange={(event) => setRuleForm({ ...ruleForm, keyword: event.target.value })} placeholder="例如：公司名、项目名、客户名" /></label><label><span>分类</span><select value={ruleForm.category} onChange={(event) => setRuleForm({ ...ruleForm, category: event.target.value })}><option value="company">公司相关</option><option value="project">项目相关</option><option value="customer">客户相关</option><option value="other">其他</option></select></label><label><span>风险权重</span><input type="number" min="0" max="100" value={ruleForm.riskWeight} onChange={(event) => setRuleForm({ ...ruleForm, riskWeight: Number(event.target.value) })} /></label><label className="security-rule-enabled"><input type="checkbox" checked={ruleForm.enabled} onChange={(event) => setRuleForm({ ...ruleForm, enabled: event.target.checked })} />启用该规则</label></div><footer><button type="button" className="secondary" onClick={() => setRuleDialog(false)}>取消</button><button type="button" className="primary" onClick={saveRule} disabled={savingRule}>{savingRule ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}保存</button></footer></section></div>}
    </section>
  )
}
