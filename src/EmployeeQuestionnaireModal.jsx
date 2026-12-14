import { useEffect, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, ClipboardList, Clock3, LoaderCircle, Send, Star, TriangleAlert, X } from 'lucide-react'
import { fetchPortalQuestionnaires, submitPortalQuestionnaire } from './api'
import './employee-questionnaire.css'

const TYPE_LABELS = { single: '单选题', multiple: '多选题', text: '文本题', rating: '评分题' }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

export default function EmployeeQuestionnaireModal({ open, onClose, refreshKey = 0, onSubmitted }) {
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState({})
  const [busyId, setBusyId] = useState('')
  const [expandedAnswers, setExpandedAnswers] = useState({})

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setStatus('loading')
    fetchPortalQuestionnaires().then((result) => { if (cancelled) return; setItems(result.items || []); setStatus('success') }).catch((loadError) => { if (cancelled) return; setError(loadError.message || '问卷加载失败'); setStatus('error') })
    return () => { cancelled = true }
  }, [open, refreshKey])

  const setAnswer = (questionnaireId, questionId, value) => setAnswers((current) => ({ ...current, [questionnaireId]: { ...(current[questionnaireId] || {}), [questionId]: value } }))
  const toggleMultiple = (questionnaireId, questionId, option) => setAnswers((current) => { const currentValue = current[questionnaireId]?.[questionId] || []; return { ...current, [questionnaireId]: { ...(current[questionnaireId] || {}), [questionId]: currentValue.includes(option) ? currentValue.filter((item) => item !== option) : [...currentValue, option] } } })
  const submit = async (questionnaire) => {
    const questionnaireAnswers = answers[questionnaire.id] || {}
    const missing = questionnaire.questions.find((question) => question.required && isEmpty(questionnaireAnswers[question.id]))
    if (missing) { setError(`请完成必答题「${missing.title}」`); return }
    setBusyId(questionnaire.id); setError('')
    try {
      const updated = await submitPortalQuestionnaire(questionnaire.id, { answers: questionnaireAnswers })
      setItems((current) => current.map((item) => item.id === questionnaire.id ? updated : item))
      onSubmitted?.(updated)
    } catch (submitError) { setError(submitError.message || '问卷提交失败') } finally { setBusyId('') }
  }
  const answerText = (question, value) => Array.isArray(value) ? value.join('、') : question.type === 'rating' ? `${value || '—'} 分` : (value || '—')
  if (!open) return null
  const pending = items.filter((item) => item.recipient?.status === 'pending' && item.status === 'active')
  return (
    <div className="employee-questionnaire-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="employee-questionnaire-modal" role="dialog" aria-modal="true" aria-labelledby="employee-questionnaire-title"><header><div><span><ClipboardList size={19} /></span><div><strong id="employee-questionnaire-title">问卷调查</strong><small>填写管理员发起的员工调查问卷</small></div></div><button type="button" onClick={onClose} aria-label="关闭问卷调查"><X size={17} /></button></header><div className="employee-questionnaire-summary"><div><span>待填写</span><b>{pending.length} 份</b></div><div><span>全部问卷</span><b>{items.length} 份</b></div><em>问卷提交后不能修改，请确认后提交</em></div><div className="employee-questionnaire-list">{status === 'loading' ? <div className="employee-questionnaire-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载问卷...</strong></div> : status === 'error' ? <div className="employee-questionnaire-state is-error"><TriangleAlert size={24} /><strong>{error}</strong><button type="button" onClick={() => setStatus('loading')}>重新加载</button></div> : items.length === 0 ? <div className="employee-questionnaire-state"><ClipboardList size={28} /><strong>暂无问卷调查</strong><span>管理员发布问卷后会显示在这里</span></div> : items.map((questionnaire) => { const submitted = questionnaire.recipient?.status === 'submitted'; const expired = !submitted && Boolean(questionnaire.dueAt && new Date(questionnaire.dueAt).getTime() <= Date.now()); const form = answers[questionnaire.id] || {}; return <article className={`employee-questionnaire-card${submitted ? ' is-submitted' : ''}`} key={questionnaire.id}><div className="employee-questionnaire-card-head"><span>{submitted ? <CheckCircle2 size={18} /> : <ClipboardList size={18} />}</span><div><strong>{questionnaire.title}</strong><small>由 {questionnaire.senderName} 发起 · {formatTime(questionnaire.createdAt)}</small></div><em>{submitted ? '已提交' : expired ? '已截止' : '待填写'}</em></div>{questionnaire.description && <p className="employee-questionnaire-description">{questionnaire.description}</p>}<div className="employee-questionnaire-meta"><span><Clock3 size={12} />{questionnaire.dueAt ? `截止 ${formatTime(questionnaire.dueAt)}` : '未设置截止时间'}</span><span>{questionnaire.questionCount} 道题</span></div>{submitted ? <><button type="button" className="employee-questionnaire-answer-toggle" onClick={() => setExpandedAnswers((current) => ({ ...current, [questionnaire.id]: !current[questionnaire.id] }))}>{expandedAnswers[questionnaire.id] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}{expandedAnswers[questionnaire.id] ? '收起我的答卷' : '查看我的答卷'}</button>{expandedAnswers[questionnaire.id] && <div className="employee-questionnaire-answers">{questionnaire.questions.map((question) => <div key={question.id}><span>{question.title}</span><b>{answerText(question, questionnaire.recipient.answers?.[question.id])}</b></div>)}</div>}</> : <div className="employee-questionnaire-form">{questionnaire.questions.map((question, index) => <section className="employee-questionnaire-question" key={question.id}><header><span>{index + 1}</span><strong>{question.title}{question.required && <i>*</i>}</strong><small>{TYPE_LABELS[question.type]}</small></header>{question.type === 'single' && <div className="employee-questionnaire-options">{question.options.map((option) => <label className={form[question.id] === option ? 'is-selected' : ''} key={option}><input type="radio" name={`${questionnaire.id}-${question.id}`} checked={form[question.id] === option} onChange={() => setAnswer(questionnaire.id, question.id, option)} />{option}</label>)}</div>}{question.type === 'multiple' && <div className="employee-questionnaire-options">{question.options.map((option) => <label className={(form[question.id] || []).includes(option) ? 'is-selected' : ''} key={option}><input type="checkbox" checked={(form[question.id] || []).includes(option)} onChange={() => toggleMultiple(questionnaire.id, question.id, option)} />{option}</label>)}</div>}{question.type === 'text' && <textarea value={form[question.id] || ''} onChange={(event) => setAnswer(questionnaire.id, question.id, event.target.value)} placeholder="请输入你的回答" maxLength={2000} />}{question.type === 'rating' && <div className="employee-questionnaire-rating">{[1, 2, 3, 4, 5].map((rating) => <button type="button" className={Number(form[question.id] || 0) >= rating ? 'is-active' : ''} onClick={() => setAnswer(questionnaire.id, question.id, rating)} key={rating} aria-label={`${rating}分`}><Star size={17} fill={Number(form[question.id] || 0) >= rating ? 'currentColor' : 'none'} /></button>)}<span>{form[question.id] ? `${form[question.id]} 分` : '请选择评分'}</span></div>}</section>)}<div className="employee-questionnaire-submit"><span>提交后不能再次修改</span><button type="button" disabled={busyId === questionnaire.id || expired} onClick={() => submit(questionnaire)}>{busyId === questionnaire.id ? <LoaderCircle size={13} className="login-spinner" /> : <Send size={13} />}{busyId === questionnaire.id ? '正在提交' : expired ? '已截止' : '提交问卷'}</button></div></div>}</article> })}</div>{error && status !== 'error' && <div className="employee-questionnaire-inline-error"><TriangleAlert size={13} />{error}</div>}<footer><span>问卷提交记录会保留在管理端</span><button type="button" onClick={onClose}>关闭</button></footer></section></div>
  )
}