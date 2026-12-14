import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, CheckCircle2, Copy, Edit3, LoaderCircle, Plus, RefreshCw,
  Search, ShieldCheck, ShieldOff, Trash2, Users, Usb, Monitor, Clock3,
} from 'lucide-react'
import { createPolicy, deletePolicy, duplicatePolicy, fetchOrganizationTree, fetchPolicies, fetchPolicyEvents, updatePolicy } from './api'
import { DialogShell } from './ManagementDialogs'
import './policy-center.css'

const RULE_SUMMARY = (rules = {}) => {
  const items = []
  if (rules.usbMode && rules.usbMode !== 'off') items.push(`U盘：${rules.usbMode === 'readonly' ? '只读' : '禁止'}`)
  if (rules.appMode && rules.appMode !== 'off') items.push(`应用：${rules.appMode === 'allowlist' ? '白名单' : '黑名单'}`)
  if (rules.websiteMode && rules.websiteMode !== 'off') items.push(`网站：${rules.websiteMode === 'allowlist' ? '白名单' : '黑名单'}`)
  if (rules.printMode && rules.printMode !== 'allow') items.push(`打印：${rules.printMode === 'audit' ? '仅审计' : '禁止'}`)
  if (rules.fileAudit) items.push('文件审计')
  return items.length ? items : ['未配置具体规则']
}
const EVENT_TYPE_LABEL = { inserted: '检测到 U 盘插入', removed: 'U 盘已移除', applied: '策略已应用', failed: '执行失败', blocked: '已阻止访问', readonly: '已切换只读' }
const ACTION_LABEL = { off: '未限制', readonly: '只读', blocked: '禁止使用' }
const formatEventTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const syncStatusText = (policy) => {
  const summary = policy.syncSummary || {}
  const targetCount = Number(policy.targetDeviceCount || 0)
  if (!summary.total) return '等待首次同步'
  if (summary.failed) return `执行 ${summary.succeeded || 0}/${targetCount} · 失败 ${summary.failed}`
  if (summary.queued) return `执行 ${summary.succeeded || 0}/${targetCount} · 待回传 ${summary.queued}`
  return `执行 ${summary.succeeded || 0}/${targetCount} 台终端`
}
const flattenDepartments = (nodes, output = [], depth = 0) => { nodes.forEach((node) => { if (node.kind === 'company') { flattenDepartments(node.children || [], output, depth); return } if (node.kind === 'department') { output.push({ id: node.id, name: node.name, depth }); flattenDepartments(node.children || [], output, depth + 1) } }); return output }
const flattenEmployees = (nodes, output = [], departmentName = '未分组') => { nodes.forEach((node) => { if (node.kind === 'company') { flattenEmployees(node.children || [], output, departmentName); return } if (node.kind === 'department') { flattenEmployees(node.children || [], output, node.name); return } if (node.kind === 'account' || node.kind === 'employee' || node.kind === 'device') output.push({ id: node.id, name: node.name, departmentName }) }); return output }
const flattenDevices = (nodes, output = []) => { nodes.forEach((node) => { if (node.kind === 'account') { if (node.currentDeviceId) output.push({ id: node.currentDeviceId, name: node.currentDeviceName || node.name, employeeName: node.name }); return } if (node.kind === 'employee' || node.kind === 'device') { output.push({ id: node.id, name: node.name, employeeName: node.employeeName || node.name }); return } flattenDevices(node.children || [], output) }); return output }

function ScopePicker({ title, items, selected, onChange, renderMeta }) {
  return (
    <div className="policy-scope-picker">
      <span>{title}</span>
      <div className="policy-scope-list">
        {items.map((item) => (
          <label key={item.id} className={selected.includes(item.id) ? 'is-selected' : ''}>
            <input type="checkbox" checked={selected.includes(item.id)} onChange={() => onChange(selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id])} />
            <span><b>{item.name}</b><small>{renderMeta(item)}</small></span>
          </label>
        ))}
      </div>
    </div>
  )
}

