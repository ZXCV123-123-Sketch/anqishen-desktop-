import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Database, ExternalLink, FolderOpen, Globe2, LoaderCircle, Network, Pencil, Plus, RefreshCw, Save, Search, Server, ShieldAlert, Trash2 } from 'lucide-react'
import { createInternalConnection, deleteInternalConnection, fetchInternalConnections, fetchOrganizationTree, updateInternalConnection } from './api'
import { DialogShell } from './ManagementDialogs'
import { RecipientTree } from './FileDistributionDialog'
import { copyText } from './clipboard'
import { toWebsiteUrl } from './websiteUtils'
import './application-control.css'
import './website-library.css'
import './internal-connections.css'

const RESOURCE_TYPES = {
  web: { label: '内网系统', icon: Globe2, tone: 'web' },
  share: { label: '共享目录', icon: FolderOpen, tone: 'share' },
  remote: { label: '远程桌面', icon: Network, tone: 'remote' },
  database: { label: '数据库', icon: Database, tone: 'database' },
  other: { label: '其他资源', icon: Server, tone: 'other' },
}
const EMPTY_FORM = { name: '', resourceType: 'web', address: '', enabled: true, note: '', allEmployees: true, departmentIds: [], employeeIds: [] }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

function InternalConnectionDialog({ editing, tree, onClose, onSaved }) {
  const [form, setForm] = useState(editing ? { name: editing.name, resourceType: editing.resourceType, address: editing.address, enabled: editing.enabled, note: editing.note, allEmployees: editing.allEmployees !== false, departmentIds: editing.departmentIds || [], employeeIds: editing.employeeIds || [] } : { ...EMPTY_FORM })
  const [expanded, setExpanded] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const toggleDepartment = (id) => update('departmentIds', form.departmentIds.includes(id) ? form.departmentIds.filter((item) => item !== id) : [...form.departmentIds, id])
  const toggleEmployee = (id) => update('employeeIds', form.employeeIds.includes(id) ? form.employeeIds.filter((item) => item !== id) : [...form.employeeIds, id])
  const save = async () => {
    if (!form.name.trim() || !form.address.trim()) return setError('请填写资源名称和资源地址')
    if (!form.allEmployees && !form.departmentIds.length && !form.employeeIds.length) return setError('请选择全部员工、部门或具体员工')
    setSaving(true); setError('')
    try {
      if (editing) await updateInternalConnection(editing.id, form)
      else await createInternalConnection(form)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={editing ? '编辑内部资源' : '新增内部资源'} description="维护内网系统、共享目录、远程桌面和数据库入口" onClose={onClose} className="website-rule-dialog internal-connection-dialog">
      <div className="website-rule-form">
        <div className="website-rule-grid internal-connection-primary-grid">
          <label><span>资源名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：OA办公系统" maxLength={100} autoFocus /></label>
          <label><span>资源类型</span><select value={form.resourceType} onChange={(event) => update('resourceType', event.target.value)}>{Object.entries(RESOURCE_TYPES).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select></label>
          <label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label>
        </div>
        <label><span>资源地址</span><input value={form.address} onChange={(event) => update('address', event.target.value)} placeholder={form.resourceType === 'web' ? '例如：https://oa.company.local' : form.resourceType === 'share' ? '例如：\\\\fileserver\\share' : '例如：192.168.1.20:3389'} maxLength={500} /><small>{form.resourceType === 'web' ? '网页资源支持直接打开；未填写协议时自动使用 HTTPS。' : '共享目录、远程桌面和数据库地址以复制使用为主，后续桌面客户端会接入系统原生打开。'}</small></label>
        <label><span>用途说明</span><textarea value={form.note} onChange={(event) => update('note', event.target.value)} placeholder="填写访问用途、使用说明或负责人（选填）" maxLength={1000} /></label>
        <section className="website-audience-card"><header><Globe2 size={15} /><div><strong>员工端可见范围</strong><span>只有选中的员工登录后才能看到这个内部资源</span></div><em>{form.allEmployees ? '全部员工' : `${form.departmentIds.length} 部门 / ${form.employeeIds.length} 员工`}</em></header><label className="website-audience-all"><input type="checkbox" checked={form.allEmployees} onChange={(event) => update('allEmployees', event.target.checked)} />全部员工可见</label>{!form.allEmployees && <div className="file-recipient-tree website-audience-tree"><RecipientTree nodes={tree} selectedDepartments={form.departmentIds} selectedEmployees={form.employeeIds} toggleDepartment={toggleDepartment} toggleEmployee={toggleEmployee} expanded={expanded} setExpanded={setExpanded} /></div>}</section>
        {error && <div className="website-rule-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}

export default function InternalConnectionsPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, web: 0, share: 0, remote: 0, enabled: 0 } })
  const [tree, setTree] = useState([])
  const [keyword, setKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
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
    Promise.all([fetchInternalConnections(), fetchOrganizationTree()]).then(([result, organization]) => {
      if (!active) return
      setData(result)
      setTree(organization)
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '内部互联区加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.items.filter((item) => {
      if (typeFilter !== 'all' && item.resourceType !== typeFilter) return false
      if (statusFilter === 'enabled' && !item.enabled) return false
      if (statusFilter === 'disabled' && item.enabled) return false
      return !query || [item.name, item.address, item.note, item.audienceLabel].join(' ').toLowerCase().includes(query)
    })
  }, [data.items, keyword, statusFilter, typeFilter])

  const copyAddress = async (item) => {
    const copied = await copyText(item.address)
    setNotice(copied ? `已复制「${item.name}」的资源地址` : '复制失败，请手动选择资源地址')
    if (copied) window.setTimeout(() => setNotice(''), 2500)
  }
  const remove = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteInternalConnection(deleteTarget.id)
      setDeleteTarget(null)
      setReloadKey((value) => value + 1)
    } finally { setDeleting(false) }
  }

  return (
    <section className="application-control-page internal-connections-page">
      <header className="app-control-head"><div><span><Network size={19} /></span><div><h2>内部互联区</h2><p>集中维护内网系统、共享目录、远程桌面和数据库访问入口</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => { setEditing(null); setFormOpen(true) }}><Plus size={14} />新增资源</button></div></header>
      <div className="app-control-stats internal-connection-stats"><article><span className="is-blue"><Network size={17} /></span><div><small>内部资源</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><Globe2 size={17} /></span><div><small>内网系统</small><b>{data.stats.web}</b></div></article><article><span className="is-cyan"><FolderOpen size={17} /></span><div><small>共享目录</small><b>{data.stats.share}</b></div></article><article><span className="is-orange"><Server size={17} /></span><div><small>远程连接</small><b>{data.stats.remote}</b></div></article></div>
      {notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}
      <div className="website-library-toolbar internal-connection-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索资源名称、地址、说明或可见范围" /></label><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">全部类型</option>{Object.entries(RESOURCE_TYPES).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div>
      <div className="website-library-table internal-connection-table">
        {status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载内部资源...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><Network size={28} /><strong>没有匹配的内部资源</strong><span>点击“新增资源”添加内网入口</span></div> : <><div className="internal-connection-row is-head"><span>资源</span><span>类型</span><span>资源地址</span><span>可见范围</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((item) => { const meta = RESOURCE_TYPES[item.resourceType] || RESOURCE_TYPES.other; const Icon = meta.icon; return <div className="internal-connection-row" key={item.id}><span className="website-resource-cell"><i className={`is-${meta.tone}`}><Icon size={15} /></i><b>{item.name}</b><small>{item.note || '未填写说明'}</small></span><span><em className={`internal-type is-${meta.tone}`}>{meta.label}</em></span><span className="internal-connection-address">{item.address}</span><span className="website-audience-label">{item.audienceLabel || '全部员工'}</span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="website-row-actions">{item.resourceType === 'web' && <a href={toWebsiteUrl(item.address)} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />打开</a>}<button type="button" onClick={() => copyAddress(item)}><Copy size={12} />复制</button><button type="button" onClick={() => { setEditing(item); setFormOpen(true) }}><Pencil size={12} />编辑</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={12} />删除</button></span></div> })}</>}
      </div>
      {formOpen && <InternalConnectionDialog editing={editing} tree={tree} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); setReloadKey((value) => value + 1) }} />}
      {deleteTarget && <DialogShell title="删除内部资源" description="删除后员工端将不再显示这个入口" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.name}」吗？</strong><span>此操作不可撤销。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}