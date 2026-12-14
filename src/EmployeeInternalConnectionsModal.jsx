import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Database, ExternalLink, FolderOpen, Globe2, LoaderCircle, Network, Search, Server, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { fetchPortalInternalConnections } from './api'
import { copyText } from './clipboard'
import { toWebsiteUrl } from './websiteUtils'
import './employee-website-library.css'
import './employee-internal-connections.css'

const RESOURCE_TYPES = {
  web: { label: '内网系统', icon: Globe2, tone: 'web' },
  share: { label: '共享目录', icon: FolderOpen, tone: 'share' },
  remote: { label: '远程桌面', icon: Network, tone: 'remote' },
  database: { label: '数据库', icon: Database, tone: 'database' },
  other: { label: '其他资源', icon: Server, tone: 'other' },
}

export default function EmployeeInternalConnectionsModal({ open, onClose }) {
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [keyword, setKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setStatus('loading')
    setError('')
    fetchPortalInternalConnections().then((result) => {
      if (cancelled) return
      setItems(result.items || [])
      setStatus('success')
    }).catch((loadError) => {
      if (cancelled) return
      setError(loadError.message || '内部互联区加载失败')
      setStatus('error')
    })
    return () => { cancelled = true }
  }, [open])
  const visible = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.resourceType !== typeFilter) return false
      return !query || [item.name, item.address, item.note].join(' ').toLowerCase().includes(query)
    })
  }, [items, keyword, typeFilter])
  const copyAddress = async (item) => {
    const copied = await copyText(item.address)
    setNotice(copied ? `已复制「${item.name}」的资源地址` : '复制失败，请手动选择资源地址')
    if (copied) window.setTimeout(() => setNotice(''), 2200)
  }
  if (!open) return null
  return (
    <div className="employee-website-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="employee-website-modal employee-internal-modal" role="dialog" aria-modal="true" aria-labelledby="employee-internal-title">
        <header><div><span><Network size={19} /></span><div><strong id="employee-internal-title">内部互联区</strong><small>这里展示管理员分配给你的内部系统和资源入口</small></div></div><button type="button" onClick={onClose} aria-label="关闭内部互联区"><X size={17} /></button></header>
        <div className="employee-website-summary"><div><span>可见资源</span><b>{items.length} 条</b></div><em>网页资源可直接打开，其他地址可复制使用</em></div>
        <div className="employee-internal-toolbar"><label><Search size={13} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索资源名称或地址" /></label><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">全部类型</option>{Object.entries(RESOURCE_TYPES).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select></div>
        {notice && <div className="employee-website-notice"><CheckCircle2 size={13} />{notice}</div>}
        <div className="employee-website-list">
          {status === 'loading' ? <div className="employee-website-state"><LoaderCircle size={25} className="login-spinner" /><strong>正在加载内部资源...</strong></div> : status === 'error' ? <div className="employee-website-state is-error"><TriangleAlert size={24} /><strong>{error}</strong></div> : visible.length === 0 ? <div className="employee-website-state"><Network size={28} /><strong>{items.length ? '没有匹配的内部资源' : '暂无可查看的内部资源'}</strong><span>{items.length ? '请调整搜索条件或资源类型' : '管理员分配资源后会显示在这里'}</span></div> : visible.map((item) => { const meta = RESOURCE_TYPES[item.resourceType] || RESOURCE_TYPES.other; const Icon = meta.icon; return <article className={`employee-website-card employee-internal-card is-${meta.tone}`} key={item.id}><div className="employee-website-card-head"><span><Icon size={17} /></span><div><strong>{item.name}</strong><small>{meta.label}</small></div><em>{item.enabled ? '可访问' : '已停用'}</em></div><div className="employee-internal-address"><span>{item.address}</span></div>{item.note && <p>{item.note}</p>}<div className="employee-website-actions">{item.resourceType === 'web' && <a href={toWebsiteUrl(item.address)} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} />打开网址</a>}<button type="button" onClick={() => copyAddress(item)}><Copy size={13} />复制资源地址</button></div></article> })}</div>
        <footer><span><ShieldCheck size={12} />只展示分配给你的内部资源</span><button type="button" onClick={onClose}>关闭</button></footer>
      </section>
    </div>
  )
}