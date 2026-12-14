import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Copy, Droplets, Eye, FileText, Layers, LoaderCircle, Monitor, Palette, Pencil, Plus, Printer, RefreshCw, Save, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { createWatermarkTemplate, deleteWatermarkTemplate, fetchWatermarkTemplates, updateWatermarkTemplate } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './website-library.css'
import './watermark-template.css'

const TYPES = {
  screen: { label: '屏幕水印', icon: Monitor, tone: 'screen' },
  document: { label: '文档水印', icon: FileText, tone: 'document' },
  print: { label: '打印水印', icon: Printer, tone: 'print' },
  all: { label: '全部场景', icon: Layers, tone: 'all' },
}
const LAYOUTS = { diagonal: '斜向铺满', tile: '平铺', center: '居中单条' }
const PLACEHOLDERS = ['${companyName}', '${employeeName}', '${employeeNo}', '${departmentName}', '${computerName}', '${date}', '${time}']
const EMPTY_FORM = { name: '', watermarkType: 'screen', content: '${companyName} · ${employeeName} · ${employeeNo}', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 3, enabled: true }
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const renderSample = (content) => String(content || '')
  .replaceAll('${companyName}', '恪尽职守科技')
  .replaceAll('${employeeName}', '罗威')
  .replaceAll('${employeeNo}', 'EMP-001')
  .replaceAll('${departmentName}', '技术部')
  .replaceAll('${computerName}', 'OFFICE-PC-01')
  .replaceAll('${date}', '2026-12-07')
  .replaceAll('${time}', '11:30')
const cloneName = (name) => { const suffix = ' - 副本'; return `${String(name).slice(0, 100 - suffix.length)}${suffix}` }
const cloneForm = (source) => ({ name: cloneName(source.name), watermarkType: source.watermarkType, content: source.content, layout: source.layout, color: source.color, opacity: source.opacity, fontSize: source.fontSize, rotation: source.rotation, density: source.density, enabled: true })

function WatermarkPreview({ template, large = false }) {
  const text = renderSample(template.content)
  const count = template.layout === 'center' ? 1 : Math.max(4, Number(template.density) * 3)
  const style = {
    '--watermark-color': template.color,
    '--watermark-opacity': Number(template.opacity) / 100,
    '--watermark-size': `${large ? Math.max(13, Number(template.fontSize) * 0.72) : Math.max(8, Number(template.fontSize) * 0.38)}px`,
    '--watermark-rotation': `${Number(template.rotation)}deg`,
  }
  return <div className={`watermark-preview ${large ? 'is-large' : ''} is-${template.layout}`} style={style}><div className="watermark-preview-paper"><span className="watermark-preview-title">示例文档 / 屏幕区域</span><div className="watermark-preview-lines"><i /><i /><i /><i /><i /></div><div className="watermark-preview-pattern">{Array.from({ length: count }, (_, index) => <span key={index}>{text}</span>)}</div></div></div>
}

