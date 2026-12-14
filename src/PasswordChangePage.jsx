import { useState } from 'react'
import { KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react'
import { changeOwnPassword } from './api'

export default function PasswordChangePage({ user, onComplete }) {
  const [form, setForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (form.newPassword !== form.confirmPassword) return setError('两次输入的新密码不一致')
    setStatus('loading'); setError('')
    try { await changeOwnPassword(form.oldPassword, form.newPassword); onComplete?.() } catch (submitError) { setError(submitError.message || '修改密码失败'); setStatus('idle') }
  }
  return (
    <main className="forced-password-page"><form className="forced-password-card" onSubmit={submit}><div className="forced-password-icon"><ShieldCheck size={26} /></div><h1>请修改登录密码</h1><p>{user?.displayName || user?.username}，当前密码需要更新后才能继续使用系统。</p><label><span>当前密码</span><div className="management-input"><KeyRound size={15} /><input type="password" value={form.oldPassword} onChange={(event) => update('oldPassword', event.target.value)} autoFocus /></div></label><label><span>新密码</span><div className="management-input"><KeyRound size={15} /><input type="password" value={form.newPassword} onChange={(event) => update('newPassword', event.target.value)} /></div></label><label><span>确认新密码</span><div className="management-input"><KeyRound size={15} /><input type="password" value={form.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} /></div></label>{error && <div className="management-form-error">{error}</div>}<button type="submit" disabled={status === 'loading' || !form.oldPassword || form.newPassword.length < 8 || !form.confirmPassword}>{status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}修改密码并重新登录</button></form></main>
  )
}