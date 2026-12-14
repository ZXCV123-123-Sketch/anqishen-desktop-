import { useEffect, useState } from 'react'
import { LoaderCircle, Pencil, Plus, Power, Trash2, UserRound } from 'lucide-react'
import { createEmployeeAccount, deleteEmployeeAccount, fetchAdminEmployees, fetchOrganizationTree, resetEmployeePassword, updateEmployeeAccount } from './api'
import { DialogShell } from './ManagementDialogs'

function flattenDepartments(nodes, output = [], depth = 0) {
  nodes.forEach((node) => {
    if (node.kind === 'department') {
      output.push({ id: node.id, name: node.name, depth })
      flattenDepartments(node.children || [], output, depth + 1)
    } else if (node.children?.length) {
      flattenDepartments(node.children, output, depth)
    }
  })
  return output
}

function EmployeeFormDialog({ employee, departments, onSubmit, onClose }) {
  const editing = Boolean(employee)
  const [form, setForm] = useState({ username: employee?.username || '', displayName: employee?.displayName || '', employeeNo: employee?.employeeNo || '', monthlySalary: employee?.monthlySalary ?? '', departmentId: employee?.departmentId || departments[0]?.id || '', password: '' })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(editing
        ? { displayName: form.displayName.trim(), employeeNo: form.employeeNo.trim(), monthlySalary: Number(form.monthlySalary || 0), departmentId: form.departmentId }
        : { ...form, username: form.username.trim(), displayName: form.displayName.trim(), employeeNo: form.employeeNo.trim(), monthlySalary: Number(form.monthlySalary || 0) })
      onClose()
    } catch (submitError) {
      setError(submitError.message || '保存员工账号失败')
      setStatus('idle')
    }
  }
  return (
    <DialogShell title={editing ? '编辑员工账号' : '新增员工账号'} description="员工登录后由桌面程序自动识别当前电脑" onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <div className="management-form-grid">
          <label><span>员工姓名</span><div className="management-input"><UserRound size={15} /><input value={form.displayName} onChange={(event) => update('displayName', event.target.value)} autoFocus /></div></label>
          <label><span>员工账号</span><div className="management-input"><UserRound size={15} /><input value={form.username} onChange={(event) => update('username', event.target.value)} disabled={editing} /></div></label>
        </div>
        <div className="management-form-grid">
          <label><span>员工编号</span><div className="management-input"><UserRound size={15} /><input value={form.employeeNo} onChange={(event) => update('employeeNo', event.target.value)} placeholder="可选" /></div></label>
          <label><span>所属岗位</span><select value={form.departmentId} onChange={(event) => update('departmentId', event.target.value)}>{departments.map((department) => <option key={department.id} value={department.id}>{`${'　'.repeat(department.depth)}${department.name}`}</option>)}</select></label>
        </div>
        <label><span>月薪</span><div className="management-input"><input type="number" min="0" step="0.01" value={form.monthlySalary} onChange={(event) => update('monthlySalary', event.target.value)} placeholder="例如 10000" /><span>元/月</span></div></label>
        {!editing && <label><span>初始密码</span><div className="management-input"><UserRound size={15} /><input type="password" value={form.password} onChange={(event) => update('password', event.target.value)} placeholder="至少 8 个字符" /></div></label>}
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="submit" className="primary" disabled={status === 'loading' || !form.displayName.trim() || !form.departmentId || (!editing && (!form.username.trim() || form.password.length < 8))}>{status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}{editing ? '保存修改' : '创建员工账号'}</button></div>
      </form>
    </DialogShell>
  )
}

function ResetEmployeePasswordDialog({ employee, onSubmit, onClose }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault()
    if (password !== confirmPassword) return setError('两次输入的密码不一致')
    setStatus('loading')
    setError('')
    try {
      await onSubmit(password)
      onClose()
    } catch (submitError) {
      setError(submitError.message || '重置密码失败')
      setStatus('idle')
    }
  }
  return (
    <DialogShell title="重置员工密码" description={`为「${employee.displayName}」设置新密码`} onClose={onClose}>
      <form className="management-form" onSubmit={submit}><label><span>新密码</span><div className="management-input"><UserRound size={15} /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus /></div></label><label><span>确认新密码</span><div className="management-input"><UserRound size={15} /><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div></label>{error && <div className="management-form-error">{error}</div>}<div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="submit" className="primary" disabled={status === 'loading' || password.length < 8 || !confirmPassword}>确认重置</button></div></form>
    </DialogShell>
  )
}

