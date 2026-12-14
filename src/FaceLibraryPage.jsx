import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, CheckCircle2, Eye, ImagePlus, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, ShieldAlert, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react'
import { createFaceTemplate, deleteFaceTemplate, fetchFaceTemplates, fetchOrganizationTree, updateFaceTemplate } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './website-library.css'
import './face-library.css'

const MAX_FACE_IMAGE_BYTES = 8 * 1024 * 1024
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatSize = (value) => value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${(value / 1024).toFixed(1)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`
const flattenEmployees = (nodes, departmentName = '未分组', output = []) => {
  ;(nodes || []).forEach((node) => {
    if (node.kind === 'company') return flattenEmployees(node.children || [], departmentName, output)
    if (node.kind === 'department') return flattenEmployees(node.children || [], node.name, output)
    if (node.kind === 'account' || node.kind === 'employee') output.push({ id: node.id, name: node.name, departmentName, employeeNo: node.employeeNo || node.account || '' })
  })
  return output
}
const readImageFile = (file) => new Promise((resolve, reject) => {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return reject(new Error('请选择 JPG、PNG 或 WebP 格式的人脸照片'))
  if (file.size > MAX_FACE_IMAGE_BYTES) return reject(new Error('人脸照片不能超过 8MB'))
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(new Error('读取人脸照片失败'))
  reader.readAsDataURL(file)
})

function FaceTemplateDialog({ editing, employees, onClose, onSaved }) {
  const [form, setForm] = useState(editing ? { employeeId: editing.employeeId, name: editing.name, note: editing.note, enabled: editing.enabled } : { employeeId: '', name: '', note: '', enabled: true })
  const [imageDataUrl, setImageDataUrl] = useState('')
  const [previewUrl, setPreviewUrl] = useState(editing?.imageUrl || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const selectImage = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const dataUrl = await readImageFile(file)
      setImageDataUrl(dataUrl)
      setPreviewUrl(dataUrl)
      setError('')
    } catch (imageError) { setError(imageError.message) }
  }
  const save = async () => {
    if (!form.employeeId) return setError('请选择员工账号')
    if (!editing && !imageDataUrl) return setError('请上传人脸照片')
    setSaving(true); setError('')
    try {
      const payload = { ...form, imageDataUrl: imageDataUrl || undefined }
      if (editing) await updateFaceTemplate(editing.id, payload)
      else await createFaceTemplate(payload)
      onSaved()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }
  return (
    <DialogShell title={editing ? '编辑人脸样本' : '新增人脸样本'} description="选择员工并上传清晰的人脸照片，后续可用于身份核验" onClose={onClose} className="face-template-dialog">
      <div className="face-template-form">
        <section className="face-photo-panel">
          <div className="face-photo-preview">{previewUrl ? <img src={previewUrl} alt="人脸照片预览" /> : <span><Camera size={31} /><b>尚未选择照片</b><small>建议使用正脸、光线均匀、无遮挡的照片</small></span>}</div>
          <label className="face-file-picker"><ImagePlus size={14} />{previewUrl ? '更换照片' : '选择人脸照片'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectImage} /></label>
          <small>支持 JPG、PNG、WebP，最大 8MB</small>
        </section>
        <section className="face-fields">
          <label><span>关联员工</span><select value={form.employeeId} onChange={(event) => update('employeeId', event.target.value)}><option value="">请选择员工</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}{employee.employeeNo ? ` · ${employee.employeeNo}` : ''} · {employee.departmentName}</option>)}</select></label>
          <label><span>样本名称</span><input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：罗威正脸样本" maxLength={100} /></label>
          <label><span>启用状态</span><select value={form.enabled ? '1' : '0'} onChange={(event) => update('enabled', event.target.value === '1')}><option value="1">启用</option><option value="0">停用</option></select></label>
          <label className="face-note-field"><span>备注</span><textarea value={form.note} onChange={(event) => update('note', event.target.value)} placeholder="填写照片角度、采集来源或用途说明（选填）" maxLength={1000} /></label>
        </section>
        {error && <div className="website-rule-error face-form-error">{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={saving} onClick={save}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}{saving ? '正在保存' : '保存'}</button></div>
    </DialogShell>
  )
}

export default function FaceLibraryPage() {
  const [data, setData] = useState({ items: [], stats: { total: 0, enabled: 0, employees: 0, disabled: 0 } })
  const [tree, setTree] = useState([])
  const [keyword, setKeyword] = useState('')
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
  const employees = useMemo(() => flattenEmployees(tree), [tree])
  useEffect(() => { let active = true; setStatus('loading'); Promise.all([fetchFaceTemplates(), fetchOrganizationTree()]).then(([result, organization]) => { if (active) { setData(result); setTree(organization); setStatus('success') } }).catch((loadError) => { if (active) { setError(loadError.message || '人脸库加载失败'); setStatus('error') } }); return () => { active = false } }, [reloadKey])
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  const showNotice = (message) => { setNotice(message); window.clearTimeout(noticeTimer.current); noticeTimer.current = window.setTimeout(() => setNotice(''), 2400) }
  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return data.items.filter((item) => {
      if (statusFilter === 'enabled' && !item.enabled) return false
      if (statusFilter === 'disabled' && item.enabled) return false
      return !query || [item.employeeName, item.employeeNo, item.departmentName, item.name, item.note].join(' ').toLowerCase().includes(query)
    })
  }, [data.items, keyword, statusFilter])
  const toggleTemplate = async (face) => { setToggleId(face.id); try { await updateFaceTemplate(face.id, { enabled: !face.enabled }); showNotice(face.enabled ? `已停用「${face.employeeName}」的人脸样本` : '已启用人脸样本'); setReloadKey((value) => value + 1) } catch (toggleError) { showNotice(toggleError.message || '状态更新失败') } finally { setToggleId('') } }
  const remove = async () => { if (!deleteTarget) return; setDeleting(true); try { await deleteFaceTemplate(deleteTarget.id); setDeleteTarget(null); showNotice('人脸样本已删除'); setReloadKey((value) => value + 1) } catch (deleteError) { showNotice(deleteError.message || '删除失败') } finally { setDeleting(false) } }
  return (
    <section className="application-control-page face-library-page">
      <header className="app-control-head"><div><span><Camera size={19} /></span><div><h2>人脸库</h2><p>维护员工人脸样本，用于后续身份核验和远程协助安全确认</p></div></div><div className="website-library-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={14} />新增人脸</button></div></header>
      <div className="app-control-stats face-library-stats"><article><span className="is-blue"><Camera size={17} /></span><div><small>人脸样本</small><b>{data.stats.total}</b></div></article><article><span className="is-green"><ShieldCheck size={17} /></span><div><small>已启用</small><b>{data.stats.enabled}</b></div></article><article><span className="is-cyan"><Users size={17} /></span><div><small>覆盖员工</small><b>{data.stats.employees}</b></div></article><article><span className="is-orange"><UserRound size={17} /></span><div><small>已停用</small><b>{data.stats.disabled}</b></div></article></div>
      {notice && <div className="website-library-notice"><CheckCircle2 size={13} />{notice}</div>}
      <div className="website-library-toolbar face-library-toolbar"><label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索员工、工号、部门、样本名称或备注" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="enabled">已启用 {data.stats.enabled}</option><option value="disabled">已停用</option></select><span>显示 {visible.length} 条</span></div>
      <div className="website-library-table face-library-table">{status === 'loading' ? <div className="website-library-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载人脸样本...</strong></div> : status === 'error' ? <div className="website-library-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : visible.length === 0 ? <div className="website-library-state"><Camera size={28} /><strong>没有匹配的人脸样本</strong><span>点击“新增人脸”上传员工照片</span></div> : <><div className="face-library-row is-head"><span>照片</span><span>员工</span><span>部门 / 工号</span><span>样本名称</span><span>照片信息</span><span>状态</span><span>更新时间</span><span>操作</span></div>{visible.map((face) => <div className="face-library-row" key={face.id}><span className="face-thumbnail"><img src={face.imageUrl} alt={`${face.employeeName}的人脸样本`} loading="lazy" /></span><span className="face-employee"><b>{face.employeeName}</b><small>@{face.username || 'employee'}</small></span><span><b className="face-department">{face.departmentName}</b><small className="face-employee-no">{face.employeeNo || '未设置工号'}</small></span><span className="face-sample-name">{face.name}<small>{face.note || '未填写备注'}</small></span><span className="face-image-meta">{formatSize(face.imageSize)}<small>{face.mimeType.replace('image/', '').toUpperCase()}</small></span><span><em className={face.enabled ? 'is-enabled' : 'is-disabled'}>{face.enabled ? '已启用' : '已停用'}</em></span><span>{formatTime(face.updatedAt)}</span><span className="website-row-actions"><a href={face.imageUrl} target="_blank" rel="noopener noreferrer"><Eye size={12} />查看</a><button type="button" disabled={toggleId === face.id} onClick={() => toggleTemplate(face)}>{toggleId === face.id ? <LoaderCircle size={12} className="login-spinner" /> : <ShieldCheck size={12} />}{face.enabled ? '停用' : '启用'}</button><button type="button" onClick={() => setDialog({ mode: 'edit', source: face })}><Pencil size={12} />编辑</button><button type="button" className="is-danger" onClick={() => setDeleteTarget(face)}><Trash2 size={12} />删除</button></span></div>)}</>}</div>
      {dialog && <FaceTemplateDialog editing={dialog.mode === 'edit' ? dialog.source : null} employees={employees} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); showNotice(dialog.mode === 'edit' ? '人脸样本已更新' : '人脸样本已添加'); setReloadKey((value) => value + 1) }} />}
      {deleteTarget && <DialogShell title="删除人脸样本" description="删除后该员工的这张人脸照片会被永久移除" onClose={() => setDeleteTarget(null)} className="website-delete-dialog"><div className="website-delete-confirm"><ShieldAlert size={24} /><strong>确定删除「{deleteTarget.employeeName} · {deleteTarget.name}」吗？</strong><span>照片文件会一并删除，且无法恢复。</span></div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" disabled={deleting} onClick={remove}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
    </section>
  )
}