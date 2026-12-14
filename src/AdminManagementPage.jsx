import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  KeyRound,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Power,
  Settings,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react'
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminRoles,
  fetchAdminUsers,
  fetchOrganizationTree,
  fetchSecurityPolicy,
  lockAdminUser,
  resetAdminPassword,
  updateAdminUser,
  updateRolePermissions,
  updateSecurityPolicy,
} from './api'
import { DialogShell } from './ManagementDialogs'
import EmployeeAccountsPanel from './EmployeeAccountsPanel'
import PermissionTreeDialog from './PermissionTreeDialog'

const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN') : '—'
const formatAdminScope = (admin, departments) => { if (admin.allDepartments) return '所有部门'; const departmentNames = (admin.managedDepartments || []).map((id) => departments.find((department) => department.id === id)?.name).filter(Boolean); const parts = []; if (departmentNames.length === 1) parts.push(departmentNames[0]); else if (departmentNames.length > 1) parts.push(`${departmentNames.length} 个部门`); if ((admin.managedEmployees || []).length) parts.push(`${admin.managedEmployees.length} 名员工`); if ((admin.managedDevices || []).length) parts.push(`${admin.managedDevices.length} 台电脑`); return parts.join(' + ') || '未设置' }
const flattenDepartmentOptions = (nodes, output = [], depth = 0) => { nodes.forEach((node) => { if (node.kind === 'department') output.push({ id: node.id, name: node.name, depth }); flattenDepartmentOptions(node.children || [], output, depth + 1) }); return output }
const flattenEmployeeOptions = (nodes, output = [], departmentName = '未分组') => { nodes.forEach((node) => { if (node.kind === 'company') { flattenEmployeeOptions(node.children || [], output, departmentName); return } if (node.kind === 'department') { flattenEmployeeOptions(node.children || [], output, node.name); return } if (node.kind === 'account' || node.kind === 'employee' || node.kind === 'device') output.push({ id: node.id, name: node.name, departmentName, kind: node.kind, detail: node.account || node.employeeNo || node.computerName || '' }) }); return output }

