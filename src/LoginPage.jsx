import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Monitor,
  Server,
  ShieldCheck,
  UserRound,
  Users,
  Wifi,
} from 'lucide-react'
import { fetchLoginCaptcha } from './auth'
import { fetchPublicSystemConfig } from './api'

export default function LoginPage({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [captcha, setCaptcha] = useState(null)
  const [captchaAnswer, setCaptchaAnswer] = useState('')
  const [brand, setBrand] = useState({ companyName: '深圳市恪尽职守科技有限公司', systemName: '安企神', loginSubtitle: '企业终端安全管理平台', loginNotice: '', supportEmail: '', supportPhone: '' })

  useEffect(() => {
    let active = true
    fetchPublicSystemConfig().then((config) => {
      if (!active) return
      setBrand((current) => ({ ...current, ...config }))
      document.title = `${config.systemName || '安企神'} · 登录`
    }).catch(() => {})
    return () => { active = false }
  }, [])

  const refreshCaptcha = async () => {
    try {
      const challenge = await fetchLoginCaptcha()
      setCaptcha(challenge)
      setCaptchaAnswer('')
    } catch (captchaError) {
      setError(captchaError.message || '验证码加载失败')
    }
  }


  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!username.trim() || !password) {
      setError('请输入登录账号和密码')
      return
    }
    if (captcha && !captchaAnswer.trim()) {
      setError('请输入验证码')
      return
    }
    setLoading(true)
    try {
      await onLogin({
        username,
        password,
        remember,
        captchaId: captcha?.id || '',
        captchaAnswer: captchaAnswer.trim(),
      })
    } catch (loginError) {
      setError(loginError.message || '登录失败，请稍后重试')
      if (loginError.code === 'CAPTCHA_REQUIRED' || loginError.code === 'CAPTCHA_INVALID') {
        await refreshCaptcha()
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-screen">
      <section className="login-visual" aria-label="产品介绍">
        <div className="login-grid" aria-hidden="true" />
        <div className="login-brand">
          <span className="login-brand-mark"><ShieldCheck size={23} /></span>
          <span>
            <strong>{brand.systemName || '安企神'}</strong>
            <small>{brand.loginSubtitle || '企业终端安全管理平台'}</small>
          </span>
        </div>

        <div className="login-visual-copy">
          <span className="login-eyebrow">ENDPOINT SECURITY CONSOLE</span>
          <h1>让每一台终端<br />可见、可控、可审计</h1>
          <p>统一管理企业终端资产、安全策略与行为审计，为远程办公建立清晰可靠的安全边界。</p>
          <div className="login-feature-row">
            <span><Monitor size={15} />终端资产</span>
            <span><ShieldCheck size={15} />安全策略</span>
            <span><Activity size={15} />行为审计</span>
          </div>
        </div>

        <div className="security-diagram" aria-hidden="true">
          <div className="diagram-ring ring-one" />
          <div className="diagram-ring ring-two" />
          <div className="diagram-ring ring-three" />
          <div className="diagram-core"><ShieldCheck size={30} /></div>
          <div className="diagram-node node-a"><Monitor size={17} /></div>
          <div className="diagram-node node-b"><Users size={17} /></div>
          <div className="diagram-node node-c"><Server size={17} /></div>
          <div className="diagram-node node-d"><Wifi size={17} /></div>
          <span className="diagram-line line-a" />
          <span className="diagram-line line-b" />
          <span className="diagram-line line-c" />
          <span className="diagram-line line-d" />
        </div>

        <div className="login-visual-footer">
          <span><i className="status-light" />控制台服务运行正常</span>
          <span>数据加密传输 · 操作全程留痕</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-head">
            <span className="login-mobile-mark"><ShieldCheck size={22} /></span>
            <span className="login-card-kicker">统一身份入口</span>
            <h2>登录{brand.systemName || '安企神'}平台</h2>
            <p>{brand.loginNotice || '管理员和员工使用各自账号登录'}</p>
          </div>

          <form onSubmit={submit} className="login-form" noValidate>
            <label className="login-field">
              <span>登录账号</span>
              <div className={`login-input ${error && !username.trim() ? 'has-error' : ''}`}>
                <UserRound size={17} />
                <input
                  value={username}
                  onChange={(event) => { setUsername(event.target.value); setError('') }}
                  placeholder="请输入登录账号"
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </label>

            <label className="login-field">
              <span>登录密码</span>
              <div className={`login-input ${error && !password ? 'has-error' : ''}`}>
                <LockKeyhole size={17} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError('') }}
                  placeholder="请输入登录密码"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {captcha && (
              <div className="login-captcha">
                <label className="login-captcha-question">
                  <span>安全验证码</span>
                  <div>
                    <b>{captcha.question}</b>
                    <button type="button" onClick={refreshCaptcha}>换一题</button>
                  </div>
                </label>
                <label className="login-field">
                  <span>验证码答案</span>
                  <div className="login-input">
                    <ShieldCheck size={17} />
                    <input
                      value={captchaAnswer}
                      onChange={(event) => { setCaptchaAnswer(event.target.value); setError('') }}
                      placeholder="请输入计算结果"
                      inputMode="numeric"
                    />
                  </div>
                </label>
              </div>
            )}

            <div className="login-options">
              <label className="remember-option">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                <span className="custom-check">{remember && <Check size={11} />}</span>
                <span>8 小时内保持登录</span>
              </label>
              <button
                type="button"
                className="forgot-button"
                onClick={() => { setNotice('请联系系统超级管理员重置密码'); setError('') }}
              >
                忘记密码？
              </button>
            </div>

            <div className="login-feedback" aria-live="polite">
              {error && <span className="login-error"><CircleAlert size={14} />{error}</span>}
              {notice && !error && <span className="login-notice"><Check size={14} />{notice}</span>}
            </div>

            <button type="submit" className="login-submit" disabled={loading}>
              {loading ? <LoaderCircle className="login-spinner" size={18} /> : <KeyRound size={17} />}
              <span>{loading ? '正在验证身份...' : '登录'}</span>
              {!loading && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="login-card-footer">
            <span><LockKeyhole size={12} />{brand.companyName || '仅限授权账号访问'}</span>
            <span>{brand.supportEmail || '登录行为将被记录'}</span>
          </div>
        </div>
      </section>
    </main>
  )
}