function PolicyFormDialog({ policy, departments, employees, onSave, onClose }) {
  const [form, setForm] = useState({
    name: policy?.name || '',
    description: policy?.description || '',
    enabled: policy?.enabled ?? true,
    priority: policy?.priority || 100,
    scopeDepartmentIds: policy?.scopeDepartmentIds || [],
    scopeEmployeeIds: policy?.scopeEmployeeIds || [],
    rules: {
      usbMode: 'off', appMode: 'off', appList: '', websiteMode: 'off', websiteList: '',
      printMode: 'allow', fileAudit: false, ...(policy?.rules || {}),
    },
  })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const updateRule = (key, value) => setForm((current) => ({ ...current, rules: { ...current.rules, [key]: value } }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.name.trim()) return setError('请输入策略名称')
    if (!form.scopeDepartmentIds.length && !form.scopeEmployeeIds.length) return setError('请至少选择一个部门或员工')
    setStatus('loading'); setError('')
    try {
      await onSave({ ...form, name: form.name.trim() })
      onClose()
    } catch (saveError) { setError(saveError.message || '策略保存失败'); setStatus('idle') }
  }
  return (
    <DialogShell title={policy ? '编辑策略' : '新增策略'} description="配置策略规则、优先级和应用范围" onClose={onClose}>
      <form className="management-form policy-form" onSubmit={submit}>
        <div className="management-form-grid">
          <label><span>策略名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：研发终端基础策略" autoFocus /></label>
          <label><span>优先级（数字越小越优先）</span><input type="number" min="1" max="999" value={form.priority} onChange={(event) => update('priority', Number(event.target.value))} /></label>
        </div>
        <label><span>策略说明</span><textarea rows="2" value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="说明策略用途和适用范围" /></label>
        <div className="policy-scope-grid">
          <ScopePicker title="管辖部门" items={departments} selected={form.scopeDepartmentIds} onChange={(value) => update('scopeDepartmentIds', value)} renderMeta={() => '部门及下级部门'} />
          <ScopePicker title="指定员工/电脑" items={employees} selected={form.scopeEmployeeIds} onChange={(value) => update('scopeEmployeeIds', value)} renderMeta={(item) => item.departmentName} />
        </div>
        <section className="policy-rules-section">
          <h3>规则配置</h3>
          <div className="policy-rule-grid">
            <label><span>U盘管控</span><select value={form.rules.usbMode} onChange={(event) => updateRule('usbMode', event.target.value)}><option value="off">不限制</option><option value="readonly">只读</option><option value="blocked">禁止使用</option></select></label>
            <label><span>打印管控</span><select value={form.rules.printMode} onChange={(event) => updateRule('printMode', event.target.value)}><option value="allow">允许</option><option value="audit">仅记录审计</option><option value="blocked">禁止打印</option></select></label>
            <label><span>应用管控</span><select value={form.rules.appMode} onChange={(event) => updateRule('appMode', event.target.value)}><option value="off">不限制</option><option value="blocklist">黑名单</option><option value="allowlist" disabled>白名单（暂未开放）</option></select></label>
            <label><span>网站管控</span><select value={form.rules.websiteMode} onChange={(event) => updateRule('websiteMode', event.target.value)}><option value="off">不限制</option><option value="blocklist">黑名单</option><option value="allowlist" disabled>白名单（暂未开放）</option></select></label>
          </div>
          <div className="management-form-grid">
            <label><span>应用名称列表（换行分隔）</span><textarea rows="3" value={form.rules.appList} onChange={(event) => updateRule('appList', event.target.value)} placeholder={'例如：\nWeChat.exe\nSteam.exe'} /></label>
            <label><span>网站域名列表（换行分隔）</span><textarea rows="3" value={form.rules.websiteList} onChange={(event) => updateRule('websiteList', event.target.value)} placeholder={'例如：\nexample.com\ngame.example.com'} /></label>
          </div>
          <label className="management-checkbox"><input type="checkbox" checked={form.rules.fileAudit} onChange={(event) => updateRule('fileAudit', event.target.checked)} />启用文件操作审计</label>
          <div className="policy-rule-hint">U 盘策略由员工电脑上的 Agent 服务执行；首次应用或切换模式后，可能需要重新插拔 U 盘才能完全生效。</div>
        </section>
        <label className="management-checkbox"><input type="checkbox" checked={form.enabled} onChange={(event) => update('enabled', event.target.checked)} />保存后立即启用策略</label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="submit" className="primary" disabled={status === 'loading'}>{status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}{policy ? '保存策略' : '创建策略'}</button></div>
      </form>
    </DialogShell>
  )
}

