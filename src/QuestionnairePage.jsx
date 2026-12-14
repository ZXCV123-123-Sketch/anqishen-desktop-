import { useEffect, useState } from 'react'
import { BarChart3, CheckCircle2, ClipboardList, Clock3, Database, LoaderCircle, Plus, RefreshCw, Send, ShieldCheck, Star, Trash2, TriangleAlert, Users } from 'lucide-react'
import { createQuestionnaire, deleteQuestionnaire, fetchOrganizationTree, fetchQuestionnaires } from './api'
import { RecipientTree } from './FileDistributionDialog'
import { DialogShell } from './ManagementDialogs'
import { localDateTimeMin } from './dateTimeInput'
import './application-control.css'
import './file-distribution.css'
import './questionnaire.css'

const QUESTION_TYPES = [
  { key: 'single', label: '单选题', hint: '员工只能选择一个选项' },
  { key: 'multiple', label: '多选题', hint: '员工可以选择多个选项' },
  { key: 'text', label: '文本题', hint: '员工填写文字回答' },
  { key: 'rating', label: '评分题', hint: '员工按 1 到 5 分评分' },
]
const TYPE_MAP = Object.fromEntries(QUESTION_TYPES.map((item) => [item.key, item]))
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const makeQuestion = (index = 0) => ({ key: `${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`, title: '', type: 'single', required: true, options: '非常满意,满意,一般,不满意' })
const isOverdue = (value) => Boolean(value && new Date(value).getTime() < Date.now())
const displayAnswer = (value) => Array.isArray(value) ? value.join('、') : value === null || value === undefined || value === '' ? '—' : String(value)