export default function EmployeeAccountsPanel() {
  const [employees, setEmployees] = useState([])
  const [departments, setDepartments] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [formTarget, setFormTarget] = useState(undefined)
  const [resetTarget, setResetTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setError('')
    Promise.all([fetchAdminEmployees(), fetchOrganizationTree()]).then(([employeeData, treeData]) => {
      if (cancelled) return
      setEmployees(employeeData)
      setDepartments(flattenDepartments(treeData))
      setStatus('success')
    }).catch((loadError) => {
      if (!cancelled) {
        setError(loadError.message || '员工账号加载失败')
        setStatus('error')
      }
    })
    return () => { cancelled = true }
  }, [reloadKey])

  const showNotice = (message) => { setNotice(message); window.setTimeout(() => setNotice(''), 2400) }
  const refresh = () => setReloadKey((value) => value + 1)

  return (
    <div className="employee-accounts-panel">
      <div className="admin-panel-toolbar"><div><strong>{employees.length}</strong><span>个员工账号</span></div><button type="button" className="primary" onClick={() => setFormTarget(null)}><Plus size={14} />新增员工账号</button></div>
      {status === 'error' && <div className="admin-page-error"><span>{error}</span><button type="button" onClick={refresh}>重新加载</button></div>}
      <div className="admin-table employee-account-table">
        <div className="admin-table-head employee-account-head"><span>员工</span><span>登录账号</span><span>所属岗位</span><span>员工编号</span><span>月薪</span><span>状态</span><span>操作</span></div>
        {status === 'loading' && <div className="admin-table-loading">正在加载员工账号</div>}
        {status === 'success' && employees.map((employee) => <div className="admin-table-row employee-account-row" key={employee.id}>
          <span className="admin-user-cell"><i>{employee.displayName.slice(0, 1)}</i><b>{employee.displayName}</b></span><span>{employee.username}</span><span>{employee.department || '未分组'}</span><span>{employee.employeeNo || '—'}</span><span>¥{(Number(employee.monthlySalary || 0)).toLocaleString('zh-CN')}</span><span><em className={`admin-status ${employee.active ? 'is-active' : 'is-disabled'}`}>{employee.active ? '启用' : '禁用'}</em></span>
          <span className="admin-row-actions"><button type="button" title="编辑" onClick={() => setFormTarget(employee)}><Pencil size={13} /></button><button type="button" title="重置密码" onClick={() => setResetTarget(employee)}><UserRound size={13} /></button><button type="button" title={employee.active ? '禁用' : '启用'} onClick={async () => { try { await updateEmployeeAccount(employee.id, { active: !employee.active }); showNotice(employee.active ? '员工账号已禁用' : '员工账号已启用'); refresh() } catch (toggleError) { showNotice(toggleError.message || '操作失败') } }}><Power size={13} /></button><button type="button" title="删除" onClick={() => setDeleteTarget(employee)}><Trash2 size={13} /></button></span>
        </div>)}
        {status === 'success' && employees.length === 0 && <div className="admin-table-loading">还没有员工账号。</div>}
      </div>
      {formTarget !== undefined && <EmployeeFormDialog employee={formTarget} departments={departments} onSubmit={async (payload) => { if (formTarget) await updateEmployeeAccount(formTarget.id, payload); else await createEmployeeAccount(payload); showNotice(formTarget ? '员工资料已更新' : '员工账号已创建'); refresh() }} onClose={() => setFormTarget(undefined)} />}
      {resetTarget && <ResetEmployeePasswordDialog employee={resetTarget} onSubmit={async (password) => { await resetEmployeePassword(resetTarget.id, password); showNotice('员工密码已重置') }} onClose={() => setResetTarget(null)} />}
      {deleteTarget && <DialogShell title="删除员工账号" description="删除后该员工将无法登录员工自助中心" onClose={() => setDeleteTarget(null)}><div className="delete-dialog-content"><div className="delete-warning-icon">!</div><strong>确定删除员工「{deleteTarget.displayName}」吗？</strong><p>账号和登录会话将被删除。</p><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)}>取消</button><button type="button" className="danger" onClick={async () => { try { await deleteEmployeeAccount(deleteTarget.id); showNotice('员工账号已删除'); setDeleteTarget(null); refresh() } catch (deleteError) { showNotice(deleteError.message || '删除失败') } }}><Trash2 size={15} />确认删除</button></div></div></DialogShell>}
      {notice && <div className="admin-page-toast">{notice}</div>}
    </div>
  )
}
