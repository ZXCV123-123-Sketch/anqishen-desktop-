import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clipboard, Copy, Download, KeyRound, Laptop, LoaderCircle, Network, RefreshCw, Server, ShieldAlert, Terminal, Users } from 'lucide-react'
import { createLanInstallation, fetchLanInstallation } from './api'
import './application-control.css'
import './lan-install.css'

const PLATFORM_LABELS = { 'windows-amd64': 'Windows 64 位', 'darwin-amd64': 'macOS Intel', 'darwin-arm64': 'macOS Apple Silicon' }
const STATUS_LABELS = { pending: '等待安装', used: '已激活', expired: '已过期', revoked: '已吊销' }
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const formatBytes = (value) => Number(value || 0) < 1024 * 1024 ? `${(Number(value || 0) / 1024).toFixed(1)} KB` : `${(Number(value || 0) / 1024 / 1024).toFixed(1)} MB`

export default function LanInstallPage() {
  const [data, setData] = useState({ packages: [], departments: [], enrollments: [], serverAddresses: [], license: null })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [result, setResult] = useState(null)
  const [form, setForm] = useState({ departmentId: '', platform: 'windows-amd64', serverUrl: '', expiresInMinutes: 60 })
  const [reloadKey, setReloadKey] = useState(0)

  const load = async () => {
    setStatus('loading')
    setError('')
    try {
      const resultData = await fetchLanInstallation()
      setData(resultData)
      const firstAddress = resultData.serverAddresses?.[0] || ''
      setForm((current) => ({
        ...current,
        departmentId: resultData.departments.some((item) => item.id === current.departmentId) ? current.departmentId : resultData.departments[0]?.id || '',
        platform: resultData.packages.some((item) => item.platform === current.platform) ? current.platform : resultData.packages[0]?.platform || 'windows-amd64',
        serverUrl: current.serverUrl || firstAddress,
      }))
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '局域网安装信息加载失败')
      setStatus('error')
    }
  }

  useEffect(() => { load() }, [reloadKey])
  const selectedPackage = useMemo(() => data.packages.find((item) => item.platform === form.platform), [data.packages, form.platform])
  const updateField = (key, value) => { setForm((current) => ({ ...current, [key]: value })); setError('') }

  const generate = async () => {
    let host = ''
    try { host = new URL(form.serverUrl).hostname } catch { host = '' }
    if (/^(127\.|169\.254\.|192\.168\.137\.)/.test(host)) {
      setError('这个地址是虚拟网卡或热点地址，其他电脑可能连不上。请使用真实局域网 IP，例如 http://192.168.2.163:8787')
      return
    }
    setCreating(true)
    setError('')
    try {
      const generated = await createLanInstallation(form)
      setResult(generated)
      setNotice('安装令牌和安装脚本已生成')
      await load()
      window.setTimeout(() => setNotice(''), 2600)
    } catch (createError) {
      setError(createError.message || '局域网安装令牌生成失败')
    } finally {
      setCreating(false)
    }
  }

  const copy = async (text, message) => {
    if (!text) return
    try { await navigator.clipboard.writeText(text) } catch { const input = document.createElement('textarea'); input.value = text; document.body.appendChild(input); input.select(); document.execCommand('copy'); input.remove() }
    setNotice(message)
    window.setTimeout(() => setNotice(''), 1800)
  }

  const downloadScript = () => {
    if (!result?.script) return
    const extension = result.platform === 'windows-amd64' ? 'cmd' : 'sh'
    const blob = new Blob([result.script], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `install-anqishen-agent-${result.platform}.${extension}`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="application-control-page lan-install-page">
      <header className="app-control-head"><div><span><Network size={19} /></span><div><h2>局域网安装</h2><p>一键生成安装脚本，员工电脑双击即可完成接入</p></div></div><div className="lan-install-head-actions"><button type="button" className="secondary" onClick={() => setReloadKey((value) => value + 1)} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button></div></header>
      {notice && <div className="lan-install-notice"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="lan-install-error"><ShieldAlert size={14} />{error}</div>}
      {status === 'loading' ? <div className="lan-install-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载安装包和部门信息...</strong></div> : status === 'error' ? <div className="lan-install-state is-error"><ShieldAlert size={25} /><strong>{error}</strong><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button></div> : <>
        <div className="lan-install-layout">
          <div className="lan-install-main">
            <section className="lan-install-card">
              <header><span><Laptop size={16} /></span><div><strong>生成安装配置</strong><small>选择部门、系统平台和管理端局域网地址</small></div></header>
              <div className="lan-install-form">
                <label><span><Users size={12} />安装到部门</span><select value={form.departmentId} onChange={(event) => updateField('departmentId', event.target.value)}>{data.departments.length === 0 ? <option value="">暂无可选部门</option> : data.departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}</select></label>
                <label><span>操作系统平台</span><select value={form.platform} onChange={(event) => updateField('platform', event.target.value)}>{data.packages.map((item) => <option value={item.platform} key={item.platform}>{PLATFORM_LABELS[item.platform]} · v{item.version}</option>)}</select></label>
                <label className="is-wide"><span><Server size={12} />管理端局域网地址</span><input list="lan-server-addresses" value={form.serverUrl} onChange={(event) => updateField('serverUrl', event.target.value)} placeholder="例如：http://192.168.1.20:8787" /><datalist id="lan-server-addresses">{data.serverAddresses.map((address) => <option value={address} key={address} />)}</datalist><small>员工电脑必须能够访问该地址。建议使用当前电脑的局域网 IPv4 地址。</small></label>
                <label><span>令牌有效期（分钟）</span><input type="number" min="5" max="1440" value={form.expiresInMinutes} onChange={(event) => updateField('expiresInMinutes', Number(event.target.value))} /></label>
                <div className="lan-install-package-summary"><span>安装包</span><b>{selectedPackage ? `v${selectedPackage.version} · ${formatBytes(selectedPackage.size)}` : '未生成'}</b><small>{selectedPackage?.filename || '请先生成对应平台安装包'}</small></div>
              </div>
              {data.license && (data.license.status === 'expired' || data.license.status === 'limit') && <div className="lan-install-warning"><ShieldAlert size={14} /><span>{data.license.status === 'expired' ? '系统授权已过期，新 Agent 无法接入。' : `授权席位已用完（${data.license.usage.used}/${data.license.license.maxDevices}）。`}</span></div>}
              <footer><span>脚本已内置令牌和管理端地址，双击即可，不需要手动输入任何内容。</span><button type="button" onClick={generate} disabled={creating || !form.departmentId || !selectedPackage || (data.license && ['expired', 'limit'].includes(data.license.status))}>{creating ? <LoaderCircle size={14} className="login-spinner" /> : <KeyRound size={14} />}{creating ? '正在生成' : '生成安装令牌'}</button></footer>
            </section>
            {result && <section className="lan-install-result"><header><span><Terminal size={16} /></span><div><strong>安装配置已生成</strong><small>{PLATFORM_LABELS[result.platform]} · 到期时间 {formatDate(result.expiresAt)}</small></div><em>v{result.package.version}</em></header><div className="lan-install-result-token"><label><span>一次性接入令牌</span><div><input readOnly value={result.enrollmentToken} /><button type="button" onClick={() => copy(result.enrollmentToken, '接入令牌已复制')}><Copy size={13} />复制</button></div></label><div><span>管理端地址</span><b>{result.serverUrl}</b></div></div><div className="lan-install-script"><header><span>一键安装脚本</span><div><button type="button" onClick={() => copy(result.script, '安装脚本已复制')}><Clipboard size={12} />复制脚本</button><button type="button" onClick={downloadScript}><Download size={12} />下载一键脚本</button></div></header><pre>{result.script}</pre></div><div className="lan-install-steps"><span>1. 下载一键安装脚本</span><span>2. 双击脚本，同意管理员权限（无需输入任何内容）</span><span>3. 等待自动校验、安装并启动 Agent</span><span>如被 Windows 拦截：右键文件 → 属性 → 勾选“解除锁定”，或点击“仍要运行”</span></div></section>}
            <section className="lan-install-card"><header><span><Clipboard size={16} /></span><div><strong>最近安装令牌</strong><small>查看令牌状态、所属部门和有效期</small></div><em>{data.enrollments.length} 条</em></header><div className="lan-install-enrollment-table"><header><span>部门</span><span>状态</span><span>生成时间</span><span>到期时间</span><span>激活时间</span></header>{data.enrollments.length === 0 ? <div className="lan-install-empty"><KeyRound size={23} /><strong>还没有安装令牌</strong></div> : data.enrollments.map((item) => <div key={item.id}><span>{item.departmentName}</span><span><em className={`is-${item.status}`}>{STATUS_LABELS[item.status] || item.status}</em></span><span>{formatDate(item.createdAt)}</span><span>{formatDate(item.expiresAt)}</span><span>{formatDate(item.usedAt)}</span></div>)}</div></section>
          </div>
          <aside className="lan-install-guide"><span>DEPLOYMENT GUIDE</span><div className="lan-install-guide-icon"><Network size={28} /></div><h3>局域网批量安装</h3><p>先生成部门安装令牌，再把脚本发给员工电脑。脚本会自动请求管理员权限、下载并校验最新版 Agent，完成注册并以系统服务方式启动。</p><div><span><b>1</b>确认员工电脑能访问管理端 IP 和 8787 端口</span><span><b>2</b>选择部门与对应操作系统安装包</span><span><b>3</b>下载脚本后双击运行，按提示同意管理员权限</span><span><b>4</b>在 Agent 接入管理中确认终端上线</span></div><em><ShieldAlert size={13} />令牌默认 60 分钟后失效，不能重复用于多台电脑。</em></aside>
        </div>
      </>}
    </section>
  )
}