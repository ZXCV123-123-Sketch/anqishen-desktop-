import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, Eye, Globe2, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { createWebsiteLibraryRule, deleteWebsiteLibraryRule, fetchOrganizationTree, fetchWebsiteLibraryRules, updateWebsiteLibraryRule } from './api'
import { DialogShell } from './ManagementDialogs'
import { RecipientTree } from './FileDistributionDialog'
import { copyText } from './clipboard'
import { toWebsiteUrl } from './websiteUtils'
import './application-control.css'
import './website-library.css'
const CATEGORIES=[{key:'office',label:'日常办公'},{key:'development',label:'开发工具'},{key:'design',label:'设计工具'},{key:'ai',label:'AI辅助'},{key:'communication',label:'沟通协作'},{key:'browser',label:'浏览器'},{key:'media',label:'媒体娱乐'},{key:'risk',label:'风险网站'},{key:'other',label:'其他网站'}]
const CATEGORY_MAP=Object.fromEntries(CATEGORIES.map(item=>[item.key,item.label]))
const ACTIONS={allow:{label:'允许访问',tone:'allow'},block:{label:'禁止访问',tone:'block'},audit:{label:'仅审计',tone:'audit'}}
const EMPTY_FORM={name:'',domains:'',category:'office',action:'audit',enabled:true,note:'',allEmployees:true,departmentIds:[],employeeIds:[]}
const formatTime=value=>value?new Date(value).toLocaleString('zh-CN',{hour12:false}):'—'
function WebsiteRuleDialog({ editing, tree, onClose, onSaved }) {
  const [form, setForm] = useState(editing ? { name: editing.name, domains: editing.domains.join('\n'), category: editing.category, action: editing.action, enabled: editing.enabled, note: editing.note, allEmployees: editing.allEmployees !== false, departmentIds: editing.departmentIds || [], employeeIds: editing.employeeIds || [] } : { ...EMPTY_FORM })
  const [expanded, setExpanded] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const toggleDepartment = (id) => update('departmentIds', form.departmentIds.includes(id) ? form.departmentIds.filter((item) => item !== id) : [...form.departmentIds, id])
  const toggleEmployee = (id) => update('employeeIds', form.employeeIds.includes(id) ? form.employeeIds.filter((item) => item !== id) : [...form.employeeIds, id])
  const save = async () => {
    if (!form.name.trim() || !form.domains.trim()) return setError('请填写资源名称和至少一个域名')
    if (!form.allEmployees && !form.departmentIds.length && !form.employeeIds.length) return setError('请选择全部员工、部门或具体员工')
    setSaving(true); setError('')
    try {
      const payload = { ...form, domains: form.domains.split(/[\n,，;；]+/).map((item) => item.trim()).filter(Boolean) }
      if (editing) await updateWebsiteLibraryRule(editing.id, payload)
      else await createWebsiteLibraryRule(payload)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={editing ? '编辑网址资源' : '新增网址资源'} description="维护可复用的网址域名、分类、访问规则和可见范围" onClose={onClose} className="website-rule-dialog">
      <div className="website-rule-form">
        <label><span>资源名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：公司官网或研发文档" maxLength={100} autoFocus /></label>
        <label><span>网址 / 域名</span><textarea value={form.domains} onChange={(event) => update('domains', event.target.value)} placeholder={'example.com\nhttps://docs.example.com'} maxLength={4000} /><small>每行一个网址，也可以使用逗号分隔，最多 50 个</small></label>
        <div className="website-rule-grid"><label><span>网站分类</span><select value={form.category} onChange={(event) => update('category', event.target.value)}>{CATEGORIES.map((category) => <option value={category.key} key={category.key}>{category.label}</option>)}</select></label><label><span>访问规则</span><select value={form.action} onChange={(event) => update('action', event.target.value)}><option value="allow">允许访问</option><option value="block">禁止访问</option><option value="audit">仅审计</option></select></label><label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label></div>
        <label><span>备注</span><textarea value={form.note} onChange={(event) => update('note', event.target.value)} placeholder="填写用途说明（选填）" maxLength={1000} /></label>
        <section className="website-audience-card"><header><Globe2 size={15} /><div><strong>员工端可见范围</strong><span>只有选中的员工登录后才能看到这条网址资源</span></div><em>{form.allEmployees ? '全部员工' : `${form.departmentIds.length} 部门 / ${form.employeeIds.length} 员工`}</em></header><label className="website-audience-all"><input type="checkbox" checked={form.allEmployees} onChange={(event) => update('allEmployees', event.target.checked)} />全部员工可见</label>{!form.allEmployees && <div className="file-recipient-tree website-audience-tree"><RecipientTree nodes={tree} selectedDepartments={form.departmentIds} selectedEmployees={form.employeeIds} toggleDepartment={toggleDepartment} toggleEmployee={toggleEmployee} expanded={expanded} setExpanded={setExpanded} /></div>}</section>
        {error && <div className="website-rule-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}
export default function WebsiteLibraryPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, allowed: 0, blocked: 0, audited: 0, enabled: 0 } })
  const [tree, setTree] = useState([])
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('all')
  const [action, setAction] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    let active = true
    setStatus('loading')
    Promise.all([fetchWebsiteLibraryRules(), fetchOrganizationTree()]).then(([result, organization]) => {
      if (!active) return
      setData(result); setTree(organization); setStatus('success')
    }).catch((loadError) => { if (!active) return; setError(loadError.message || '网址库加载失败'); setStatus('error') })
    return () => { active = false }
  }, [reloadKey])
  const visible = useMemo(() => { const query = keyword.trim().toLowerCase(); return data.items.filter((item) => { if (category !== 'all' && item.category !== category) return false; if (action !== 'all' && item.action !== action) return false; if (statusFilter === 'enabled' && !item.enabled) return false; if (statusFilter === 'disabled' && item.enabled) return false; return !query || [item.name, ...item.domains, item.note, item.audienceLabel].join(' ').toLowerCase().includes(query) }) }, [data.items, keyword, category, action, statusFilter])
  const copyDomains = async (item) => { const copied = await copyText(item.domains.join('\n')); setNotice(copied ? `已复制「${item.name}」的网址` : '复制失败，请手动选择网址'); if (copied) window.setTimeout(() => setNotice(''), 2500) }
  const remove = async () => { if (!deleteTarget) return; setDeleting(true); try { await deleteWebsiteLibraryRule(deleteTarget.id); setDeleteTarget(null); setReloadKey((value) => value + 1) } catch (removeError) { setError(removeError.message || '删除失败') } finally { setDeleting(false) } }
  return <section className="application-control-page website-library-page"><header className="app-control-head"><div><span><Globe2 size={19} /></span><div><h2>网址库</h2><p>维护网站分类、访问规则、员工端可见范围和域名资源</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => { setEditing(null); setFormOpen(true) }}><Plus size={14} />新增网址</button></div></header><div className="app-control-stats website-library-stats"><article><span className="is-blue"><Globe2 size={17} /></span><div><small>网址资源</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><ShieldCheck size={17} /></span><div><small>允许访问</small><b>{data.stats.allowed}</b></div></article><article><span className="is-red"><ShieldAlert size={17} /></span><div><small>禁止访问</small><b>{data.stats.blocked}</b></div></article><article><span className="is-cyan"><Eye size={17} /></span><div><small>仅审计</small><b>{data.stats.audited}</b></div></article></div>{notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}<div className="website-library-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索资源名称、域名、备注或可见范围" /></label><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">全部分类</option>{CATEGORIES.map((item) => <option value={item.key} key={item.key}>{item.label}</option>)}</select><select value={action} onChange={(event) => setAction(event.target.value)}><option value="all">全部规则</option><option value="allow">允许访问</option><option value="block">禁止访问</option><option value="audit">仅审计</option></select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div><div className="website-library-table">{status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载网址库...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><Globe2 size={28} /><strong>没有匹配的网址资源</strong><span>点击“新增网址”添加资源</span></div> : <><div className="website-library-row is-head"><span>资源</span><span>域名</span><span>分类</span><span>规则</span><span>可见范围</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((item) => { const rule = ACTIONS[item.action] || ACTIONS.audit; return <div className="website-library-row" key={item.id}><span className="website-resource-cell"><i><Globe2 size={15} /></i><b>{item.name}</b><small>{item.note || '未填写备注'}</small></span><span className="website-domain-list">{item.domains.map((domain) => <em key={domain}>{domain}</em>)}</span><span>{CATEGORY_MAP[item.category] || '其他网站'}</span><span><em className={`is-${rule.tone}`}>{rule.label}</em></span><span className="website-audience-label">{item.audienceLabel || '全部员工'}</span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="website-row-actions"><a href={toWebsiteUrl(item.domains[0])} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />打开</a><button type="button" onClick={() => copyDomains(item)}><Copy size={12} />复制</button><button type="button" onClick={() => { setEditing(item); setFormOpen(true) }}><Pencil size={12} />编辑</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={12} />删除</button></span></div> })}</>}</div>{formOpen && <WebsiteRuleDialog editing={editing} tree={tree} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); setReloadKey((value) => value + 1) }} />}{deleteTarget && <DialogShell title="删除网址资源" description="删除后该资源将从网址库中移除" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.name}」吗？</strong><span>此操作不可撤销。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}</section>
}
