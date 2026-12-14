import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, Copy, Filter, GitBranch, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react'
import { createConditionTemplate, deleteConditionTemplate, fetchConditionTemplates, updateConditionTemplate } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './website-library.css'
import './condition-library.css'

const CATEGORIES = {
  device: '设备条件', user: '员工条件', network: '网络条件', time: '时间条件',
  application: '应用条件', file: '文件条件', security: '安全条件', other: '其他条件',
}
const FIELDS = {
  deviceOs: { label: '操作系统', group: '设备', placeholder: 'Windows 11 / macOS 15' },
  deviceModel: { label: '设备型号', group: '设备', placeholder: 'ThinkPad X1' },
  ipAddress: { label: 'IP 地址', group: '网络', placeholder: '192.168.1.10 或 CIDR' },
  onlineStatus: { label: '在线状态', group: '设备', placeholder: 'online / offline' },
  department: { label: '所属部门', group: '员工', placeholder: '技术部' },
  employeeNo: { label: '员工编号', group: '员工', placeholder: 'EMP-001' },
  appName: { label: '应用名称', group: '应用', placeholder: 'Microsoft Word' },
  processName: { label: '进程名称', group: '应用', placeholder: 'WINWORD.EXE' },
  windowTitle: { label: '窗口标题', group: '应用', placeholder: '合同文档.docx' },
  websiteDomain: { label: '网站域名', group: '网络', placeholder: 'example.com' },
  fileExtension: { label: '文件扩展名', group: '文件', placeholder: 'docx,xlsx,pdf' },
  fileName: { label: '文件名', group: '文件', placeholder: '客户资料' },
  usbVendorId: { label: 'USB 厂商 ID', group: '设备', placeholder: 'VID_1234' },
  weekday: { label: '星期', group: '时间', placeholder: '1,2,3,4,5 或 周一' },
  timeRange: { label: '时间范围', group: '时间', placeholder: '19:00-23:59' },
}
const OPERATORS = {
  equals: '等于', not_equals: '不等于', contains: '包含', not_contains: '不包含',
  starts_with: '开头是', ends_with: '结尾是', in: '属于列表', not_in: '不属于列表',
  greater_than: '大于', greater_than_or_equal: '大于等于', less_than: '小于',
  less_than_or_equal: '小于等于', between: '位于区间',
}
const EMPTY_FORM = { name: '', category: 'device', description: '', matchMode: 'all', enabled: true, conditions: [] }
const makeCondition = (index = 0) => ({ id: `condition-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`, field: 'deviceOs', operator: 'equals', value: '' })
const createForm = (source) => source ? { name: source.name, category: source.category, description: source.description || '', matchMode: source.matchMode, enabled: source.enabled, conditions: source.conditions.map((condition) => ({ ...condition })) } : { ...EMPTY_FORM, conditions: [makeCondition(0)] }
const cloneSuffix = ' - 副本'
const createCloneForm = (source) => ({ ...createForm(source), name: `${source.name.slice(0, 100 - cloneSuffix.length)}${cloneSuffix}`, enabled: true, conditions: source.conditions.map((condition, index) => ({ ...condition, id: `condition-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}` })) })
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const conditionText = (condition) => `${FIELDS[condition.field]?.label || condition.field} ${OPERATORS[condition.operator] || condition.operator} ${condition.value}`

