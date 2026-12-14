import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, Copy, GitBranch, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, ShieldCheck, Trash2, Users } from 'lucide-react'
import { createApprovalWorkflowTemplate, deleteApprovalWorkflowTemplate, fetchApprovalWorkflowApprovers, fetchApprovalWorkflowTemplates, updateApprovalWorkflowTemplate } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './website-library.css'
import './approval-workflow.css'

const CATEGORIES = {
  remote: '远程协助',
  device: '设备外设',
  software: '软件安装',
  network: '网络访问',
  data: '数据外发',
  other: '其他审批',
}
const APPROVER_TYPES = {
  department_head: '直属部门负责人',
  super_admin: '超级管理员',
  specified_admin: '指定管理员',
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const makeStep = (index = 0) => ({
  id: `step-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
  name: index === 0 ? '负责人审批' : `审批节点 ${index + 1}`,
  approverType: 'department_head',
  approverId: '',
  slaHours: 24,
})
const createForm = (source) => source ? {
  name: source.name,
  category: source.category,
  description: source.description || '',
  enabled: source.enabled !== false,
  steps: source.steps.map((step) => ({ ...step })),
} : {
  name: '',
  category: 'remote',
  description: '',
  enabled: true,
  steps: [makeStep(0)],
}
const createCloneForm = (source) => {
  const cloneSuffix = ' - 副本'
  return {
    ...createForm(source),
    name: `${source.name.slice(0, 100 - cloneSuffix.length)}${cloneSuffix}`,
    enabled: true,
    steps: source.steps.map((step, index) => ({ ...step, id: `step-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}` })),
  }
}

function ApprovalWorkflowDialog({ mode, source, approvers, onClose, onSaved }) {
  const cloned = mode === 'clone' && source
  const initial = createForm(source)
  const [form, setForm] = useState(cloned ? createCloneForm(source) : initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const updateStep = (index, key, value) => update('steps', form.steps.map((step, currentIndex) => currentIndex === index ? { ...step, [key]: value, ...(key === 'approverType' ? { approverId: '' } : {}) } : step))
  const moveStep = (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= form.steps.length) return
    const next = [...form.steps]
    ;[next[index], next[target]] = [next[target], next[index]]
    update('steps', next)
  }
  const removeStep = (index) => update('steps', form.steps.filter((_, currentIndex) => currentIndex !== index))
  const save = async () => {
    if (!form.name.trim()) return setError('请填写审批流程名称')
    if (!form.steps.length) return setError('请至少添加一个审批节点')
    if (form.steps.some((step) => !step.name.trim())) return setError('审批节点名称不能为空')
    if (form.steps.some((step) => step.approverType === 'specified_admin' && !step.approverId)) return setError('请为指定管理员节点选择审批人')
    if (form.steps.some((step) => step.approverType === 'specified_admin' && !approvers.some((approver) => approver.id === step.approverId))) return setError('指定管理员已失效或不可用，请重新选择审批人')
    setSaving(true); setError('')
    try {
      if (mode === 'edit') await updateApprovalWorkflowTemplate(source.id, form)
      else await createApprovalWorkflowTemplate(form)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={mode === 'edit' ? '编辑审批流程' : mode === 'clone' ? '克隆审批流程' : '新增审批流程'} description="按顺序配置审批节点、审批人和节点处理时限" onClose={onClose} className="approval-workflow-dialog">
      <div className="approval-workflow-form">
        <div className="approval-basic-grid">
          <label><span>流程名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：远程协助申请审批" maxLength={100} autoFocus /></label>
          <label><span>业务分类</span><select value={form.category} onChange={(event) => update('category', event.target.value)}>{Object.entries(CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          <label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label>
        </div>
        <label className="approval-description"><span>流程说明</span><textarea value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="填写适用场景、审批要求或注意事项（选填）" maxLength={1000} /></label>
        <section className="approval-step-section">
          <header><div><GitBranch size={16} /><span><strong>审批节点</strong><small>节点按照从上到下的顺序依次审批</small></span></div><button type="button" onClick={() => update('steps', [...form.steps, makeStep(form.steps.length)])} disabled={form.steps.length >= 8}><Plus size={13} />添加节点</button></header>
          <div className="approval-step-list">
            {form.steps.map((step, index) => (
              <article className="approval-step-card" key={step.id}>
                <span className="approval-step-index">{index + 1}</span>
                <div className="approval-step-fields">
                  <label><span>节点名称</span><input value={step.name} onChange={(event) => updateStep(index, 'name', event.target.value)} placeholder="例如：部门负责人审批" maxLength={80} /></label>
                  <label><span>审批人</span><select value={step.approverType} onChange={(event) => updateStep(index, 'approverType', event.target.value)}>{Object.entries(APPROVER_TYPES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
                  {step.approverType === 'specified_admin' ? <label><span>指定管理员</span><select value={step.approverId} onChange={(event) => updateStep(index, 'approverId', event.target.value)}><option value="">请选择管理员</option>{step.approverId && !approvers.some((approver) => approver.id === step.approverId) && <option value={step.approverId}>{step.approverName || '指定管理员'}（已失效）</option>}{approvers.map((approver) => <option value={approver.id} key={approver.id}>{approver.displayName}（{approver.username}）</option>)}</select></label> : <div className="approval-approver-preview"><span>审批人</span><strong>{APPROVER_TYPES[step.approverType]}</strong></div>}
                  <label><span>处理时限</span><div className="approval-sla-input"><input type="number" min="1" max="168" value={step.slaHours} onChange={(event) => updateStep(index, 'slaHours', event.target.value)} /><em>小时</em></div></label>
                </div>
                <div className="approval-step-actions"><button type="button" aria-label="上移节点" disabled={index === 0} onClick={() => moveStep(index, -1)}><ChevronUp size={13} /></button><button type="button" aria-label="下移节点" disabled={index === form.steps.length - 1} onClick={() => moveStep(index, 1)}><ChevronDown size={13} /></button><button type="button" className="is-danger" aria-label="删除节点" disabled={form.steps.length === 1} onClick={() => removeStep(index)}><Trash2 size={13} /></button></div>
              </article>
            ))}
          </div>
        </section>
        {error && <div className="website-rule-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}

export default function ApprovalWorkflowPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, enabled: 0, multiStep: 0, totalSteps: 0 } })
  const [approvers, setApprovers] = useState([])
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [toggleId, setToggleId] = useState('')
  const noticeTimer = useRef(null)

  useEffect(() => {
    let active = true
    setStatus('loading')
    Promise.all([fetchApprovalWorkflowTemplates(), fetchApprovalWorkflowApprovers()]).then(([result, approverList]) => {
      if (!active) return
      setData(result)
      setApprovers(approverList)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '审批流程库加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (statusFilter === 'enabled' && !item.enabled) return false
      if (statusFilter === 'disabled' && item.enabled) return false
      return !query || [item.name, item.description, CATEGORIES[item.category], ...item.steps.map((step) => `${step.name} ${step.approverName}`)].join(' ').toLowerCase().includes(query)
    })
  }, [category, data.items, keyword, statusFilter])

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  const showNotice = (message) => { setNotice(message); window.clearTimeout(noticeTimer.current); noticeTimer.current = window.setTimeout(() => setNotice(''), 2400) }
  const toggleTemplate = async (template) => {
    setToggleId(template.id)
    try {
      await updateApprovalWorkflowTemplate(template.id, { enabled: !template.enabled })
      showNotice(template.enabled ? `已停用「${template.name}」` : `已启用「${template.name}」`)
      setReloadKey((value) => value + 1)
    } catch (toggleError) { showNotice(toggleError.message || '状态更新失败') } finally { setToggleId('') }
  }
  const remove = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteApprovalWorkflowTemplate(deleteTarget.id)
      setDeleteTarget(null)
      showNotice('审批流程已删除')
      setReloadKey((value) => value + 1)
    } catch (deleteError) { showNotice(deleteError.message || '删除失败') } finally { setDeleting(false) }
  }

  return (
    <section className="application-control-page approval-workflow-page">
      <header className="app-control-head"><div><span><GitBranch size={19} /></span><div><h2>审批流程库</h2><p>维护远程协助、设备、软件、网络和数据外发等审批模板</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={14} />新增流程</button></div></header>
      <div className="app-control-stats approval-workflow-stats"><article><span className="is-blue"><GitBranch size={17} /></span><div><small>审批模板</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><ShieldCheck size={17} /></span><div><small>已启用</small><b>{data.stats.enabled}</b></div></article><article><span className="is-cyan"><Users size={17} /></span><div><small>多级审批</small><b>{data.stats.multiStep}</b></div></article><article><span className="is-orange"><ClipboardCheck size={17} /></span><div><small>审批节点</small><b>{data.stats.totalSteps}</b></div></article></div>
      {notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}
      <div className="website-library-toolbar approval-workflow-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索流程名称、说明、分类或审批节点" /></label><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">全部分类</option>{Object.entries(CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div>
      <div className="website-library-table approval-workflow-table">
        {status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载审批流程...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><GitBranch size={28} /><strong>没有匹配的审批流程</strong><span>点击“新增流程”创建审批模板</span></div> : <><div className="approval-workflow-row is-head"><span>审批流程</span><span>业务分类</span><span>审批节点</span><span>节点数</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((item) => <div className="approval-workflow-row" key={item.id}><span className="website-resource-cell"><i><GitBranch size={15} /></i><b title={item.name}>{item.name}</b><small>{item.description || '未填写流程说明'}</small></span><span><em className="approval-category">{CATEGORIES[item.category] || '其他审批'}</em></span><span className="approval-flow-preview">{item.steps.map((step, index) => <span key={step.id}>{index > 0 && <em>→</em>}<b>{step.name}</b><small>{step.approverName} · {step.slaHours}小时{step.approverAvailable === false ? ' · 已失效' : ''}</small></span>)}</span><span><em className="approval-step-count">{item.stepCount} 级</em></span><span><em className={item.hasUnavailableApprover ? 'approval-status-invalid' : item.enabled ? 'is-enabled' : 'is-disabled'}>{item.hasUnavailableApprover ? '审批人失效' : item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="website-row-actions"><button type="button" disabled={toggleId === item.id || (!item.enabled && item.hasUnavailableApprover)} title={!item.enabled && item.hasUnavailableApprover ? '请先编辑流程并重新选择审批人' : ''} onClick={() => toggleTemplate(item)}>{toggleId === item.id ? <LoaderCircle size={12} className="login-spinner" /> : <ShieldCheck size={12} />}{item.enabled ? '停用' : '启用'}</button><button type="button" onClick={() => setDialog({ mode: 'edit', source: item })}><Pencil size={12} />编辑</button><button type="button" onClick={() => setDialog({ mode: 'clone', source: item })}><Copy size={12} />克隆</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={12} />删除</button></span></div>)}</>}
      </div>
      {dialog && <ApprovalWorkflowDialog mode={dialog.mode} source={dialog.source} approvers={approvers} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); showNotice(dialog.mode === 'clone' ? '审批流程已克隆' : '审批流程已保存'); setReloadKey((value) => value + 1) }} />}
      {deleteTarget && <DialogShell title="删除审批流程" description="删除后该审批模板将不能再被业务引用" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.name}」吗？</strong><span>此操作不可撤销。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}