function WatermarkTemplateDialog({ mode, source, onClose, onSaved }) {
  const [form, setForm] = useState(mode === 'edit' ? { name: source.name, watermarkType: source.watermarkType, content: source.content, layout: source.layout, color: source.color, opacity: source.opacity, fontSize: source.fontSize, rotation: source.rotation, density: source.density, enabled: source.enabled } : mode === 'clone' ? cloneForm(source) : { ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const appendPlaceholder = (placeholder) => update('content', `${form.content}${form.content.trim() ? ' · ' : ''}${placeholder}`)
  const save = async () => {
    if (!form.name.trim()) return setError('请填写水印模板名称')
    if (!form.content.trim()) return setError('请填写水印文字内容')
    if (!/^#[0-9a-f]{6}$/i.test(form.color)) return setError('请选择有效的水印颜色')
    setSaving(true); setError('')
    const payload = { ...form, opacity: Number(form.opacity), fontSize: Number(form.fontSize), rotation: Number(form.rotation), density: Number(form.density) }
    try {
      if (mode === 'edit') await updateWatermarkTemplate(source.id, payload)
      else await createWatermarkTemplate(payload)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={mode === 'edit' ? '编辑水印模板' : mode === 'clone' ? '克隆水印模板' : '新增水印模板'} description="配置水印文字、适用场景、排版和显示效果" onClose={onClose} className="watermark-template-dialog">
      <div className="watermark-template-form">
        <div className="watermark-form-column">
          <div className="watermark-basic-grid"><label><span>模板名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：员工屏幕防拍照水印" maxLength={100} autoFocus /></label><label><span>适用场景</span><select value={form.watermarkType} onChange={(event) => update('watermarkType', event.target.value)}>{Object.entries(TYPES).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select></label><label><span>排版方式</span><select value={form.layout} onChange={(event) => update('layout', event.target.value)}>{Object.entries(LAYOUTS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label></div>
          <label className="watermark-content-field"><span>水印文字</span><textarea value={form.content} onChange={(event) => update('content', event.target.value)} maxLength={500} placeholder="输入固定文字，或插入下方变量" /><small>变量会在实际显示时替换为当前员工和设备信息</small></label>
          <div className="watermark-placeholders"><span>插入变量</span><div>{PLACEHOLDERS.map((placeholder) => <button type="button" key={placeholder} onClick={() => appendPlaceholder(placeholder)}>{placeholder}</button>)}</div></div>
          <div className="watermark-style-grid"><label><span>水印颜色</span><div className="watermark-color-control"><input type="color" value={form.color} onChange={(event) => update('color', event.target.value)} /><input value={form.color} onChange={(event) => update('color', event.target.value)} maxLength={7} /></div></label><label><span>透明度（%）</span><input type="number" min="5" max="100" value={form.opacity} onChange={(event) => update('opacity', event.target.value)} /></label><label><span>字号（px）</span><input type="number" min="12" max="120" value={form.fontSize} onChange={(event) => update('fontSize', event.target.value)} /></label><label><span>旋转角度</span><input type="number" min="-180" max="180" value={form.rotation} onChange={(event) => update('rotation', event.target.value)} /></label><label><span>密度</span><input type="number" min="1" max="10" value={form.density} onChange={(event) => update('density', event.target.value)} /></label></div>
        </div>
        <aside className="watermark-preview-column"><header><Eye size={14} /><span>实时预览</span></header><WatermarkPreview template={form} large /><div className="watermark-preview-meta"><span><Droplets size={12} />透明度 {form.opacity}%</span><span><Palette size={12} />{form.color}</span><span><Layers size={12} />{LAYOUTS[form.layout]}</span></div></aside>
        {error && <div className="website-rule-error watermark-form-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}

export default function WatermarkTemplatePage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, enabled: 0, screen: 0, document: 0, print: 0 } })
  const [keyword, setKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState('any')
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
    fetchWatermarkTemplates().then((result) => { if (active) { setData(result); setStatus('success') } }).catch((loadError) => { if (active) { setError(loadError.message || '水印模板加载失败'); setStatus('error') } })
    return () => { active = false }
  }, [reloadKey])
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  const showNotice = (message) => { setNotice(message); window.clearTimeout(noticeTimer.current); noticeTimer.current = window.setTimeout(() => setNotice(''), 2400) }
  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.items.filter((item) => {
      if (typeFilter !== 'any' && item.watermarkType !== typeFilter) return false
      if (statusFilter === 'enabled' && !item.enabled) return false
      if (statusFilter === 'disabled' && item.enabled) return false
      return !query || [item.name, item.content, TYPES[item.watermarkType]?.label, LAYOUTS[item.layout]].join(' ').toLowerCase().includes(query)
    })
  }, [data.items, keyword, statusFilter, typeFilter])
  const toggleTemplate = async (template) => {
    setToggleId(template.id)
    try { await updateWatermarkTemplate(template.id, { enabled: !template.enabled }); showNotice(template.enabled ? `已停用「${template.name}」` : `已启用「${template.name}」`); setReloadKey((value) => value + 1) } catch (toggleError) { showNotice(toggleError.message || '状态更新失败') } finally { setToggleId('') }
  }
  const remove = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try { await deleteWatermarkTemplate(deleteTarget.id); setDeleteTarget(null); showNotice('水印模板已删除'); setReloadKey((value) => value + 1) } catch (deleteError) { showNotice(deleteError.message || '删除失败') } finally { setDeleting(false) }
  }
  return (
    <section className="application-control-page watermark-template-page">
      <header className="app-control-head"><div><span><Droplets size={19} /></span><div><h2>水印模板</h2><p>统一维护屏幕、文档和打印水印的文字、样式与显示规则</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={14} />新增模板</button></div></header>
      <div className="app-control-stats watermark-template-stats"><article><span className="is-blue"><Droplets size={17} /></span><div><small>水印模板</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><ShieldCheck size={17} /></span><div><small>已启用</small><b>{data.stats.enabled}</b></div></article><article><span className="is-cyan"><Monitor size={17} /></span><div><small>屏幕场景</small><b>{data.stats.screen}</b></div></article><article><span className="is-orange"><FileText size={17} /></span><div><small>文档场景</small><b>{data.stats.document}</b></div></article></div>
      {notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}
      <div className="website-library-toolbar watermark-template-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索模板名称、水印文字或排版方式" /></label><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="any">所有类型</option>{Object.entries(TYPES).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div>
      <div className="website-library-table watermark-template-table">
        {status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载水印模板...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><Droplets size={28} /><strong>没有匹配的水印模板</strong><span>点击“新增模板”创建水印样式</span></div> : <><div className="watermark-template-row is-head"><span>模板</span><span>预览</span><span>适用场景</span><span>样式参数</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((item) => { const type = TYPES[item.watermarkType] || TYPES.screen; const Icon = type.icon; return <div className="watermark-template-row" key={item.id}><span className="website-resource-cell"><i className={`is-${type.tone}`}><Icon size={15} /></i><b title={item.name}>{item.name}</b><small title={item.content}>{item.content}</small></span><span className="watermark-row-preview"><WatermarkPreview template={item} /></span><span><em className={`watermark-type is-${type.tone}`}>{type.label}</em><small className="watermark-layout-label">{LAYOUTS[item.layout]}</small></span><span className="watermark-style-summary"><b style={{ color:item.color }}>{item.color}</b><small>{item.opacity}% · {item.fontSize}px · {item.rotation}° · 密度 {item.density}</small></span><span><em className={item.enabled ? 'is-enabled' : 'is-disabled'}>{item.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(item.updatedAt)}</span><span className="website-row-actions"><button type="button" disabled={toggleId === item.id} onClick={() => toggleTemplate(item)}>{toggleId === item.id ? <LoaderCircle size={12} className="login-spinner" /> : <ShieldCheck size={12} />}{item.enabled ? '停用' : '启用'}</button><button type="button" onClick={() => setDialog({ mode: 'edit', source: item })}><Pencil size={12} />编辑</button><button type="button" onClick={() => setDialog({ mode: 'clone', source: item })}><Copy size={12} />克隆</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(item)}><Trash2 size={12} />删除</button></span></div> })}</>}
      </div>
      {dialog && <WatermarkTemplateDialog mode={dialog.mode} source={dialog.source} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); showNotice(dialog.mode === 'clone' ? '水印模板已克隆' : '水印模板已保存'); setReloadKey((value) => value + 1) }} />}
      {deleteTarget && <DialogShell title="删除水印模板" description="删除后引用该模板的水印配置需要重新选择" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.name}」吗？</strong><span>此操作不可撤销。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}