export default function PolicyCenterPage({ mode = 'manage' }) {
  const [policies, setPolicies] = useState([])
  const [policyEvents, setPolicyEvents] = useState([])
  const [departments, setDepartments] = useState([])
  const [employees, setEmployees] = useState([])
  const [devices, setDevices] = useState([])
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [editor, setEditor] = useState(null)
  const manageMode = mode === 'manage'

  useEffect(() => {
    let active = true
    setStatus('loading'); setError('')
    Promise.all([fetchPolicies(), fetchOrganizationTree(), fetchPolicyEvents()]).then(([policyData, tree, eventData]) => {
      if (!active) return
      setPolicies(policyData); setPolicyEvents(eventData); setDepartments(flattenDepartments(tree)); setEmployees(flattenEmployees(tree)); setDevices(flattenDevices(tree)); setStatus('success')
    }).catch((loadError) => { if (active) { setError(loadError.message || '策略数据加载失败'); setStatus('error') } })
    return () => { active = false }
  }, [reloadKey])

  const showNotice = (message) => { setNotice(message); window.setTimeout(() => setNotice(''), 2400) }
  const filtered = useMemo(() => policies.filter((policy) => {
    if (statusFilter === 'enabled' && !policy.enabled) return false
    if (statusFilter === 'disabled' && policy.enabled) return false
    const query = keyword.trim().toLowerCase()
    return !query || [policy.name, policy.description, ...(RULE_SUMMARY(policy.rules))].some((value) => String(value || '').toLowerCase().includes(query))
  }), [keyword, policies, statusFilter])
  const stats = { total: policies.length, enabled: policies.filter((policy) => policy.enabled).length, targeted: new Set(policies.flatMap((policy) => policy.targetDeviceIds || [])).size, conflicts: policies.filter((policy) => policy.enabled && policies.some((other) => other.id !== policy.id && other.enabled && other.priority === policy.priority && (other.scopeDepartmentIds || []).some((id) => (policy.scopeDepartmentIds || []).includes(id)))).length }
  const usbEvents = policyEvents.filter((event) => event.ruleType === 'usb').slice(0, 8)

  const savePolicy = async (payload) => {
    if (editor?.id) await updatePolicy(editor.id, payload)
    else await createPolicy(payload)
    showNotice(editor?.id ? '策略已更新并开始同步' : '策略已创建并开始同步')
    setReloadKey((value) => value + 1)
  }
  const togglePolicy = async (policy) => { await updatePolicy(policy.id, { enabled: !policy.enabled }); showNotice(policy.enabled ? '策略已停用' : '策略已启用'); setReloadKey((value) => value + 1) }
  const copyPolicy = async (policy) => { await duplicatePolicy(policy.id); showNotice('策略已复制'); setReloadKey((value) => value + 1) }
  const removePolicy = async (policy) => { if (!window.confirm(`确定删除策略「${policy.name}」吗？`)) return; await deletePolicy(policy.id); showNotice('策略已删除'); setReloadKey((value) => value + 1) }

  return (
    <section className="policy-center-page" aria-label={manageMode ? '策略集管理' : '策略使用'}>
      <header className="policy-page-head"><div><span><ShieldCheck size={19} /></span><div><h2>{manageMode ? '策略集管理' : '策略使用'}</h2><p>{manageMode ? '创建安全策略并按部门或员工下发到终端 Agent。' : '查看策略优先级、应用范围和在用终端。'}</p></div></div><div>{manageMode && <button type="button" className="primary" onClick={() => setEditor({ mode: 'create' })}><Plus size={14} />新增策略</button>}<button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button></div></header>
      <div className="policy-stat-grid"><div><small>策略总数</small><b>{stats.total}</b></div><div className="is-enabled"><small>已启用</small><b>{stats.enabled}</b></div><div><small>覆盖终端</small><b>{stats.targeted}</b></div><div className="is-warning"><small>同优先级冲突</small><b>{stats.conflicts}</b></div></div>
      <section className="policy-execution-panel">
        <header><div><span><Usb size={16} /></span><div><strong>U盘执行记录</strong><small>展示 Agent 最近回传的 U 盘检测、策略应用和违规事件</small></div></div><em>{usbEvents.length} 条</em></header>
        {usbEvents.length ? <div className="policy-event-list">{usbEvents.map((event) => <article key={event.id}><span className={`policy-event-icon${event.eventType === 'failed' ? ' is-error' : ''}`}><Monitor size={14} /></span><div><b>{EVENT_TYPE_LABEL[event.eventType] || event.eventType}</b><small>{event.deviceName}{event.employeeName ? ` · ${event.employeeName}` : ''}</small></div><span className="policy-event-target">{event.target || '本机 U 盘'}<small>{ACTION_LABEL[event.action] || event.action || '—'}</small></span><time><Clock3 size={11} />{formatEventTime(event.createdAt)}</time></article>)}</div> : <div className="policy-event-empty"><Usb size={20} /><span>暂无 U 盘执行事件，策略同步后会自动显示</span></div>}
      </section>
      <div className="policy-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索策略名称、说明或规则" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用</option><option value="disabled">已停用</option></select></div>
      {status === 'loading' ? <div className="policy-state"><LoaderCircle size={20} className="login-spinner" />正在加载策略...</div> : status === 'error' ? <div className="policy-state is-error"><AlertTriangle size={18} />{error}</div> : filtered.length === 0 ? <div className="policy-state"><ShieldOff size={28} /><strong>暂无策略</strong><span>{manageMode ? '点击“新增策略”创建第一条终端安全策略。' : '当前没有匹配的策略使用记录。'}</span></div> : <div className="policy-list">{filtered.map((policy) => <article className={`policy-card${policy.enabled ? ' is-enabled' : ' is-disabled'}`} key={policy.id}><div className="policy-priority">P{policy.priority}</div><div className="policy-card-main"><header><h3>{policy.name}</h3><span className={policy.enabled ? 'is-on' : 'is-off'}>{policy.enabled ? '已启用' : '已停用'}</span></header><p>{policy.description || '暂无说明'}</p><div className="policy-rule-tags">{RULE_SUMMARY(policy.rules).map((rule) => <span key={rule}>{rule}</span>)}</div></div><div className="policy-targets"><Users size={15} /><div><b>{policy.targetDeviceCount || 0} 台终端</b><small>{(policy.scopeDepartmentIds || []).length} 个部门 · {(policy.scopeEmployeeIds || []).length} 名员工/电脑</small><small className={policy.syncSummary?.failed ? 'policy-sync-status is-error' : 'policy-sync-status'}>{syncStatusText(policy)}</small></div></div><div className="policy-card-actions">{manageMode && <><button type="button" onClick={() => setEditor(policy)}><Edit3 size={13} />编辑</button><button type="button" onClick={() => copyPolicy(policy)}><Copy size={13} />复制</button><button type="button" onClick={() => togglePolicy(policy)}>{policy.enabled ? <ShieldOff size={13} /> : <CheckCircle2 size={13} />}{policy.enabled ? '停用' : '启用'}</button><button type="button" className="is-danger" onClick={() => removePolicy(policy)}><Trash2 size={13} />删除</button></>}{!manageMode && <span className="policy-usage-label">在用</span>}</div></article>)}</div>}
      {notice && <div className="policy-toast"><CheckCircle2 size={14} />{notice}</div>}
      {editor && <PolicyFormDialog policy={editor.id ? editor : null} departments={departments} employees={employees} onSave={savePolicy} onClose={() => setEditor(null)} />}
    </section>
  )
}
