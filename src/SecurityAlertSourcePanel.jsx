import { useState } from 'react'
import { Database, LoaderCircle, ShieldAlert } from 'lucide-react'
import { fetchSecurityAlertSource } from './api'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function SecurityAlertSourcePanel({ alertId }) {
  const [metadata, setMetadata] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try { setMetadata(await fetchSecurityAlertSource(alertId)) } catch (loadError) { setError(loadError.message || '审计元数据加载失败') } finally { setLoading(false) }
  }

  return (
    <div className="security-alert-source-panel">
      <div className="security-alert-source-head"><div><strong>原始审计元数据</strong><small>只展示元数据，不展示窗口原文、文件内容或聊天内容</small></div><button type="button" className="secondary" onClick={load} disabled={loading}>{loading ? <LoaderCircle size={13} className="login-spinner" /> : <Database size={13} />}查看审计元数据</button></div>
      {error && <div className="security-alert-source-error"><ShieldAlert size={13} />{error}</div>}
      {metadata && metadata.evidenceType === 'activity' && <div className="security-alert-source-meta-grid"><div><small>应用名称</small><b>{metadata.appName || '—'}</b></div><div><small>进程名称</small><b>{metadata.processName || '—'}</b></div><div><small>应用分类</small><b>{metadata.category || '—'}</b></div><div><small>开始时间</small><b>{formatTime(metadata.occurredAt)}</b></div><div><small>结束时间</small><b>{formatTime(metadata.endedAt)}</b></div><div><small>持续 / 空闲</small><b>{metadata.durationSeconds || 0} 秒 / {metadata.idleSeconds || 0} 秒</b></div><div><small>是否活跃</small><b>{metadata.active ? '活跃' : '空闲'}</b></div></div>}
      {metadata && metadata.evidenceType === 'policy' && <div className="security-alert-source-meta-grid"><div><small>规则类型</small><b>{metadata.ruleType || '—'}</b></div><div><small>事件类型</small><b>{metadata.eventType || '—'}</b></div><div><small>动作</small><b>{metadata.action || '—'}</b></div><div><small>目标类型</small><b>{metadata.targetKind || '—'}</b></div><div><small>文件扩展名</small><b>{metadata.fileExtension || '—'}</b></div><div><small>发生时间</small><b>{formatTime(metadata.occurredAt)}</b></div><div><small>详情字段数</small><b>{metadata.detailKeys?.length || 0} 个</b></div></div>}
    </div>
  )
}