function AdminFormDialog({ mode, admin, roles, departments, employees, onSubmit, onClose }) {
  const editing = mode === 'edit'
  const [form, setForm] = useState({
    username: admin?.username || '',
    displayName: admin?.displayName || '',
    role: admin?.role || 'admin',
    password: '',
    allDepartments: admin?.allDepartments ?? true,
    managedDepartments: admin?.managedDepartments || [],
    managedEmployees: admin?.managedEmployees || [],
    managedDevices: admin?.managedDevices || [],
    allMenus: admin?.allMenus ?? true,
    menuPermissions: admin?.menuPermissions || [],
    mustChangePassword: admin?.mustChangePassword ?? false,
    validUntil: admin?.validUntil || '',
  })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [permissionOpen, setPermissionOpen] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: typeof value === 'function' ? value(current[key]) : value }))
  const employeeOptions = employees.filter((item) => item.kind === 'account')
  const deviceOptions = employees.filter((item) => item.kind === 'employee' || item.kind === 'device')

  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(editing
        ? { displayName: form.displayName.trim(), role: form.role, allDepartments: form.allDepartments, managedDepartments: form.allDepartments ? [] : form.managedDepartments, managedEmployees: form.allDepartments ? [] : form.managedEmployees, managedDevices: form.allDepartments ? [] : form.managedDevices, allMenus: form.allMenus, menuPermissions: form.allMenus ? [] : form.menuPermissions, mustChangePassword: form.mustChangePassword, validUntil: form.validUntil || null }
        : { ...form, username: form.username.trim(), displayName: form.displayName.trim() })
      onClose()
    } catch (submitError) {
      setError(submitError.message || '保存管理员失败')
      setStatus('idle')
    }
  }

  return (
    <>
    <DialogShell title={editing ? '编辑管理员' : '新增管理员'} description={editing ? '修改管理员资料和角色' : '创建一个新的后台管理账号'} onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <div className="management-form-grid">
          <label>
            <span>管理员名称</span>
            <div className="management-input">
              <UserRound size={15} />
              <input value={form.displayName} onChange={(event) => update('displayName', event.target.value)} placeholder="例如：运营管理员" autoFocus />
            </div>
          </label>
          <label>
            <span>登录账号</span>
            <div className="management-input">
              <UserRound size={15} />
              <input value={form.username} onChange={(event) => update('username', event.target.value)} placeholder="至少 3 个字符" disabled={editing} />
            </div>
          </label>
        </div>
        <div className="management-form-grid">
          <label>
            <span>授权功能</span>
            <button type="button" className="account-permission-picker" onClick={() => setPermissionOpen(true)}>
              <ShieldCheck size={15} />
              <span>{form.allMenus ? '全部功能' : `${form.menuPermissions.length} 项功能`}</span>
              <span>...</span>
            </button>
          </label>
          {!editing && (
            <label>
              <span>初始密码</span>
              <div className="management-input">
                <KeyRound size={15} />
                <input type="password" value={form.password} onChange={(event) => update('password', event.target.value)} placeholder="至少 8 个字符" />
              </div>
            </label>
          )}
        </div>
        <div className="management-form-grid">
          <label><span>下次登录修改密码</span><select value={form.mustChangePassword ? 'yes' : 'no'} onChange={(event) => update('mustChangePassword', event.target.value === 'yes')}><option value="no">不要求修改</option><option value="yes">要求修改</option></select></label>
          <label><span>账户有效期</span><input type="date" value={form.validUntil?.slice(0, 10) || ''} onChange={(event) => update('validUntil', event.target.value)} /></label>
        </div>
        <div className="admin-scope-field">
          <span>管辖部门</span>
          <details className="admin-scope-multiselect">
            <summary>
              <span>{form.allDepartments ? '所有部门' : form.managedDepartments.length ? `已选择 ${form.managedDepartments.length} 个部门` : '请选择管辖部门'}</span>
              <ChevronDown size={14} />
            </summary>
            <div className="admin-scope-options">
              <label className={form.allDepartments ? 'is-selected' : ''}>
                <input type="checkbox" checked={form.allDepartments} onChange={(event) => { update('allDepartments', event.target.checked); if (event.target.checked) { update('managedDepartments', []); update('managedEmployees', []); update('managedDevices', []) } }} />
                <span><b>所有部门</b><small>可查看和管理全部组织数据</small></span>
              </label>
              {departments.map((department) => {
                const checked = !form.allDepartments && form.managedDepartments.includes(department.id)
                return (
                  <label key={department.id} className={checked ? 'is-selected' : ''} style={{ '--department-depth': department.depth }}>
                    <input type="checkbox" checked={checked} onChange={() => { update('allDepartments', false); update('managedDepartments', (current) => current.includes(department.id) ? current.filter((id) => id !== department.id) : [...current, department.id]) }} />
                    <span><b>{department.name}</b>{department.depth > 0 && <small>下级部门</small>}</span>
                  </label>
                )
              })}
              <div className="admin-scope-options-footer"><span>{form.allDepartments ? '已选择全部部门' : `已选择 ${form.managedDepartments.length} 个部门`}</span><button type="button" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>完成选择</button></div>
            </div>
          </details>
          {!form.allDepartments && form.managedDepartments.length > 0 && (
            <div className="admin-scope-tags">
              {form.managedDepartments.map((id) => {
                const department = departments.find((item) => item.id === id)
                return department ? <button type="button" key={id} onClick={() => update('managedDepartments', (current) => current.filter((item) => item !== id))}>{department.name}<span>×</span></button> : null
              })}
            </div>
          )}
        </div>
        <div className="admin-scope-field">
          <span>管辖员工（可选）</span>
          <details className="admin-scope-multiselect">
            <summary>
              <span>{form.allDepartments ? '所有员工' : form.managedEmployees.length ? `已选择 ${form.managedEmployees.length} 名员工` : '请选择额外管辖员工'}</span>
              <ChevronDown size={14} />
            </summary>
            <div className="admin-scope-options">
              {employeeOptions.map((employee) => {
                const checked = !form.allDepartments && form.managedEmployees.includes(employee.id)
                return (
                  <label key={employee.id} className={checked ? 'is-selected' : ''} style={{ '--department-depth': 0 }}>
                    <input type="checkbox" checked={checked} onChange={() => { update('allDepartments', false); update('managedEmployees', (current) => current.includes(employee.id) ? current.filter((id) => id !== employee.id) : [...current, employee.id]) }} />
                    <span><b>{employee.name}</b><small>{employee.departmentName}{employee.detail ? ` · ${employee.detail}` : ''}</small></span>
                  </label>
                )
              })}
              <div className="admin-scope-options-footer"><span>{form.allDepartments ? '所有部门已包含全部员工' : `已选择 ${form.managedEmployees.length} 名员工`}</span><button type="button" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>完成选择</button></div>
            </div>
          </details>
          {!form.allDepartments && form.managedEmployees.length > 0 && (
            <div className="admin-scope-tags">
              {form.managedEmployees.map((id) => {
                const employee = employeeOptions.find((item) => item.id === id)
                return employee ? <button type="button" key={id} onClick={() => update('managedEmployees', (current) => current.filter((item) => item !== id))}>{employee.name}<span>×</span></button> : null
              })}
            </div>
          )}
        </div>
        <div className="admin-scope-field">
          <span>管辖员工电脑（可选）</span>
          <details className="admin-scope-multiselect">
            <summary>
              <span>{form.allDepartments ? '所有员工电脑' : form.managedDevices.length ? `已选择 ${form.managedDevices.length} 台电脑` : '请选择额外管辖员工电脑'}</span>
              <ChevronDown size={14} />
            </summary>
            <div className="admin-scope-options">
              {deviceOptions.map((device) => {
                const checked = !form.allDepartments && form.managedDevices.includes(device.id)
                return (
                  <label key={device.id} className={checked ? 'is-selected' : ''} style={{ '--department-depth': 0 }}>
                    <input type="checkbox" checked={checked} onChange={() => { update('allDepartments', false); update('managedDevices', (current) => current.includes(device.id) ? current.filter((id) => id !== device.id) : [...current, device.id]) }} />
                    <span><b>{device.name}</b><small>{device.departmentName}{device.detail ? ` · ${device.detail}` : ''}</small></span>
                  </label>
                )
              })}
              <div className="admin-scope-options-footer"><span>{form.allDepartments ? '所有部门已包含全部员工电脑' : `已选择 ${form.managedDevices.length} 台电脑`}</span><button type="button" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>完成选择</button></div>
            </div>
          </details>
          {!form.allDepartments && form.managedDevices.length > 0 && (
            <div className="admin-scope-tags">
              {form.managedDevices.map((id) => {
                const device = deviceOptions.find((item) => item.id === id)
                return device ? <button type="button" key={id} onClick={() => update('managedDevices', (current) => current.filter((item) => item !== id))}>{device.name}<span>×</span></button> : null
              })}
            </div>
          )}
        </div>

        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !form.displayName.trim() || (!editing && (!form.username.trim() || form.password.length < 8))}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            {editing ? '保存修改' : '创建管理员'}
          </button>
        </div>
      </form>
    </DialogShell>
    {permissionOpen && <PermissionTreeDialog allMenus={form.allMenus} value={form.menuPermissions} onSave={(permission) => { update('allMenus', permission.allMenus); update('menuPermissions', permission.menuPermissions); setPermissionOpen(false) }} onClose={() => setPermissionOpen(false)} />}
    </>
  )
}

