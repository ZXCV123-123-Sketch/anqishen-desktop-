import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CheckSquare, ChevronDown, ChevronUp, ClipboardCheck, Clock3, FileCheck2, ListChecks, LoaderCircle, Send, ShieldAlert, ShieldCheck, TriangleAlert, X, XCircle } from 'lucide-react'
import { cancelPortalApprovalRequest, createPortalApprovalRequest, fetchPortalApprovalRequests, fetchPortalApprovalWorkflows } from './api'
import './employee-approval.css'

const CATEGORIES = { remote: '远程协助', device: '设备外设', software: '软件安装', network: '网络访问', data: '数据外发', other: '其他审批' }
const STATUS = { pending: '审批中', approved: '已通过', rejected: '已驳回', cancelled: '已取消' }
const STEP_STATUS = { pending: '待处理', approved: '已通过', rejected: '已驳回', cancelled: '已取消' }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function EmployeeApprovalModal({ open, onClose, onChanged }) {
  const [workflows, setWorkflows] = useState([])
  const [requests, setRequests] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [workflowTemplateId, setWorkflowTemplateId] = useState('')
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [cancelTarget, setCancelTarget] = useState('')
  const [expanded, setExpanded] = useState({})
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkCancelConfirm, setBulkCancelConfirm] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const pendingRequests = useMemo(() => requests.filter((request) => request.status === 'pending'), [requests])
  const selectedRequests = useMemo(() => pendingRequests.filter((request) => selectedIds.includes(request.id)), [pendingRequests, selectedIds])
  const allPendingSelected = pendingRequests.length > 0 && pendingRequests.every((request) => selectedIds.includes(request.id))

  const load = async () => {
    setStatus('loading')
    setError('')
    try {
      const [workflowData, requestData] = await Promise.all([fetchPortalApprovalWorkflows(), fetchPortalApprovalRequests()])
      setWorkflows(workflowData.items || [])
      setRequests(requestData.items || [])
      setWorkflowTemplateId((current) => current || workflowData.items?.[0]?.id || '')
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '审批信息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    if (!open) return
    setExpanded({})
    setSelectionMode(false)
    setSelectedIds([])
    setBulkCancelConfirm(false)
    setCancelTarget('')
    load()
  }, [open])

  const submit = async () => {
    if (!workflowTemplateId || !title.trim() || !reason.trim()) return setError('请选择审批流程并填写标题和申请事由')
    setSubmitting(true)
    setError('')
    try {
      await createPortalApprovalRequest({ workflowTemplateId, title, reason })
      setTitle('')
      setReason('')
      setNotice('审批申请已提交')
      setCancelTarget('')
      await load()
      onChanged?.()
      window.setTimeout(() => setNotice(''), 2400)
    } catch (submitError) {
      setError(submitError.message || '提交审批失败')
    } finally {
      setSubmitting(false)
    }
  }

  const cancelRequests = async (items) => {
    const cancellable = items.filter((item) => item.status === 'pending')
    if (!cancellable.length) return
    setCancelling(true)
    setError('')
    const results = await Promise.allSettled(cancellable.map((item) => cancelPortalApprovalRequest(item.id)))
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    setCancelTarget('')
    setBulkCancelConfirm(false)
    setSelectedIds([])
    setSelectionMode(false)
    setNotice(`已取消 ${succeeded} 条审批申请${failed ? `，${failed} 条处理失败` : ''}`)
    if (failed) setError(`${failed} 条审批申请取消失败，请刷新后重试`)
    await load()
    onChanged?.()
    window.setTimeout(() => setNotice(''), 2400)
    setCancelling(false)
  }

  const toggleExpanded = (requestId) => setExpanded((current) => ({ ...current, [requestId]: !current[requestId] }))
  const toggleSelection = (requestId) => setSelectedIds((current) => current.includes(requestId) ? current.filter((id) => id !== requestId) : [...current, requestId])
  const toggleSelectAll = () => setSelectedIds(allPendingSelected ? [] : pendingRequests.map((request) => request.id))
  const leaveSelectionMode = () => { setSelectionMode(false); setSelectedIds([]); setBulkCancelConfirm(false) }

  if (!open) return null
  return (
    <div className="employee-approval-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-approval-modal" role="dialog" aria-modal="true" aria-labelledby="employee-approval-title">
        <header>
          <div><span><FileCheck2 size={19} /></span><div><strong id="employee-approval-title">审批申请</strong><small>提交申请并查看审批进度</small></div></div>
          <button type="button" onClick={onClose} aria-label="关闭审批申请"><X size={17} /></button>
        </header>
        <div className="employee-approval-layout">
          <aside className="employee-approval-compose">
            <div className="employee-approval-compose-head"><Send size={15} /><strong>发起申请</strong></div>
            <label><span>审批流程</span><select value={workflowTemplateId} onChange={(event) => setWorkflowTemplateId(event.target.value)}><option value="">请选择审批流程</option>{workflows.map((workflow) => <option value={workflow.id} key={workflow.id}>{workflow.name} · {CATEGORIES[workflow.category] || '其他审批'}</option>)}</select></label>
            <label><span>申请标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：申请安装设计软件" maxLength={200} /></label>
            <label><span>申请事由</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="说明申请原因、使用范围和期望时间" maxLength={2000} /></label>
            {workflows.length === 0 && <div className="employee-approval-empty-tip"><TriangleAlert size={13} />暂无可用的审批流程，请联系管理员在审批流程库中启用流程。</div>}
            <button type="button" className="employee-approval-submit" disabled={submitting || !workflows.length} onClick={submit}>{submitting ? <LoaderCircle size={13} className="login-spinner" /> : <Send size={13} />}{submitting ? '正在提交' : '提交审批'}</button>
          </aside>
          <section className="employee-approval-history">
            <div className="employee-approval-history-head">
              <div className="employee-approval-history-title"><ClipboardCheck size={15} /><div><strong>我的申请</strong><small>共 {requests.length} 条审批记录，点击标题展开详情</small></div></div>
              <div className="employee-approval-history-actions">
                {selectionMode && <button type="button" onClick={toggleSelectAll} disabled={!pendingRequests.length}><CheckSquare size={12} />{allPendingSelected ? '取消全选' : '全选可取消'}</button>}
                <button type="button" className={selectionMode ? 'is-active' : ''} onClick={() => selectionMode ? leaveSelectionMode() : setSelectionMode(true)} disabled={!pendingRequests.length}><ListChecks size={12} />{selectionMode ? '退出多选' : '多选'}</button>
              </div>
            </div>
            {notice && <div className="employee-approval-notice"><CheckCircle2 size={13} />{notice}</div>}
            {selectionMode && <div className="employee-approval-bulk">
              <span>已选择 <b>{selectedRequests.length}</b> 条审批中申请</span>
              {bulkCancelConfirm ? <div><em>确定批量取消选中的申请吗？</em><button type="button" onClick={() => setBulkCancelConfirm(false)} disabled={cancelling}>返回</button><button type="button" className="danger" onClick={() => cancelRequests(selectedRequests)} disabled={cancelling || !selectedRequests.length}>{cancelling ? <LoaderCircle size={12} className="login-spinner" /> : <XCircle size={12} />}{cancelling ? '正在取消' : '确认取消'}</button></div> : <button type="button" className="danger" onClick={() => setBulkCancelConfirm(true)} disabled={!selectedRequests.length}><XCircle size={12} />批量取消</button>}
            </div>}
            {status === 'loading' ? <div className="employee-approval-state"><LoaderCircle size={23} className="login-spinner" /><strong>正在加载审批记录...</strong></div> : status === 'error' ? <div className="employee-approval-state is-error"><ShieldAlert size={23} /><strong>{error}</strong><button type="button" onClick={load}>重新加载</button></div> : requests.length === 0 ? <div className="employee-approval-state"><FileCheck2 size={26} /><strong>还没有审批申请</strong><span>提交后会在这里显示审批进度</span></div> : requests.map((item) => {
              const isExpanded = Boolean(expanded[item.id])
              const selected = selectedIds.includes(item.id)
              return <article className={`employee-approval-card is-${item.status}${selected ? ' is-selected' : ''}`} key={item.id}>
                <header className="employee-approval-card-head">
                  {selectionMode && item.status === 'pending' && <label className="employee-approval-select" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selected} onChange={() => toggleSelection(item.id)} /><span>{selected && <CheckSquare size={11} />}</span></label>}
                  <button type="button" className="employee-approval-card-toggle" onClick={() => toggleExpanded(item.id)} aria-expanded={isExpanded}>
                    <span className="employee-approval-card-badges"><span className={`employee-approval-status is-${item.status}`}>{STATUS[item.status] || item.status}</span><small>{CATEGORIES[item.category] || '其他审批'}</small></span>
                    <span className="employee-approval-card-title">{item.title}</span>
                    <span className="employee-approval-card-toggle-icon">{isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{isExpanded ? '收起' : '展开'}</span>
                  </button>
                  <time>{formatTime(item.createdAt)}</time>
                </header>
                {isExpanded && <div className="employee-approval-card-detail">
                  <p>{item.reason}</p>
                  <div className="employee-approval-meta"><span><ShieldCheck size={12} />{item.workflowName}</span><span><Clock3 size={12} />{item.currentStep ? `当前：${item.currentStep.name}` : STATUS[item.status]}</span></div>
                  <div className="employee-approval-steps">{item.steps.map((step, index) => <div className={`is-${step.status}`} key={step.id}><span>{step.status === 'approved' ? <CheckCircle2 size={12} /> : step.status === 'rejected' ? <XCircle size={12} /> : index + 1}</span><div><b>{step.name}</b><small>{step.approverName}{step.decidedByName ? ` · ${step.decidedByName}` : ''}{step.decisionNote ? ` · ${step.decisionNote}` : ''}</small></div><em>{STEP_STATUS[step.status] || step.status}</em></div>)}</div>
                  {item.status === 'pending' && (cancelTarget === item.id ? <div className="employee-approval-cancel-confirm"><span>确定取消这条审批申请吗？</span><button type="button" onClick={() => setCancelTarget('')} disabled={cancelling}>返回</button><button type="button" className="danger" onClick={() => cancelRequests([item])} disabled={cancelling}>{cancelling ? <LoaderCircle size={12} className="login-spinner" /> : null}{cancelling ? '正在取消' : '确认取消'}</button></div> : <button type="button" className="employee-approval-cancel" onClick={() => setCancelTarget(item.id)}>取消申请</button>)}
                </div>}
              </article>
            })}
          </section>
        </div>
      </section>
    </div>
  )
}