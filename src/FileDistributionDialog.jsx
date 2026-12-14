import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2, CheckCircle2, ChevronDown, ChevronRight, Clock3, Download, FileText,
  FolderUp, History, LoaderCircle, Monitor, Send, Trash2, Upload, UserRound, Users,
} from 'lucide-react'
import { createFileDistribution, deleteFileDistribution, fetchFileDistributions, fetchOrganizationTree } from './api'
import { DialogShell } from './ManagementDialogs'
import './file-distribution.css'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const formatSize = (bytes) => {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN') : '—'
const RECIPIENT_KINDS = new Set(['account', 'employee', 'device'])
const countRecipients = (node) => (node.children || []).reduce((total, child) => total + (RECIPIENT_KINDS.has(child.kind) ? 1 : 0) + (child.children ? countRecipients(child) : 0), 0)

export function RecipientTree({ nodes, depth = 0, selectedDepartments, selectedEmployees, toggleDepartment, toggleEmployee, expanded, setExpanded }) {
  const visibleNodes = nodes.flatMap((node) => node.kind === 'company' ? (node.children || []) : [node])
  return visibleNodes.map((node) => {
    if (RECIPIENT_KINDS.has(node.kind)) {
      const isComputer = node.kind === 'device'
      return (
        <label className={`file-recipient-row is-account is-${node.kind}`} key={node.id} style={{ '--recipient-depth': depth }}>
          <input type="checkbox" checked={selectedEmployees.includes(node.id)} onChange={() => toggleEmployee(node.id)} />
          {isComputer ? <Monitor size={14} /> : <UserRound size={14} />}
          <span><b>{node.name}</b><small>{node.kind === 'account' ? (node.employeeNo || node.account) : (node.computerName || (isComputer ? '员工电脑' : '员工'))}</small></span>
        </label>
      )
    }
    if (node.kind !== 'department') return null
    const open = expanded[node.id] !== false
    const accountCount = countRecipients(node)
    return (
      <div className="file-recipient-branch" key={node.id}>
        <div className="file-recipient-row is-department" style={{ '--recipient-depth': depth }}>
          <button type="button" className="file-recipient-caret" onClick={() => setExpanded((current) => ({ ...current, [node.id]: !open }))}>
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          <input type="checkbox" checked={selectedDepartments.includes(node.id)} onChange={() => toggleDepartment(node.id)} />
          <Building2 size={14} />
          <span><b>{node.name}</b><small>{accountCount} 名员工</small></span>
        </div>
        {open && <RecipientTree nodes={node.children || []} depth={depth + 1} selectedDepartments={selectedDepartments} selectedEmployees={selectedEmployees} toggleDepartment={toggleDepartment} toggleEmployee={toggleEmployee} expanded={expanded} setExpanded={setExpanded} />}
      </div>
    )
  })
}

export default function FileDistributionDialog({ initialDepartmentId = null, initialEmployeeId = null, onClose }) {
  const [tab, setTab] = useState('send')
  const [tree, setTree] = useState([])
  const [history, setHistory] = useState([])
  const [file, setFile] = useState(null)
  const [selectedDepartments, setSelectedDepartments] = useState([])
  const [selectedEmployees, setSelectedEmployees] = useState([])
  const [expanded, setExpanded] = useState({})
  const [status, setStatus] = useState('loading')
  const [actionStatus, setActionStatus] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [expandedRecipients, setExpandedRecipients] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const fileInputRef = useRef(null)
  const initializedRef = useRef(false)

  const loadData = async () => {
    setStatus('loading')
    setError('')
    try {
      const [organization, distributions] = await Promise.all([fetchOrganizationTree(), fetchFileDistributions()])
      setTree(organization)
      setHistory(distributions)
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '文件分发数据加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    if (initialDepartmentId) setSelectedDepartments([initialDepartmentId])
    if (initialEmployeeId) setSelectedEmployees([initialEmployeeId])
    loadData()
  }, [initialDepartmentId, initialEmployeeId])

  const toggleDepartment = (id) => setSelectedDepartments((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const toggleEmployee = (id) => setSelectedEmployees((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const selectedCount = useMemo(() => selectedDepartments.length + selectedEmployees.length, [selectedDepartments, selectedEmployees])

  const readFile = (event) => {
    const selected = event.target.files?.[0] || null
    if (selected && selected.size > MAX_FILE_SIZE) {
      setError('文件超过 5MB，暂时无法分发')
      setFile(null)
      event.target.value = ''
      return
    }
    setError('')
    setFile(selected)
  }

  const submit = async () => {
    if (!file) return setError('请先选择要分发的文件')
    if (!selectedCount) return setError('请至少选择一个部门或员工')
    setActionStatus('正在发送文件...')
    setError('')
    try {
      const contentBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '')
        reader.onerror = () => reject(reader.error || new Error('读取本地文件失败'))
        reader.readAsDataURL(file)
      })
      const distribution = await createFileDistribution({ fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64, departmentIds: selectedDepartments, employeeIds: selectedEmployees })
      setNotice(`文件已发送给 ${distribution.recipientCount} 名员工`)
      setFile(null)
      setSelectedDepartments([])
      setSelectedEmployees([])
      if (fileInputRef.current) fileInputRef.current.value = ''
      setHistory(await fetchFileDistributions())
      setTab('history')
    } catch (submitError) {
      setError(submitError.message || '文件发送失败')
    } finally {
      setActionStatus('')
    }
  }

  const removeDistribution = async () => {
    if (!deleteTarget) return
    setActionStatus('正在删除分发记录...')
    try {
      await deleteFileDistribution(deleteTarget.id)
      setHistory((current) => current.filter((item) => item.id !== deleteTarget.id))
      setDeleteTarget(null)
      setNotice(`已删除分发文件「${deleteTarget.fileName}」`)
    } catch (deleteError) {
      setError(deleteError.message || '删除失败')
    } finally {
      setActionStatus('')
    }
  }

  return (
    <DialogShell className="file-distribution-dialog" title="文件分发中心" description="选择文件并发送给多个部门或员工" onClose={onClose}>
      <div className="file-distribution-page">
        <div className="file-distribution-tabs">
          <button type="button" className={tab === 'send' ? 'is-active' : ''} onClick={() => setTab('send')}><Send size={14} />发送文件</button>
          <button type="button" className={tab === 'history' ? 'is-active' : ''} onClick={() => setTab('history')}><History size={14} />发送历史 <b>{history.length}</b></button>
        </div>

        {notice && <div className="file-distribution-notice"><CheckCircle2 size={15} />{notice}</div>}
        {error && <div className="file-distribution-error">{error}</div>}
        {actionStatus && <div className="file-distribution-busy"><LoaderCircle size={15} className="login-spinner" />{actionStatus}</div>}

        {status === 'loading' ? <div className="file-distribution-loading"><LoaderCircle size={22} className="login-spinner" />正在加载文件分发数据...</div> : tab === 'send' ? (
          <div className="file-distribution-send">
            <section className="file-distribution-upload-card">
              <header><FolderUp size={18} /><div><strong>选择文件</strong><span>门户接收最大 5MB，直接投递员工电脑最大 1MB</span></div></header>
              <button type="button" className="file-picker" onClick={() => fileInputRef.current?.click()}>
                {file ? <><FileText size={26} /><b>{file.name}</b><small>{formatSize(file.size)}</small></> : <><Upload size={26} /><b>点击选择本地文件</b><small>文件会保存到管理端文件库并分发给选定员工</small></>}
              </button>
              <input ref={fileInputRef} type="file" hidden onChange={readFile} />
            </section>

            <section className="file-distribution-recipient-card">
              <header><Users size={18} /><div><strong>选择接收范围</strong><span>可多选部门和员工，重复接收人会自动去重</span></div><em>{selectedCount} 项</em></header>
              <div className="file-recipient-tree">
                <RecipientTree nodes={tree} selectedDepartments={selectedDepartments} selectedEmployees={selectedEmployees} toggleDepartment={toggleDepartment} toggleEmployee={toggleEmployee} expanded={expanded} setExpanded={setExpanded} />
              </div>
            </section>

            <div className="file-distribution-submit">
              <div><strong>接收人选择：</strong><span>{selectedDepartments.length} 个部门，{selectedEmployees.length} 名员工</span></div>
              <button type="button" className="primary" disabled={Boolean(actionStatus) || !file || !selectedCount} onClick={submit}><Send size={15} />确认分发</button>
            </div>
          </div>
        ) : (
          <div className="file-distribution-history">
            {history.length === 0 ? <div className="file-distribution-empty"><History size={28} /><strong>暂无发送历史</strong><span>发送文件后会在这里显示收件人和下载状态</span></div> : history.map((item) => (
              <article className="file-distribution-history-card" key={item.id}>
                <div className="file-history-main">
                  <span className="file-history-icon"><FileText size={19} /></span>
                  <div className="file-history-copy"><strong>{item.fileName}</strong><span>{formatSize(item.size)} · {formatDate(item.createdAt)} · 发送人 {item.uploadedByName}</span></div>
                  <div className="file-history-stats"><span><b>{item.recipientCount}</b> 收件人</span><span><b>{item.downloadedCount}</b> 已下载</span>{item.deviceRecipients?.length > 0 && <span><b>{item.deliveredCount}</b> 已送达电脑</span>}<span><b>{item.deletedCount}</b> 已删除</span></div>
                  <a className="file-history-action" href={`/api/file-distributions/${encodeURIComponent(item.id)}/download`}><Download size={13} />下载</a>
                  <button type="button" className="file-history-action" onClick={() => setExpandedRecipients(expandedRecipients === item.id ? null : item.id)}><Users size={13} />收件人</button>
                  <button type="button" className="file-history-action is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={13} />删除</button>
                </div>
                {expandedRecipients === item.id && <div className="file-history-recipients">
                  {item.recipients.map((recipient) => (
                    <div key={recipient.userId}><span><b>{recipient.displayName}</b><small>{recipient.departmentName} · {recipient.employeeNo || '无编号'}</small></span><em className={recipient.downloadedAt ? 'is-downloaded' : ''}>{recipient.deletedAt ? '已删除接收记录' : recipient.downloadedAt ? <><CheckCircle2 size={12} />已下载</> : <><Clock3 size={12} />未下载</>}</em></div>
                  ))}
                  {(item.deviceRecipients || []).map((recipient) => (
                    <div key={recipient.deviceId} title={recipient.errorMessage || ''}><span><b>{recipient.displayName}</b><small>{recipient.departmentName} · 员工电脑</small></span><em className={recipient.status === 'delivered' ? 'is-downloaded' : recipient.status === 'failed' ? 'is-failed' : ''}>{recipient.status === 'delivered' ? <><CheckCircle2 size={12} />已送达电脑</> : recipient.status === 'failed' ? <><Clock3 size={12} />投递失败</> : <><Clock3 size={12} />等待接收</>}</em></div>
                  ))}
                </div>}
              </article>
            ))}
          </div>
        )}

        {deleteTarget && <div className="file-distribution-confirm"><div><strong>确定删除「{deleteTarget.fileName}」吗？</strong><span>所有员工将无法再下载该文件，发送记录也会被删除。</span></div><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" onClick={removeDistribution}>确认删除</button></div>}
        <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>关闭</button></div>
      </div>
    </DialogShell>
  )
}