function QuestionnaireComposer({ tree, onClose, onCreated }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [questions, setQuestions] = useState([makeQuestion()])
  const [selectedDepartments, setSelectedDepartments] = useState([])
  const [selectedEmployees, setSelectedEmployees] = useState([])
  const [expanded, setExpanded] = useState({})
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const selectedCount = selectedDepartments.length + selectedEmployees.length
  const updateQuestion = (key, patch) => setQuestions((current) => current.map((question) => question.key === key ? { ...question, ...patch } : question))
  const addQuestion = () => setQuestions((current) => [...current, makeQuestion(current.length)])
  const removeQuestion = (key) => setQuestions((current) => current.length === 1 ? current : current.filter((question) => question.key !== key))
  const submit = async () => {
    if (!title.trim() || !selectedCount) return setError('请填写问卷名称并选择至少一个接收范围')
    if (questions.some((question) => !question.title.trim())) return setError('请填写每一道题的题目名称')
    if (questions.some((question) => (question.type === 'single' || question.type === 'multiple') && question.options.split(/[,，]/).map((option) => option.trim()).filter(Boolean).length < 2)) return setError('单选和多选题至少需要两个选项')
    setStatus('loading'); setError('')
    try {
      const created = await createQuestionnaire({ title: title.trim(), description: description.trim(), dueAt: dueAt ? new Date(dueAt).toISOString() : null, departmentIds: selectedDepartments, employeeIds: selectedEmployees, questions: questions.map((question) => ({ title: question.title.trim(), type: question.type, required: question.required, options: question.type === 'single' || question.type === 'multiple' ? question.options.split(/[,，]/).map((option) => option.trim()).filter(Boolean) : [] })) })
      onCreated(created)
    } catch (submitError) { setError(submitError.message || '创建问卷失败'); setStatus('idle') }
  }
  return (
    <DialogShell title="新建问卷调查" description="配置题目并选择员工，发布后员工登录即可填写" onClose={onClose} className="questionnaire-composer-modal">
      <div className="questionnaire-composer">
        <section className="questionnaire-form">
          <label><span>问卷名称</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：12 月员工满意度调查" maxLength={100} autoFocus /></label>
          <label><span>问卷说明</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明本次调查目的和填写要求（选填）" maxLength={2000} /></label>
          <label><span>截止时间</span><input type="datetime-local" min={localDateTimeMin()} value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
          <section className="questionnaire-editor">
            <header><ClipboardList size={15} /><div><strong>问卷题目</strong><span>支持单选、多选、文本和评分</span></div><em>{questions.length} 题</em></header>
            {questions.map((question, index) => <article className="questionnaire-question-editor" key={question.key}><header><span>{index + 1}</span><input value={question.title} onChange={(event) => updateQuestion(question.key, { title: event.target.value })} placeholder="请输入题目名称" maxLength={200} /><button type="button" onClick={() => removeQuestion(question.key)} disabled={questions.length === 1} aria-label={`删除第${index + 1}题`}><Trash2 size={13} /></button></header><div className="questionnaire-question-controls"><select value={question.type} onChange={(event) => updateQuestion(question.key, { type: event.target.value })}>{QUESTION_TYPES.map((type) => <option value={type.key} key={type.key}>{type.label}</option>)}</select><label><input type="checkbox" checked={question.required} onChange={(event) => updateQuestion(question.key, { required: event.target.checked })} />必答</label><small>{TYPE_MAP[question.type]?.hint}</small></div>{(question.type === 'single' || question.type === 'multiple') && <label className="questionnaire-options-input"><span>选项（用逗号分隔）</span><input value={question.options} onChange={(event) => updateQuestion(question.key, { options: event.target.value })} placeholder="选项一,选项二,选项三" /></label>}</article>)}
            <button type="button" className="questionnaire-add-question" onClick={addQuestion}><Plus size={14} />添加题目</button>
          </section>
        </section>
        <section className="questionnaire-recipient-card"><header><Users size={17} /><div><strong>选择接收范围</strong><span>可多选部门和员工，重复员工会自动去重</span></div><em>{selectedCount} 项</em></header><div className="file-recipient-tree questionnaire-recipient-tree"><RecipientTree nodes={tree} selectedDepartments={selectedDepartments} selectedEmployees={selectedEmployees} toggleDepartment={(id) => setSelectedDepartments((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} toggleEmployee={(id) => setSelectedEmployees((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} expanded={expanded} setExpanded={setExpanded} /></div><div className="questionnaire-recipient-summary"><Users size={13} /><span>{selectedDepartments.length} 个部门 · {selectedEmployees.length} 名员工</span></div></section>
        {error && <div className="questionnaire-error"><TriangleAlert size={14} />{error}</div>}
      </div>
      <div className="management-form-actions questionnaire-compose-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={status === 'loading'} onClick={submit}>{status === 'loading' ? <LoaderCircle size={14} className="login-spinner" /> : <Send size={14} />}{status === 'loading' ? '正在发布' : '发布问卷'}</button></div>
    </DialogShell>
  )
}

function QuestionnaireResultDialog({ questionnaire, recipient, onClose }) {
  return (
    <DialogShell title="问卷答卷" description={`${recipient.employeeName} · ${recipient.departmentName} · ${formatTime(recipient.submittedAt)}`} onClose={onClose} className="questionnaire-result-modal"><div className="questionnaire-result-body"><div className="questionnaire-result-meta"><span><CheckCircle2 size={14} />已提交</span><span>{questionnaire.questionCount} 道题</span></div>{questionnaire.questions.map((question, index) => { const value = recipient.answers?.[question.id]; const stat = questionnaire.questionStats?.find((item) => item.questionId === question.id); return <section className="questionnaire-result-question" key={question.id}><header><span>{index + 1}</span><div><strong>{question.title}</strong><small>{TYPE_MAP[question.type]?.label} · {question.required ? '必答' : '选答'}</small></div></header>{question.type === 'text' ? <p>{displayAnswer(value)}</p> : question.type === 'rating' ? <div className="questionnaire-rating-result">{Array.from({ length: 5 }).map((_, ratingIndex) => <Star key={ratingIndex} size={17} fill={ratingIndex < Number(value || 0) ? '#e9a735' : 'none'} color={ratingIndex < Number(value || 0) ? '#e9a735' : '#c7d0da'} />)}<b>{value ? `${value} 分` : '—'}</b></div> : <div className="questionnaire-choice-result">{(question.options || []).map((option) => { const count = stat?.options?.find((item) => item.label === option)?.count || 0; return <span className={Array.isArray(value) ? value.includes(option) ? 'is-selected' : '' : value === option ? 'is-selected' : ''} key={option}><b>{option}</b><em>{count} 人</em></span> })}</div>}</section> })}</div><div className="management-form-actions"><button type="button" className="primary" onClick={onClose}>关闭</button></div></DialogShell>
  )
}

export default function QuestionnairePage() {
  const [tree, setTree] = useState([])
  const [questionnaires, setQuestionnaires] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [expandedRecipients, setExpandedRecipients] = useState(null)
  const [resultTarget, setResultTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => { let cancelled = false; setStatus('loading'); Promise.all([fetchOrganizationTree(), fetchQuestionnaires()]).then(([organization, items]) => { if (cancelled) return; setTree(organization); setQuestionnaires(items); setStatus('success') }).catch((loadError) => { if (cancelled) return; setError(loadError.message || '问卷加载失败'); setStatus('error') }); return () => { cancelled = true } }, [reloadKey])
  const totalRecipients = questionnaires.reduce((total, item) => total + item.recipientCount, 0)
  const totalSubmitted = questionnaires.reduce((total, item) => total + item.submittedCount, 0)
  const totalPending = totalRecipients - totalSubmitted
  const recentSubmissions = questionnaires.flatMap((questionnaire) => questionnaire.recipients.filter((recipient) => recipient.status === 'submitted').map((recipient) => ({ questionnaire, recipient }))).sort((a, b) => String(b.recipient.submittedAt).localeCompare(String(a.recipient.submittedAt))).slice(0, 6)
  const removeQuestionnaire = async () => { if (!deleteTarget) return; setDeleting(true); try { await deleteQuestionnaire(deleteTarget.id); setDeleteTarget(null); setReloadKey((value) => value + 1) } catch (deleteError) { setError(deleteError.message || '删除问卷失败') } finally { setDeleting(false) } }
  return (
    <section className="application-control-page questionnaire-page"><header className="app-control-head"><div><span><ClipboardList size={19} /></span><div><h2>问卷调查</h2><p>创建问卷、下发员工填写并统计答卷结果</p></div></div><div className="questionnaire-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setComposerOpen(true)}><Plus size={14} />新建问卷</button></div></header><div className="app-control-stats questionnaire-stats"><article><span className="is-blue"><ClipboardList size={17} /></span><div><small>问卷总数</small><b>{questionnaires.length}</b></div></article><article><span className="is-cyan"><Users size={17} /></span><div><small>接收员工</small><b>{totalRecipients}</b></div></article><article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>已提交</small><b>{totalSubmitted}</b></div></article><article><span className="is-orange"><Clock3 size={17} /></span><div><small>待填写</small><b>{totalPending}</b></div></article></div><div className="questionnaire-layout"><div className="questionnaire-history">{status === 'loading' ? <div className="questionnaire-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载问卷...</strong></div> : status === 'error' ? <div className="questionnaire-state is-error"><TriangleAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : questionnaires.length === 0 ? <div className="questionnaire-state"><ClipboardList size={28} /><strong>还没有问卷</strong><span>点击“新建问卷”创建第一份调查</span></div> : questionnaires.map((questionnaire) => { const progress = questionnaire.recipientCount ? Math.round(questionnaire.submittedCount / questionnaire.recipientCount * 100) : 0; const overdue = isOverdue(questionnaire.dueAt); return <article className={`questionnaire-card${overdue ? ' is-overdue' : ''}`} key={questionnaire.id}><div className="questionnaire-card-main"><span className="questionnaire-card-icon"><ClipboardList size={19} /></span><div className="questionnaire-card-copy"><div><strong>{questionnaire.title}</strong><em className={questionnaire.pendingCount === 0 ? 'is-complete' : ''}>{questionnaire.pendingCount === 0 ? '全部完成' : overdue ? '已逾期' : '进行中'}</em></div>{questionnaire.description && <p>{questionnaire.description}</p>}<small>由 {questionnaire.senderName} 创建 · {formatTime(questionnaire.createdAt)}{questionnaire.dueAt ? ` · 截止 ${formatTime(questionnaire.dueAt)}` : ''}</small></div><div className="questionnaire-card-stats"><span><b>{questionnaire.questionCount}</b> 道题</span><span><b>{questionnaire.recipientCount}</b> 接收人</span><span><b>{questionnaire.submittedCount}</b> 已提交</span></div><button type="button" className="questionnaire-action" onClick={() => setExpandedRecipients(expandedRecipients === questionnaire.id ? null : questionnaire.id)}><Users size={13} />接收人与答卷</button><button type="button" className="questionnaire-action is-danger" onClick={() => setDeleteTarget(questionnaire)}><Trash2 size={13} />删除</button></div><div className="questionnaire-progress"><div><span>填写进度</span><b>{questionnaire.submittedCount} / {questionnaire.recipientCount}</b></div><i><span style={{ width: `${progress}%` }} /></i><em>{progress}%</em></div><div className="questionnaire-types">{questionnaire.questions.map((question) => <span key={question.id}>{TYPE_MAP[question.type]?.label} · {question.title}</span>)}</div>{expandedRecipients === questionnaire.id && <div className="questionnaire-recipient-list">{questionnaire.recipients.map((recipient) => <div key={recipient.id}><span className="questionnaire-avatar">{recipient.employeeName.slice(0, 1)}</span><span><b>{recipient.employeeName}</b><small>{recipient.departmentName} · {recipient.employeeNo || recipient.username}</small></span><em className={recipient.status === 'submitted' ? 'is-submitted' : ''}>{recipient.status === 'submitted' ? <><CheckCircle2 size={12} />已提交 {formatTime(recipient.submittedAt)}</> : <><Clock3 size={12} />待填写</>}</em>{recipient.status === 'submitted' && <button type="button" onClick={() => setResultTarget({ questionnaire, recipient })}>查看答卷</button>}</div>)}</div>}</article> })}</div><aside className="questionnaire-aside"><section className="questionnaire-guide"><header><ShieldCheck size={16} /><div><strong>问卷怎么用</strong><span>发布后员工登录即可填写</span></div></header><div><span>1</span><p><b>配置题目</b><small>支持单选、多选、文本和评分</small></p></div><div><span>2</span><p><b>选择员工</b><small>按部门或员工下发问卷</small></p></div><div><span>3</span><p><b>查看答卷</b><small>跟踪提交进度和选项统计</small></p></div></section><section className="questionnaire-recent"><header><BarChart3 size={15} /><div><strong>最近提交</strong><span>按提交时间从新到旧</span></div><em>{totalSubmitted}</em></header><div>{recentSubmissions.length === 0 ? <p className="questionnaire-recent-empty">暂无员工提交答卷</p> : recentSubmissions.map(({ questionnaire, recipient }) => <button type="button" key={`${questionnaire.id}-${recipient.id}`} onClick={() => setResultTarget({ questionnaire, recipient })}><span>{recipient.employeeName.slice(0, 1)}</span><div><b>{recipient.employeeName}</b><small>{questionnaire.title} · {formatTime(recipient.submittedAt)}</small></div><em>查看</em></button>)}</div></section><section className="questionnaire-note"><Database size={15} /><div><strong>数据说明</strong><span>答卷只对当前管理范围内的管理员可见，删除问卷会隐藏任务并保留历史答卷数据。</span></div></section></aside></div>{composerOpen && <QuestionnaireComposer tree={tree} onClose={() => setComposerOpen(false)} onCreated={() => { setComposerOpen(false); setReloadKey((value) => value + 1) }} />}{resultTarget && <QuestionnaireResultDialog questionnaire={resultTarget.questionnaire} recipient={resultTarget.recipient} onClose={() => setResultTarget(null)} />}{deleteTarget && <DialogShell title="删除问卷" description="删除后管理端和员工端不再显示，历史答卷数据会保留用于审计" onClose={() => setDeleteTarget(null)} className="questionnaire-delete-modal"><div className="questionnaire-delete-confirm"><TriangleAlert size={24} /><strong>确定删除「{deleteTarget.title}」吗？</strong><span>删除后员工端不再显示，已有答卷数据会保留在数据库中。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={removeQuestionnaire}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}</section>
  )
}