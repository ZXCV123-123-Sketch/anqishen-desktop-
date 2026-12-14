import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, Copy, Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw, Search, ShieldCheck, UserRound } from 'lucide-react'
import { fetchPasswordResetEmployees, fetchPasswordResetLogs, resetEmployeePasswordFromToolbox } from './api'
import { DialogShell } from './ManagementDialogs'
import './application-control.css'
import './password-reset.css'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const generatePassword = () => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const special = '!@#$%&*'
  const all = upper + lower + digits + special
  const randomIndex = (length) => {
    const value = new Uint32Array(1)
    crypto.getRandomValues(value)
    return value[0] % length
  }
  const chars = [upper[randomIndex(upper.length)], lower[randomIndex(lower.length)], digits[randomIndex(digits.length)], special[randomIndex(special.length)]]
  while (chars.length < 14) chars.push(all[randomIndex(all.length)])
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1)
    ;[chars[index], chars[swap]] = [chars[swap], chars[index]]
  }
  return chars.join('')
}

function ResetPasswordDialog({ employee, onClose, onReset }) {
  const [mode, setMode] = useState('auto')
  const [password, setPassword] = useState(() => generatePassword())
  const [visible, setVisible] = useState(true)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const submit = async () => {
    if (!password || password.length < 8) return setError('临时密码至少需要 8 个字符')
    setStatus('loading')
    setError('')
    try {
      await onReset(password)
    } catch (resetError) {
      setError(resetError.message || '密码重置失败')
      setStatus('idle')
    }
  }
  const switchMode = (nextMode) => {
    setMode(nextMode)
    setError('')
    setPassword(nextMode === 'auto' ? generatePassword() : '')
  }
  return (
    <DialogShell title="重置员工密码" description={`为「${employee.displayName}」生成临时登录密码`} onClose={onClose} className="password-reset-dialog">
      <div className="password-reset-form">
        <div className="password-reset-employee"><span>{(employee.displayName || '员').slice(0, 1)}</span><div><strong>{employee.displayName}</strong><small>@{employee.username} · {employee.departmentName}</small></div></div>
        <div className="password-reset-mode"><button type="button" className={mode === 'auto' ? 'is-active' : ''} onClick={() => switchMode('auto')}>自动生成安全密码</button><button type="button" className={mode === 'custom' ? 'is-active' : ''} onClick={() => switchMode('custom')}>手动设置密码</button></div>
        <label className="password-reset-input"><span>临时密码</span><div><KeyRound size={15} /><input type={visible ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 位，包含大小写字母、数字和特殊字符" readOnly={mode === 'auto'} /><button type="button" title={visible ? '隐藏密码' : '显示密码'} onClick={() => setVisible((current) => !current)}>{visible ? <EyeOff size={14} /> : <Eye size={14} />}</button></div></label>
        {mode === 'auto' && <button type="button" className="password-regenerate" onClick={() => setPassword(generatePassword())}><RefreshCw size={13} />重新生成</button>}
        <div className="password-reset-policy"><ShieldCheck size={16} /><div><strong>强制修改密码</strong><span>员工使用临时密码登录后，必须立即设置自己的新密码；原有登录会话会全部失效。</span></div></div>
        {error && <div className="password-reset-error"><AlertTriangle size={14} />{error}</div>}
      </div>
      <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" onClick={submit} disabled={status === 'loading' || !password}>{status === 'loading' ? <LoaderCircle size={14} className="login-spinner" /> : <KeyRound size={14} />}{status === 'loading' ? '正在重置' : '确认重置'}</button></div>
    </DialogShell>
  )
}

export default function PasswordResetPage({ selectedNode = null }) {
  const [employees, setEmployees] = useState([])
  const [logs, setLogs] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [resetTarget, setResetTarget] = useState(null)
  const [result, setResult] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [showResultPassword, setShowResultPassword] = useState(true)

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    Promise.all([fetchPasswordResetEmployees(), fetchPasswordResetLogs()]).then(([rows, history]) => {
      if (cancelled) return
      setEmployees(rows)
      setLogs(history)
      if (selectedNode?.kind === 'account') {
        const current = rows.find((employee) => employee.id === selectedNode.id)
        if (current) setResetTarget(current)
      }
      setStatus('success')
    }).catch((loadError) => {
      if (cancelled) return
      setError(loadError.message || '密码重置数据加载失败')
      setStatus('error')
    })
    return () => { cancelled = true }
  }, [reloadKey, selectedNode?.id, selectedNode?.kind])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return employees
    return employees.filter((employee) => [employee.displayName, employee.username, employee.employeeNo, employee.departmentName].some((value) => String(value || '').toLowerCase().includes(keyword)))
  }, [employees, query])

  const todayKey = new Date().toISOString().slice(0, 10)
  const todayResets = logs.filter((log) => String(log.createdAt).slice(0, 10) === todayKey).length
  const forcedCount = employees.filter((employee) => employee.mustChangePassword).length
  const activeCount = employees.filter((employee) => employee.active).length

  const resetPassword = async (password) => {
    if (!resetTarget) return
    await resetEmployeePasswordFromToolbox(resetTarget.id, password)
    const completedEmployee = resetTarget
    setResetTarget(null)
    setResult({ employee: completedEmployee, password })
    setReloadKey((value) => value + 1)
  }

  const copyPassword = async () => {
    if (!result?.password) return
    try { await navigator.clipboard.writeText(result.password) } catch {}
  }

  return (
    <section className="application-control-page password-reset-page">
      <header className="app-control-head">
        <div><span><KeyRound size={19} /></span><div><h2>密码重置</h2><p>为员工账号生成临时密码，并强制员工下次登录时修改</p></div></div>
        <button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button>
      </header>
      <div className="app-control-stats password-reset-stats">
        <article><span className="is-blue"><UserRound size={17} /></span><div><small>员工账号</small><b>{employees.length}</b></div></article>
        <article><span className="is-green"><CheckCircle2 size={17} /></span><div><small>正常账号</small><b>{activeCount}</b></div></article>
        <article><span className="is-cyan"><KeyRound size={17} /></span><div><small>今日重置</small><b>{todayResets}</b></div></article>
        <article><span className="is-red"><ShieldCheck size={17} /></span><div><small>待修改密码</small><b>{forcedCount}</b></div></article>
      </div>
      <div className="password-reset-layout">
        <div className="password-reset-main">
          <div className="password-reset-filters"><label><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索员工姓名、账号、编号或部门" /></label><em>{filtered.length} 个账号</em></div>
          <div className="password-reset-table">
            <div className="password-reset-row is-head"><span>员工</span><span>登录账号</span><span>所属部门</span><span>账号状态</span><span>最近重置</span><span>操作</span></div>
            <div className="password-reset-body">
              {status === 'loading' ? <div className="password-reset-state"><LoaderCircle size={24} className="login-spinner" /><strong>正在加载员工账号...</strong></div> : status === 'error' ? <div className="password-reset-state is-error"><strong>{error}</strong></div> : filtered.length === 0 ? <div className="password-reset-state"><UserRound size={25} /><strong>没有匹配的员工账号</strong></div> : filtered.map((employee) => {
                const latest = logs.find((log) => log.employeeId === employee.id)
                return <div className="password-reset-row" key={employee.id}><span className="password-reset-employee-cell"><i>{(employee.displayName || '员').slice(0, 1)}</i><b>{employee.displayName}</b></span><span>{employee.username}</span><span>{employee.departmentName}</span><span><em className={employee.active ? 'is-active' : 'is-disabled'}>{employee.active ? '正常' : '停用'}</em>{employee.mustChangePassword && <small>待修改密码</small>}</span><span>{latest ? formatTime(latest.createdAt) : '—'}</span><span><button type="button" onClick={() => setResetTarget(employee)}><KeyRound size={13} />重置密码</button></span></div>
              })}
            </div>
          </div>
        </div>
        <aside className="password-reset-history"><header><Clock3 size={15} /><div><strong>最近重置记录</strong><span>管理员为员工重置密码的操作留痕</span></div></header><div>{logs.length === 0 ? <div className="password-reset-history-empty">暂无重置记录</div> : logs.slice(0, 20).map((log) => <article key={log.id}><span>{(log.employeeName || '员').slice(0, 1)}</span><div><b>{log.employeeName}</b><small>{log.departmentName} · 操作人 {log.operatorName}</small><time>{formatTime(log.createdAt)}</time></div></article>)}</div></aside>
      </div>
      {resetTarget && <ResetPasswordDialog employee={resetTarget} onClose={() => setResetTarget(null)} onReset={resetPassword} />}
      {result && <DialogShell title="密码重置成功" description={`「${result.employee.displayName}」的临时密码已生成`} onClose={() => setResult(null)} className="password-result-dialog"><div className="password-result"><div className="password-result-success"><CheckCircle2 size={28} /><strong>员工原会话已失效</strong><span>员工下次登录必须修改此临时密码。</span></div><label><span>临时密码</span><div><code>{showResultPassword ? result.password : '••••••••••••'}</code><button type="button" onClick={() => setShowResultPassword((current) => !current)}>{showResultPassword ? <EyeOff size={14} /> : <Eye size={14} />}</button><button type="button" onClick={copyPassword}><Copy size={14} />复制</button></div></label><p><AlertTriangle size={14} />关闭窗口后将不再显示完整密码，请现在复制并通过安全方式告知员工。</p></div><div className="management-form-actions"><button type="button" className="primary" onClick={() => setResult(null)}>我已保存</button></div></DialogShell>}
    </section>
  )
}
