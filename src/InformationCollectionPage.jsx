import { useEffect, useState } from 'react'
import {
  Building2, CheckCircle2, ClipboardList, Clock3, Database,
  FileText, HardDrive, LoaderCircle, Network, PackageCheck, Plus, RefreshCw,
  Send, ShieldCheck, TriangleAlert, Trash2, UserRound, Users,
} from 'lucide-react'
import { createInformationCollection, deleteInformationCollection, fetchInformationCollections, fetchOrganizationTree } from './api'
import { RecipientTree } from './FileDistributionDialog'
import { DialogShell } from './ManagementDialogs'
import { localDateTimeMin } from './dateTimeInput'
import './application-control.css'
import './file-distribution.css'
import './information-collection.css'

const FIELD_OPTIONS = [
  { key: 'basic', label: '基本信息', description: '姓名、编号、账号、部门', icon: UserRound },
  { key: 'hardware', label: '硬件信息', description: '电脑型号、处理器、内存、磁盘', icon: HardDrive },
  { key: 'software', label: '软件信息', description: '系统、Agent 版本和软件采集状态', icon: PackageCheck },
  { key: 'account', label: '账户信息', description: '员工登录账号和电脑使用账号', icon: ShieldCheck },
  { key: 'network', label: '网络信息', description: 'IP、MAC、网络类型和在线状态', icon: Network },
  { key: 'files', label: '文件概况', description: '磁盘和存储概况，不读取文件内容', icon: FileText },
]
const FIELD_MAP = Object.fromEntries(FIELD_OPTIONS.map((field) => [field.key, field]))
const VALUE_LABELS = {
  employeeName: '员工姓名', employeeNo: '员工编号', username: '登录账号', departmentName: '所属部门', collectedAt: '采集时间', source: '数据来源',
  computerName: '电脑名称', manufacturer: '制造商', model: '电脑型号', operatingSystem: '操作系统', processor: '处理器', physicalCores: '物理核心', logicalProcessors: '逻辑处理器',
  memory: '内存', graphics: '显卡', storage: '存储', lastBootAt: '上次开机时间', agentVersion: 'Agent 版本', capabilities: 'Agent 能力', inventoryStatus: '软件采集状态', note: '说明',
  loginAccount: '员工账号', role: '角色', operatingSystemAccount: '电脑账号', localIp: '内网 IP', accessIp: '访问 IP', mac: 'MAC 地址', networkType: '网络类型', online: '在线状态', lastSeenAt: '最后在线时间',
  diskSummary: '磁盘概况', opticalDrives: '光驱设备', auxiliaryDevices: '辅助设备',
}
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const isOverdue = (value, status) => Boolean(value && status === 'active' && new Date(value).getTime() < Date.now())
const displayValue = (value) => {
  if (value === true) return '是'
  if (value === false) return '否'
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join('、') : '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function InformationCollectionComposer({ tree, onClose, onCreated }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [fields, setFields] = useState(['basic', 'hardware', 'account', 'network'])
  const [dueAt, setDueAt] = useState('')
  const [selectedDepartments, setSelectedDepartments] = useState([])
  const [selectedEmployees, setSelectedEmployees] = useState([])
  const [expanded, setExpanded] = useState({})
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const selectedCount = selectedDepartments.length + selectedEmployees.length

  const toggleField = (key) => setFields((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])

  const submit = async () => {
    if (!title.trim() || !fields.length || !selectedCount) {
      setError('请填写任务名称，选择至少一个收集字段和接收范围')
      return
    }
    setStatus('loading')
    setError('')
    try {
      const created = await createInformationCollection({
        title: title.trim(),
        description: description.trim(),
        fields,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        departmentIds: selectedDepartments,
        employeeIds: selectedEmployees,
      })
      onCreated(created)
    } catch (submitError) {
      setError(submitError.message || '创建信息收集任务失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="新建信息收集" description="选择员工和需要收集的信息字段，任务会直接进入员工端" onClose={onClose} className="information-collection-composer-modal">
      <div className="information-collection-composer">
        <section className="information-collection-form">
          <label><span>任务名称</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：12 月办公电脑资产信息核对" maxLength={100} autoFocus /></label>
          <label><span>任务说明</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明本次信息收集的用途和注意事项（选填）" maxLength={2000} /></label>
          <label><span>截止时间</span><input type="datetime-local" min={localDateTimeMin()} value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
          <section className="information-collection-field-picker">
            <header><Database size={15} /><div><strong>收集字段</strong><span>员工提交后，管理端可按字段查看结果</span></div><em>{fields.length} 项</em></header>
            <div>{FIELD_OPTIONS.map((field) => {
              const Icon = field.icon
              const selected = fields.includes(field.key)
              return <button type="button" className={selected ? 'is-selected' : ''} key={field.key} onClick={() => toggleField(field.key)}><span><Icon size={16} /></span><div><b>{field.label}</b><small>{field.description}</small></div><i>{selected ? '已选择' : '选择'}</i></button>
            })}</div>
          </section>
        </section>
        <section className="information-collection-recipient-card">
          <header><Users size={17} /><div><strong>选择接收范围</strong><span>可多选部门和员工，重复员工会自动去重</span></div><em>{selectedCount} 项</em></header>
          <div className="file-recipient-tree information-collection-recipient-tree">
            <RecipientTree nodes={tree} selectedDepartments={selectedDepartments} selectedEmployees={selectedEmployees} toggleDepartment={(id) => setSelectedDepartments((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} toggleEmployee={(id) => setSelectedEmployees((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} expanded={expanded} setExpanded={setExpanded} />
          </div>
          <div className="information-collection-recipient-summary"><Building2 size={13} /><span>{selectedDepartments.length} 个部门 · {selectedEmployees.length} 名员工</span></div>
        </section>
        {error && <div className="information-collection-error"><TriangleAlert size={14} />{error}</div>}
      </div>
      <div className="management-form-actions information-collection-compose-actions">
        <button type="button" className="secondary" onClick={onClose}>取消</button>
        <button type="button" className="primary" disabled={status === 'loading'} onClick={submit}>{status === 'loading' ? <LoaderCircle size={14} className="login-spinner" /> : <Send size={14} />}{status === 'loading' ? '正在创建' : '创建并发送'}</button>
      </div>
    </DialogShell>
  )
}

function CollectionResultDialog({ recipient, collection, onClose }) {
  const data = recipient.submittedData || {}
  return (
    <DialogShell title="信息收集结果" description={`${recipient.employeeName} · ${recipient.departmentName} · ${formatTime(recipient.submittedAt)}`} onClose={onClose} className="information-collection-result-modal">
      <div className="information-collection-result">
        <div className="information-collection-result-meta"><span><CheckCircle2 size={15} />已提交</span><span>{collection.fields.map((field) => FIELD_MAP[field]?.label || field).join(' · ')}</span></div>
        {collection.fields.map((fieldKey) => {
          const field = FIELD_MAP[fieldKey]
          const values = data[fieldKey]
          if (!values) return null
          return <section key={fieldKey}><header><strong>{field?.label || fieldKey}</strong><small>{field?.description}</small></header><div>{Object.entries(values).map(([key, value]) => <p key={key}><span>{VALUE_LABELS[key] || key}</span><b>{displayValue(value)}</b></p>)}</div></section>
        })}
        {recipient.employeeNote && <section><header><strong>员工补充说明</strong></header><div><p><span>说明</span><b>{recipient.employeeNote}</b></p></div></section>}
      </div>
      <div className="management-form-actions"><button type="button" className="primary" onClick={onClose}>关闭</button></div>
    </DialogShell>
  )
}

export default function InformationCollectionPage() {
  const [tree, setTree] = useState([])
  const [collections, setCollections] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [expandedRecipients, setExpandedRecipients] = useState(null)
  const [resultTarget, setResultTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    Promise.all([fetchOrganizationTree(), fetchInformationCollections()])
      .then(([organization, items]) => {
        if (cancelled) return
        setTree(organization)
        setCollections(items)
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '信息收集任务加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [reloadKey])

  const totalRecipients = collections.reduce((total, item) => total + item.recipientCount, 0)
  const totalSubmitted = collections.reduce((total, item) => total + item.submittedCount, 0)
  const totalPending = totalRecipients - totalSubmitted
  const recentSubmissions = collections.flatMap((collection) => collection.recipients
    .filter((recipient) => recipient.status === 'submitted')
    .map((recipient) => ({ collection, recipient })))
    .sort((a, b) => String(b.recipient.submittedAt).localeCompare(String(a.recipient.submittedAt)))
    .slice(0, 6)

  const removeCollection = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteInformationCollection(deleteTarget.id)
      setDeleteTarget(null)
      setReloadKey((value) => value + 1)
    } catch (deleteError) {
      setError(deleteError.message || '删除任务失败')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="application-control-page information-collection-page">
      <header className="app-control-head">
        <div><span><ClipboardList size={19} /></span><div><h2>信息收集</h2><p>向员工下发信息收集任务，跟踪提交状态并查看收集结果</p></div></div>
        <div className="information-collection-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setComposerOpen(true)}><Plus size={14} />新建收集</button></div>
      </header>
      <div className="app-control-stats information-collection-stats">
        <article><span className="is-blue"><ClipboardList size={17} /></span><div><small>收集任务</small><b>{collections.length}</b></div></article>
        <article><span className="is-cyan"><Users size={17} /></span><div><small>接收员工</small><b>{totalRecipients}</b></div></article>
        <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已完成</small><b>{totalSubmitted}</b></div></article>
        <article><span className="is-orange"><Clock3 size={17} /></span><div><small>待提交</small><b>{totalPending}</b></div></article>
      </div>
      <div className="information-collection-layout">
        <div className="information-collection-history">
        {status === 'loading' ? <div className="information-collection-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载信息收集任务...</strong></div> : status === 'error' ? <div className="information-collection-state is-error"><TriangleAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : collections.length === 0 ? <div className="information-collection-state"><ClipboardList size={28} /><strong>还没有信息收集任务</strong><span>点击“新建收集”创建第一个任务</span></div> : collections.map((collection) => {
          const progress = collection.recipientCount ? Math.round(collection.submittedCount / collection.recipientCount * 100) : 0
          const overdue = isOverdue(collection.dueAt, collection.status)
          return (
            <article className={`information-collection-card${overdue ? ' is-overdue' : ''}`} key={collection.id}>
              <div className="information-collection-card-main">
                <span className="information-collection-card-icon"><ClipboardList size={19} /></span>
                <div className="information-collection-card-copy"><div><strong>{collection.title}</strong><em className={collection.pendingCount === 0 ? 'is-complete' : ''}>{collection.pendingCount === 0 ? '全部完成' : overdue ? '已逾期' : '进行中'}</em></div>{collection.description && <p>{collection.description}</p>}<small>由 {collection.senderName} 创建 · {formatTime(collection.createdAt)}{collection.dueAt ? ` · 截止 ${formatTime(collection.dueAt)}` : ''}</small></div>
                <div className="information-collection-card-stats"><span><b>{collection.recipientCount}</b> 接收人</span><span><b>{collection.submittedCount}</b> 已提交</span><span><b>{collection.pendingCount}</b> 待提交</span></div>
                <button type="button" className="information-collection-action" onClick={() => setExpandedRecipients(expandedRecipients === collection.id ? null : collection.id)}><Users size={13} />接收人与结果</button>
                <button type="button" className="information-collection-action is-danger" onClick={() => setDeleteTarget(collection)}><Trash2 size={13} />删除</button>
              </div>
              <div className="information-collection-progress"><div><span>提交进度</span><b>{collection.submittedCount} / {collection.recipientCount}</b></div><i><span style={{ width: `${progress}%` }} /></i><em>{progress}%</em></div>
              <div className="information-collection-fields">{collection.fields.map((fieldKey) => <span key={fieldKey}>{FIELD_MAP[fieldKey]?.label || fieldKey}</span>)}</div>
              {expandedRecipients === collection.id && <div className="information-collection-recipient-list">{collection.recipients.map((recipient) => (
                <div key={recipient.id}><span className="information-collection-avatar">{recipient.employeeName.slice(0, 1)}</span><span><b>{recipient.employeeName}</b><small>{recipient.departmentName} · {recipient.employeeNo || recipient.username}</small></span><em className={recipient.status === 'submitted' ? 'is-submitted' : ''}>{recipient.status === 'submitted' ? <><CheckCircle2 size={12} />已提交 {formatTime(recipient.submittedAt)}</> : <><Clock3 size={12} />待提交</>}</em>{recipient.status === 'submitted' && <button type="button" onClick={() => setResultTarget({ collection, recipient })}>查看结果</button>}</div>
              ))}</div>}
            </article>
          )
        })}
        </div>
        <aside className="information-collection-aside">
          <section className="information-collection-guide">
            <header><ShieldCheck size={16} /><div><strong>信息收集怎么用</strong><span>任务创建后员工登录即可收到</span></div></header>
            <div><span>1</span><p><b>选择员工</b><small>可按部门或具体员工下发</small></p></div>
            <div><span>2</span><p><b>选择字段</b><small>只收集本次任务需要的字段</small></p></div>
            <div><span>3</span><p><b>查看结果</b><small>员工提交后可查看状态和明细</small></p></div>
          </section>
          <section className="information-collection-recent">
            <header><CheckCircle2 size={15} /><div><strong>最近提交</strong><span>按提交时间从新到旧</span></div><em>{totalSubmitted}</em></header>
            <div>{recentSubmissions.length === 0 ? <p className="information-collection-recent-empty">暂无员工提交结果</p> : recentSubmissions.map(({ collection, recipient }) => <button type="button" key={`${collection.id}-${recipient.id}`} onClick={() => setResultTarget({ collection, recipient })}><span>{recipient.employeeName.slice(0, 1)}</span><div><b>{recipient.employeeName}</b><small>{collection.title} · {formatTime(recipient.submittedAt)}</small></div><em>查看</em></button>)}</div>
          </section>
          <section className="information-collection-privacy"><Database size={15} /><div><strong>采集边界</strong><span>只采集任务选择的字段，不读取员工个人文件内容。</span></div></section>
        </aside>
      </div>
      {composerOpen && <InformationCollectionComposer tree={tree} onClose={() => setComposerOpen(false)} onCreated={() => { setComposerOpen(false); setReloadKey((value) => value + 1) }} />}
      {resultTarget && <CollectionResultDialog collection={resultTarget.collection} recipient={resultTarget.recipient} onClose={() => setResultTarget(null)} />}
      {deleteTarget && <DialogShell title="删除信息收集任务" description="删除后管理端和员工端不再显示，历史收集结果会保留用于审计" onClose={() => setDeleteTarget(null)} className="information-collection-delete-modal"><div className="information-collection-delete-confirm"><TriangleAlert size={24} /><strong>确定删除「{deleteTarget.title}」吗？</strong><span>删除后员工端不再显示，已有收集结果会保留在数据库中。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={removeCollection}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}
