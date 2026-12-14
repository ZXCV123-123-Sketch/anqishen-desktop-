import { useEffect, useMemo, useState } from 'react'
import { AppWindow, CheckCircle2, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, SlidersHorizontal, Sparkles, Trash2, X, XCircle } from 'lucide-react'
import { analyzeCustomApplication, createCustomApplicationRule, deleteCustomApplicationRule, fetchCustomApplicationRules, fetchKnownApplications, updateCustomApplicationRule } from './api'
import './application-control.css'
import './management-dialogs.css'
import './custom-application.css'

const CATEGORY_OPTIONS = [
  { key: 'office', label: '日常办公' },
  { key: 'development', label: '开发工具' },
  { key: 'design', label: '设计工具' },
  { key: 'ai', label: 'AI辅助' },
  { key: 'communication', label: '沟通协作' },
  { key: 'browser', label: '浏览器' },
  { key: 'media', label: '媒体娱乐' },
  { key: 'other', label: '其他应用' },
]
const categoryLabel = (key) => CATEGORY_OPTIONS.find((item) => item.key === key)?.label || key
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const emptyForm = { name: '', processName: '', usageType: 'auto', patterns: '', category: 'office', standard: true, enabled: true }

export default function CustomApplicationPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, enabled: 0, standard: 0, nonStandard: 0 } })
  const [knownApps, setKnownApps] = useState([])
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysis, setAnalysis] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError('')
    Promise.all([fetchCustomApplicationRules(), fetchKnownApplications()]).then(([result, knownResult]) => {
      if (!active) return
      setData(result)
      setKnownApps(knownResult.items || [])
      setStatus('success')
    }).catch((loadError) => {
      if (!active) return
      setError(loadError.message || '自定义应用加载失败')
      setStatus('error')
    })
    return () => { active = false }
  }, [reloadKey])

  const visibleItems = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return data.items
    return data.items.filter((item) => [item.name, ...(item.patterns || []), item.category].join(' ').toLowerCase().includes(query))
  }, [data.items, keyword])

  const openCreate = () => { setEditing(null); setForm(emptyForm); setAnalysis(null); setFormOpen(true); setNotice('') }
  const openEdit = (item) => { setEditing(item); setForm({ name: item.name, processName: '', usageType: 'auto', patterns: item.patterns.join('\n'), category: item.category, standard: item.standard, enabled: item.enabled }); setAnalysis(null); setFormOpen(true); setNotice('') }
  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const analyze = async () => {
    if (!form.name.trim() && !form.processName.trim()) { setNotice('请先填写应用名称或进程名称'); return }
    setAnalyzing(true)
    setNotice('')
    try {
      const result = await analyzeCustomApplication({ name: form.name, processName: form.processName, usageType: form.usageType })
      setAnalysis(result)
      setForm((current) => ({ ...current, name: current.name || result.name, patterns: result.patterns.join('\n'), category: result.category, standard: result.standard }))
    } catch (analyzeError) {
      setNotice(analyzeError.message || '智能分析失败')
    } finally {
      setAnalyzing(false)
    }
  }

  const save = async () => {
    setSaving(true)
    setNotice('')
    try {
      const payload = { ...form, patterns: form.patterns.split(/[\n,，;；]+/).map((item) => item.trim()).filter(Boolean) }
      if (editing) await updateCustomApplicationRule(editing.id, payload)
      else await createCustomApplicationRule(payload)
      setFormOpen(false)
      setNotice(editing ? '自定义应用已更新' : '自定义应用已创建')
      setReloadKey((value) => value + 1)
    } catch (saveError) {
      setNotice(saveError.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }
  const remove = async (item) => {
    if (!window.confirm(`确定删除自定义应用「${item.name}」吗？`)) return
    try {
      await deleteCustomApplicationRule(item.id)
      setNotice('自定义应用已删除')
      setReloadKey((value) => value + 1)
    } catch (deleteError) {
      setNotice(deleteError.message || '删除失败')
    }
  }

  return (
    <section className="application-control-page custom-application-page">
      <header className="app-control-head">
        <div><span><AppWindow size={19} /></span><div><h2>自定义应用</h2><p>定义应用名称和匹配规则，并设置应用分类与标准属性。</p></div></div>
        <div><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={openCreate}><Plus size={14} />新增应用</button></div>
      </header>
      <div className="app-control-stats">
        <article><span className="is-blue"><AppWindow size={17} /></span><div><small>自定义应用</small><b>{data.stats.total}</b></div></article>
        <article><span className="is-cyan"><SlidersHorizontal size={17} /></span><div><small>已启用</small><b>{data.stats.enabled}</b></div></article>
        <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>标准应用</small><b>{data.stats.standard}</b></div></article>
        <article><span className="is-red"><XCircle size={17} /></span><div><small>非标准应用</small><b>{data.stats.nonStandard}</b></div></article>
      </div>
      <div className="custom-app-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索应用名称、进程或分类" /></label><span>共 {visibleItems.length} 条</span></div>
      {status === 'loading' ? <div className="app-control-state"><LoaderCircle size={23} className="login-spinner" />正在加载自定义应用...</div> : status === 'error' ? <div className="app-control-state is-error"><ShieldAlert size={22} />{error}</div> : visibleItems.length ? (
        <div className="custom-app-list">
          <div className="custom-app-row is-head"><span>应用名称</span><span>匹配规则</span><span>应用分类</span><span>标准属性</span><span>状态</span><span>更新时间</span><span>操作</span></div>
          {visibleItems.map((item) => <article className="custom-app-row" key={item.id}><span><b>{item.name}</b></span><span className="custom-app-patterns">{(item.patterns || []).map((pattern) => <code key={pattern}>{pattern}</code>)}</span><span>{categoryLabel(item.category)}</span><span><em className={item.standard ? 'is-standard' : 'is-nonstandard'}>{item.standard ? '标准应用' : '非标准应用'}</em></span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="custom-app-actions"><button type="button" onClick={() => openEdit(item)}><Pencil size={13} />编辑</button><button type="button" onClick={() => remove(item)}><Trash2 size={13} />删除</button></span></article>)}
        </div>
      ) : <div className="app-control-empty"><AppWindow size={25} /><strong>暂无自定义应用</strong><span>点击“新增应用”定义进程、分类和标准属性。</span></div>}
      {notice && <div className="network-access-notice">{notice}</div>}
      {formOpen && <div className="management-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}><section className="management-modal custom-app-dialog" role="dialog" aria-modal="true" aria-label="自定义应用"><header className="management-modal-head"><div><strong>{editing ? '编辑自定义应用' : '新增自定义应用'}</strong><span>命中规则的应用会使用这里设置的分类和标准属性</span></div><button type="button" onClick={() => setFormOpen(false)}><X size={17} /></button></header><div className="custom-app-form"><div className="custom-app-smart-hint"><Sparkles size={16} /><div><strong>不知道怎么填写匹配规则？</strong><span>填写应用名称和进程名，可选一个主要用途，智能分析会自动生成匹配规则和分类建议。</span></div></div><label><span>从已采集应用中选择 <em>推荐，自动带出进程名</em></span><select className="custom-app-known-app" value="" onChange={(event) => { const selected = knownApps.find((item) => `${item.appName}::${item.processName}` === event.target.value); if (selected) { setForm((current) => ({ ...current, name: selected.appName, processName: selected.processName, usageType: 'auto' })); setAnalysis(null); } }}><option value="">{knownApps.length ? '请选择系统已经采集到的应用' : '暂无已采集应用，可直接填写下方信息'}</option>{knownApps.map((item) => <option key={`${item.appName}::${item.processName}`} value={`${item.appName}::${item.processName}`}>{item.appName} · {item.processName || '无进程信息'} · 使用 {item.useCount} 次</option>)}</select></label><label><span>应用名称</span><input value={form.name} maxLength={80} onChange={(event) => updateField('name', event.target.value)} placeholder="例如：企业微信" autoFocus /></label><label><span>进程名称或可执行文件 <em>选填</em></span><input className="custom-app-process" value={form.processName} maxLength={160} onChange={(event) => updateField('processName', event.target.value)} placeholder="例如：WXWork.exe" /></label><label><span>这个应用主要用于 <em>选填</em></span><select className="custom-app-usage" value={form.usageType} onChange={(event) => updateField('usageType', event.target.value)}><option value="auto">让模型自动判断</option>{CATEGORY_OPTIONS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><button type="button" className="custom-app-analyze" disabled={analyzing} onClick={analyze}>{analyzing ? <LoaderCircle size={14} className="login-spinner" /> : <Sparkles size={14} />}智能分析并填写</button>{analysis && <div className="custom-app-analysis"><header><Sparkles size={14} /><strong>分析完成 · 置信度 {analysis.confidence}%</strong></header><p>{analysis.reason}</p><div>{analysis.patterns.map((pattern) => <code key={pattern}>{pattern}</code>)}</div></div>}<label><span>高级匹配规则 <em>已由模型自动填写，可修改</em></span><textarea className="custom-app-patterns-input" rows="4" value={form.patterns} onChange={(event) => updateField('patterns', event.target.value)} placeholder={'每行一个进程或窗口关键字，例如：\nWXWork.exe\n企业微信'} /></label><label><span>应用分类</span><select value={form.category} onChange={(event) => updateField('category', event.target.value)}>{CATEGORY_OPTIONS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><div className="custom-app-flags"><label><input type="checkbox" checked={form.standard} onChange={(event) => updateField('standard', event.target.checked)} />计入标准应用</label><label><input type="checkbox" checked={form.enabled} onChange={(event) => updateField('enabled', event.target.checked)} />启用此规则</label></div>{notice && <em className="custom-app-form-error">{notice}</em>}<footer><button type="button" className="secondary" onClick={() => setFormOpen(false)}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}保存</button></footer></div></section></div>}
    </section>
  )
}