function ResetPasswordDialog({ admin, onSubmit, onClose }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    if (password !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }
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
    <DialogShell title="重置密码" description={`为管理员「${admin.displayName}」设置新密码`} onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>新密码</span>
          <div className="management-input">
            <KeyRound size={15} />
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 个字符" autoFocus />
          </div>
        </label>
        <label>
          <span>确认新密码</span>
          <div className="management-input">
            <KeyRound size={15} />
            <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入新密码" />
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || password.length < 8 || !confirmPassword}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            确认重置
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

function DeleteAdminDialog({ admin, onConfirm, onClose }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const confirm = async () => {
    setStatus('loading')
    setError('')
    try {
      await onConfirm()
      onClose()
    } catch (deleteError) {
      setError(deleteError.message || '删除管理员失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="删除管理员" description="删除后该账号将无法再登录控制台" onClose={onClose}>
      <div className="delete-dialog-content">
        <div className="delete-warning-icon">!</div>
        <strong>确定删除管理员「{admin.displayName}」吗？</strong>
        <p>账号：{admin.username}。该操作会同时清除该管理员的登录会话。</p>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="danger" onClick={confirm} disabled={status === 'loading'}>
            {status === 'loading' ? <LoaderCircle size={15} className="login-spinner" /> : <Trash2 size={15} />}
            确认删除
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

function SecurityPolicyDialog({ onClose }) {
  const [policy, setPolicy] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  useEffect(() => {
    fetchSecurityPolicy().then((data) => { setPolicy(data); setStatus('success') })
      .catch((loadError) => { setError(loadError.message || '安全配置加载失败'); setStatus('error') })
  }, [])
  const update = (key, value) => setPolicy((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault(); setStatus('loading'); setError('')
    try { await updateSecurityPolicy(policy); onClose() } catch (saveError) { setError(saveError.message || '安全配置保存失败'); setStatus('error') }
  }
  return (
    <DialogShell title="账户安全配置" description="配置密码、锁定、登录 IP 和网页登录限制" onClose={onClose}>
      {status === 'loading' && !policy ? <div className="admin-table-loading"><LoaderCircle size={18} className="login-spinner" />正在加载安全配置</div> : policy && (
        <form className="management-form" onSubmit={submit}>
          <label className="management-checkbox"><input type="checkbox" checked={policy.complexityEnabled} onChange={(event) => update('complexityEnabled', event.target.checked)} />启用密码复杂度（大小写字母、数字、特殊字符）</label>
          <div className="management-form-grid">
            <label><span>密码错误次数后锁定</span><input type="number" min="0" max="999" value={policy.maxFailedAttempts} onChange={(event) => update('maxFailedAttempts', Number(event.target.value))} /></label>
            <label><span>锁定时长（分钟）</span><input type="number" min="1" max="999" value={policy.lockMinutes} onChange={(event) => update('lockMinutes', Number(event.target.value))} /></label>
            <label><span>密码过期天数</span><input type="number" min="0" max="999" value={policy.passwordExpiryDays} onChange={(event) => update('passwordExpiryDays', Number(event.target.value))} /></label>
            <label><span>允许登录的 IP</span><input value={policy.allowedIps} onChange={(event) => update('allowedIps', event.target.value)} placeholder="多个 IP 用逗号分隔" /></label>
          </div>
          <label className="management-checkbox"><input type="checkbox" checked={policy.allowlistEnabled} onChange={(event) => update('allowlistEnabled', event.target.checked)} />仅允许指定 IP 登录</label>
          <label className="management-checkbox"><input type="checkbox" checked={policy.blockBrowserLogin} onChange={(event) => update('blockBrowserLogin', event.target.checked)} />禁止直接从网页端登录</label>
          {error && <div className="management-form-error">{error}</div>}
          <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="submit" className="primary" disabled={status === 'loading'}>确定</button></div>
        </form>
      )}
    </DialogShell>
  )
}

export default function AdminManagementPage({ session, onSessionExpired }) {
  const [tab, setTab] = useState('users')
  const [users, setUsers] = useState([])
  const [roles, setRoles] = useState([])
  const [permissionCatalog, setPermissionCatalog] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [formDialog, setFormDialog] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [selectedRoleCode, setSelectedRoleCode] = useState('admin')
  const [permissions, setPermissions] = useState([])
  const [roleSaving, setRoleSaving] = useState(false)
  const [securityOpen, setSecurityOpen] = useState(false)
  const [departments, setDepartments] = useState([])
  const [employees, setEmployees] = useState([])
  const noticeTimer = useRef(null)

  const adminRoles = useMemo(() => roles.filter((role) => role.code !== 'employee'), [roles])
  const selectedRole = useMemo(() => roles.find((role) => role.code === selectedRoleCode), [roles, selectedRoleCode])

  useEffect(() => {
    if (session?.role !== 'super_admin') {
      setStatus('forbidden')
      return undefined
    }
    let cancelled = false
    setStatus('loading')
    setError('')
    Promise.all([fetchAdminUsers(), fetchAdminRoles(), fetchOrganizationTree()])
      .then(([userData, roleData, treeData]) => {
        if (cancelled) return
        setUsers(userData)
        setRoles(roleData.roles)
        setPermissionCatalog(roleData.permissionCatalog)
        setDepartments(flattenDepartmentOptions(treeData))
        setEmployees(flattenEmployeeOptions(treeData))
        setStatus('success')
      })
      .catch((loadError) => {
        if (cancelled) return
        setError(loadError.message || '管理员数据加载失败')
        setStatus('error')
      })
    return () => { cancelled = true }
  }, [reloadKey, session?.role])

  useEffect(() => {
    if (selectedRole) setPermissions(selectedRole.permissions)
  }, [selectedRole])

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  const showNotice = (message) => {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2400)
  }

  const refresh = () => setReloadKey((value) => value + 1)

  if (session?.role !== 'super_admin') {
    return (
      <section className="admin-management-page">
        <div className="admin-permission-empty">
          <ShieldCheck size={30} />
          <strong>仅超级管理员可以管理账号与角色</strong>
          <span>当前账号没有访问此页面的权限。</span>
        </div>
      </section>
    )
  }

  const saveRole = async () => {
    setRoleSaving(true)
    try {
      await updateRolePermissions(selectedRoleCode, permissions)
      showNotice('角色权限已保存')
      refresh()
    } catch (saveError) {
      showNotice(saveError.message || '角色权限保存失败')
    } finally {
      setRoleSaving(false)
    }
  }

  const togglePermission = (key) => {
    setPermissions((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  }

  return (
    <section className="admin-management-page" aria-label="账户管理">
      <header className="admin-page-head">
        <div className="admin-page-title">
          <span className="admin-page-icon"><ShieldCheck size={20} /></span>
          <div><h2>账户与权限</h2><p>管理后台管理员账号、角色和操作权限</p></div>
        </div>
        <button type="button" className="admin-refresh" onClick={refresh} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button>
      </header>

      <div className="admin-page-tabs">
        <button type="button" className={tab === 'users' ? 'is-active' : ''} onClick={() => setTab('users')}><Users size={14} />管理员账号</button>
        <button type="button" className={tab === 'roles' ? 'is-active' : ''} onClick={() => setTab('roles')}><ShieldCheck size={14} />角色权限</button>
        <button type="button" className={tab === 'employees' ? 'is-active' : ''} onClick={() => setTab('employees')}><UserRound size={14} />员工账号</button>
      </div>

      {status === 'error' && <div className="admin-page-error"><span>{error}</span><button type="button" onClick={refresh}>重新加载</button></div>}

      {tab === 'users' ? (
        <div className="admin-users-panel">
          <div className="admin-panel-toolbar">
            <div><strong>{users.length}</strong><span>个管理员账号</span></div>
            <button type="button" className="primary" onClick={() => setFormDialog({ mode: 'create' })}><Plus size={14} />新增管理员</button>
            <button type="button" className="primary" onClick={() => setSecurityOpen(true)}><Settings size={14} />安全配置</button>
          </div>
          <div className="admin-table">
            <div className="admin-table-head"><span>管理员</span><span>登录账号</span><span>授权功能</span><span>管辖部门</span><span>修改密码</span><span>状态</span><span>操作</span></div>
            {status === 'loading' && <div className="admin-table-loading"><LoaderCircle size={18} className="login-spinner" />正在加载管理员账号</div>}
            {status === 'success' && users.map((admin) => (
              <div className="admin-table-row" key={admin.id}>
                <span className="admin-user-cell"><i>{admin.displayName.slice(0, 1)}</i><b>{admin.displayName}</b>{admin.id === session.id && <small>当前登录</small>}</span>
                <span>{admin.username}</span>
                <span><em className={`admin-role ${admin.role}`}>{admin.allMenus ? '全部功能' : `${admin.menuPermissions?.length || 0} 项功能`}</em></span>
                <span title={formatAdminScope(admin, departments)}>{formatAdminScope(admin, departments)}</span>
                <span>{admin.mustChangePassword ? '要求修改' : '不要求修改'}</span>
                <span><em className={`admin-status ${admin.locked ? 'is-disabled' : admin.active ? 'is-active' : 'is-disabled'}`}>{admin.locked ? '锁定' : admin.active ? '启用' : '禁用'}</em></span>
                <span className="admin-row-actions">
                  <button type="button" title="编辑" onClick={() => setFormDialog({ mode: 'edit', admin })}><Pencil size={13} /></button>
                  <button type="button" title="重置密码" onClick={() => setResetTarget(admin)}><KeyRound size={13} /></button>
                  <button type="button" title={admin.active ? '禁用' : '启用'} onClick={async () => {
                    try {
                      await updateAdminUser(admin.id, { active: !admin.active })
                      showNotice(admin.active ? '管理员已禁用' : '管理员已启用')
                      refresh()
                    } catch (toggleError) {
                      showNotice(toggleError.message || '操作失败')
                    }
                  }}><Power size={13} /></button>
                  <button type="button" title={admin.locked ? '解锁' : '锁定'} onClick={async () => { try { await lockAdminUser(admin.id, !admin.locked); showNotice(admin.locked ? '管理员已解锁' : '管理员已锁定'); refresh() } catch (lockError) { showNotice(lockError.message || '操作失败') } }}><Lock size={13} /></button>
                  <button type="button" title="删除" disabled={admin.id === session.id} onClick={() => setDeleteTarget(admin)}><Trash2 size={13} /></button>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'employees' ? (
        <EmployeeAccountsPanel />
      ) : (
        <div className="admin-roles-panel">
          <div className="admin-role-list">
            {adminRoles.map((role) => (
              <button type="button" key={role.code} className={selectedRoleCode === role.code ? 'is-active' : ''} onClick={() => setSelectedRoleCode(role.code)}>
                <span><ShieldCheck size={16} /></span>
                <div><strong>{role.name}</strong><small>{role.description}</small></div>
                {role.code === 'super_admin' && <em>完整权限</em>}
              </button>
            ))}
          </div>
          <div className="admin-permission-panel">
            <div className="admin-permission-head">
              <div><strong>{selectedRole?.name || '角色'}权限</strong><span>{selectedRoleCode === 'super_admin' ? '超级管理员始终拥有全部权限' : '勾选此角色允许执行的管理操作'}</span></div>
              {selectedRoleCode !== 'super_admin' && <button type="button" className="primary" onClick={saveRole} disabled={roleSaving}>{roleSaving ? <LoaderCircle size={14} className="login-spinner" /> : <Check size={14} />}保存权限</button>}
            </div>
            <div className="admin-permission-grid">
              {permissionCatalog.map((permission) => (
                <label key={permission.key} className={selectedRoleCode === 'super_admin' ? 'is-locked' : ''}>
                  <input
                    type="checkbox"
                    checked={selectedRoleCode === 'super_admin' || permissions.includes(permission.key)}
                    disabled={selectedRoleCode === 'super_admin'}
                    onChange={() => togglePermission(permission.key)}
                  />
                  <span><strong>{permission.label}</strong><small>{permission.description}</small></span>
                </label>
              ))}
            </div>
            {selectedRoleCode !== 'super_admin' && (
              <div className="admin-permission-tip"><CheckCircle2 size={14} />权限保存后，该角色下的管理员下一次请求即按新权限执行。</div>
            )}
          </div>
        </div>
      )}

      {formDialog && (
        <AdminFormDialog
          mode={formDialog.mode}
          admin={formDialog.admin}
          roles={adminRoles}
          departments={departments}
          employees={employees}
          onSubmit={async (payload) => {
            if (formDialog.mode === 'create') await createAdminUser(payload)
            else await updateAdminUser(formDialog.admin.id, payload)
            showNotice(formDialog.mode === 'create' ? '管理员已创建' : '管理员资料已更新')
            refresh()
          }}
          onClose={() => setFormDialog(null)}
        />
      )}

      {resetTarget && (
        <ResetPasswordDialog
          admin={resetTarget}
          onSubmit={async (password) => {
            await resetAdminPassword(resetTarget.id, password)
            if (resetTarget.id === session.id) {
              showNotice('密码已修改，请重新登录')
              onSessionExpired?.()
            } else {
              showNotice('管理员密码已重置')
              refresh()
            }
          }}
          onClose={() => setResetTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeleteAdminDialog
          admin={deleteTarget}
          onConfirm={async () => {
            await deleteAdminUser(deleteTarget.id)
            showNotice('管理员已删除')
            refresh()
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {securityOpen && <SecurityPolicyDialog onClose={() => setSecurityOpen(false)} />}
      {notice && <div className="admin-page-toast">{notice}</div>}
    </section>
  )
}