function ConditionTemplateDialog({ mode, source, onClose, onSaved }) {
  const [form, setForm] = useState(mode === 'edit' ? createForm(source) : mode === 'clone' ? createCloneForm(source) : createForm())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const updateCondition = (index, key, value) => update('conditions', form.conditions.map((condition, currentIndex) => currentIndex === index ? { ...condition, [key]: value } : condition))
  const moveCondition = (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= form.conditions.length) return
    const next = [...form.conditions]
    ;[next[index], next[target]] = [next[target], next[index]]
    update('conditions', next)
  }
  const save = async () => {
    if (!form.name.trim()) return setError('请填写条件模板名称')
    if (!form.conditions.length) return setError('请至少添加一个条件')
    if (form.conditions.some((condition) => !condition.value.trim())) return setError('条件值不能为空')
    setSaving(true); setError('')
    try {
      if (mode === 'edit') await updateConditionTemplate(source.id, form)
      else await createConditionTemplate(form)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={mode === 'edit' ? '编辑条件模板' : mode === 'clone' ? '克隆条件模板' : '新增条件模板'} description="组合设备、员工、网络、时间和文件条件，供策略和规则复用" onClose={onClose} className="condition-template-dialog">
      <div className="condition-template-form">
        <div className="condition-basic-grid"><label><span>模板名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：非工作时间运行设计软件" maxLength={100} autoFocus /></label><label><span>条件分类</span><select value={form.category} onChange={(event) => update('category', event.target.value)}>{Object.entries(CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label><span>匹配方式</span><select value={form.matchMode} onChange={(event) => update('matchMode', event.target.value)}><option value="all">全部条件满足</option><option value="any">任一条件满足</option></select></label><label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label></div>
        <label className="condition-description"><span>模板说明</span><textarea value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="填写适用场景和用途（选填）" maxLength={1000} /></label>
        <section className="condition-editor"><header><div><Filter size={15} /><span><strong>条件列表</strong><small>按顺序配置，最多 20 个条件</small></span></div><button type="button" disabled={form.conditions.length >= 20} onClick={() => update('conditions', [...form.conditions, makeCondition(form.conditions.length)])}><Plus size={13} />添加条件</button></header><div className="condition-list">{form.conditions.map((condition, index) => <article className="condition-item" key={condition.id}><span className="condition-index">{index + 1}</span><label><span>字段</span><select value={condition.field} onChange={(event) => updateCondition(index, 'field', event.target.value)}>{Object.entries(FIELDS).map(([key, value]) => <option value={key} key={key}>{value.group} · {value.label}</option>)}</select></label><label><span>运算符</span><select value={condition.operator} onChange={(event) => updateCondition(index, 'operator', event.target.value)}>{Object.entries(OPERATORS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label className="condition-value-field"><span>条件值</span><input value={condition.value} onChange={(event) => updateCondition(index, 'value', event.target.value)} placeholder={FIELDS[condition.field]?.placeholder || '输入条件值'} maxLength={300} /></label><div className="condition-actions"><button type="button" aria-label="上移条件" disabled={index === 0} onClick={() => moveCondition(index, -1)}><ChevronUp size={13} /></button><button type="button" aria-label="下移条件" disabled={index === form.conditions.length - 1} onClick={() => moveCondition(index, 1)}><ChevronDown size={13} /></button><button type="button" className="is-danger" aria-label="删除条件" disabled={form.conditions.length === 1} onClick={() => update('conditions', form.conditions.filter((_, currentIndex) => currentIndex !== index))}><Trash2 size={13} /></button></div></article>)}</div></section>
        <div className="condition-preview"><strong>条件预览</strong><span>{form.conditions.map(conditionText).join(form.matchMode === 'all' ? ' 且 ' : ' 或 ') || '尚未添加条件'}</span></div>
        {error && <div className="website-rule-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}

export default function ConditionLibraryPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, enabled: 0, allMatch: 0, anyMatch: 0, totalConditions: 0 } })
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('all')
  const [matchMode, setMatchMode] = useState('all-values')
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
  useEffect(() => { let active = true; setStatus('loading'); fetchConditionTemplates().then((result) => { if (active) { setData(result); setStatus('success') } }).catch((loadError) => { if (active) { setError(loadError.message || '条件库加载失败'); setStatus('error') } }); return () => { active = false } }, [reloadKey])
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  const showNotice = (message) => { setNotice(message); window.clearTimeout(noticeTimer.current); noticeTimer.current = window.setTimeout(() => setNotice(''), 2400) }
  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (matchMode !== 'all-values' && item.matchMode !== matchMode) return false
      if (statusFilter === 'enabled' && !item.enabled) return false
      if (statusFilter === 'disabled' && item.enabled) return false
      return !query || [item.name, item.description, CATEGORIES[item.category], ...item.conditions.map(conditionText)].join(' ').toLowerCase().includes(query)
    })
  }, [category, data.items, keyword, matchMode, statusFilter])
  const toggleTemplate = async (template) => { setToggleId(template.id); try { await updateConditionTemplate(template.id, { enabled: !template.enabled }); showNotice(template.enabled ? `已停用「${template.name}」` : `已启用「${template.name}」`); setReloadKey((value) => value + 1) } catch (toggleError) { showNotice(toggleError.message || '状态更新失败') } finally { setToggleId('') } }
  const remove = async () => { if (!deleteTarget) return; setDeleting(true); try { await deleteConditionTemplate(deleteTarget.id); setDeleteTarget(null); showNotice('条件模板已删除'); setReloadKey((value) => value + 1) } catch (deleteError) { showNotice(deleteError.message || '删除失败') } finally { setDeleting(false) } }
  return (
    <section className="application-control-page condition-library-page">
      <header className="app-control-head"><div><span><SlidersHorizontal size={19} /></span><div><h2>条件库</h2><p>维护可复用的设备、员工、网络、时间、应用和文件条件模板</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={14} />新增条件</button></div></header>
      <div className="app-control-stats condition-library-stats"><article><span className="is-blue"><Filter size={17} /></span><div><small>条件模板</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><ShieldCheck size={17} /></span><div><small>已启用</small><b>{data.stats.enabled}</b></div></article><article><span className="is-cyan"><GitBranch size={17} /></span><div><small>全部满足</small><b>{data.stats.allMatch}</b></div></article><article><span className="is-orange"><GitBranch size={17} /></span><div><small>任一满足</small><b>{data.stats.anyMatch}</b></div></article></div>
      {notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}
      <div className="website-library-toolbar condition-library-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索模板名称、说明或条件内容" /></label><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">全部分类</option>{Object.entries(CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select><select value={matchMode} onChange={(event) => setMatchMode(event.target.value)}><option value="all-values">全部匹配方式</option><option value="all">全部满足</option><option value="any">任一满足</option></select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div>
      <div className="website-library-table condition-library-table">{status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载条件模板...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><Filter size={28} /><strong>没有匹配的条件模板</strong><span>点击“新增条件”创建条件组合</span></div> : <><div className="condition-library-row is-head"><span>模板</span><span>分类</span><span>匹配方式</span><span>条件预览</span><span>数量</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((item) => <div className="condition-library-row" key={item.id}><span className="website-resource-cell"><i><Filter size={15} /></i><b title={item.name}>{item.name}</b><small>{item.description || '未填写说明'}</small></span><span><em className="condition-category">{CATEGORIES[item.category] || '其他条件'}</em></span><span><em className={`condition-match-mode is-${item.matchMode}`}>{item.matchMode === 'all' ? '全部满足' : '任一满足'}</em></span><span className="condition-preview-tags">{item.conditions.map((condition, index) => <span key={condition.id}><i>{index > 0 ? (item.matchMode === 'all' ? '且' : '或') : '当'}</i>{conditionText(condition)}</span>)}</span><span>{item.conditionCount} 条</span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="website-row-actions"><button type="button" disabled={toggleId === item.id} onClick={() => toggleTemplate(item)}>{toggleId === item.id ? <LoaderCircle size={12} className="login-spinner" /> : <ShieldCheck size={12} />}{item.enabled ? '停用' : '启用'}</button><button type="button" onClick={() => setDialog({ mode: 'edit', source: item })}><Pencil size={12} />编辑</button><button type="button" onClick={() => setDialog({ mode: 'clone', source: item })}><Copy size={12} />克隆</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={12} />删除</button></span></div>)}</>}</div>
      {dialog && <ConditionTemplateDialog mode={dialog.mode} source={dialog.source} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); showNotice(dialog.mode === 'clone' ? '条件模板已克隆' : '条件模板已保存'); setReloadKey((value) => value + 1) }} />}
      {deleteTarget && <DialogShell title="删除条件模板" description="删除后引用该模板的规则需要重新配置" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.name}」吗？</strong><span>此操作不可撤销。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}