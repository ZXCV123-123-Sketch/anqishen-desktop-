import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock3, LoaderCircle, LockKeyhole, MessageSquare, Power, RotateCcw, UnlockKeyhole } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import { DialogShell } from './ManagementDialogs'

const COMMAND_META = {
  shutdown: {
    label: '关机',
    title: '下发关机指令',
    description: '客户端将在收到指令后延迟 5 秒关机。',
    Icon: Power,
    danger: true,
  },
  restart: {
    label: '重启',
    title: '下发重启指令',
    description: '客户端将在收到指令后延迟 5 秒重启。',
    Icon: RotateCcw,
    danger: true,
  },
  lock: {
    label: '锁定计算机',
    title: '锁定计算机',
    description: '客户端将立即锁定员工当前登录的桌面会话。',
    Icon: LockKeyhole,
    danger: false,
  },
  unlock: {
    label: '解锁计算机',
    title: '解锁计算机',
    description: '受系统安全机制限制，当前版本暂不支持远程绕过登录界面解锁。',
    Icon: UnlockKeyhole,
    danger: false,
  },
  notify: {
    label: '提醒消息',
    title: '发送提醒消息',
    description: '提醒内容会显示在员工当前登录的桌面。',
    Icon: MessageSquare,
    danger: false,
  },
}

const STATUS_META = {
  pending: { label: '等待客户端领取', tone: 'waiting', Icon: Clock3 },
  delivered: { label: '客户端正在执行', tone: 'waiting', Icon: LoaderCircle },
  succeeded: { label: '执行成功', tone: 'success', Icon: CheckCircle2 },
  failed: { label: '执行失败', tone: 'error', Icon: AlertTriangle },
  expired: { label: '指令已过期', tone: 'error', Icon: AlertTriangle },
}

export default function AgentCommandDialog({ device, type, onClose }) {
  const meta = COMMAND_META[type]
  const [command, setCommand] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const Icon = meta.Icon
  const status = command ? STATUS_META[command.status] || STATUS_META.pending : null

  useEffect(() => {
    if (!command || ['succeeded', 'failed', 'expired'].includes(command.status)) return undefined
    let active = true
    const poll = async () => {
      try {
        const commands = await fetchDeviceCommands(device.id, 20)
        if (!active) return
        const current = commands.find((item) => item.id === command.id)
        if (current) setCommand(current)
      } catch {}
    }
    poll()
    const timer = window.setInterval(poll, 1800)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [command?.id, command?.status, device.id])

  const submit = async () => {
    setSubmitting(true)
    setError('')
    try {
      const created = await createDeviceCommand(device.id, type, type === 'notify' ? { title: '安企神管理端提醒', message: message.trim() } : {})
      setCommand(created)
    } catch (submitError) {
      setError(submitError.message || '指令下发失败')
    } finally {
      setSubmitting(false)
    }
  }

  const finished = command && ['succeeded', 'failed', 'expired'].includes(command.status)

  return (
    <DialogShell className="agent-command-dialog" title={meta.title} description="远程指令将在 2 分钟内有效" onClose={onClose}>
      <div className="agent-command-content">
        <div className={`agent-command-icon${meta.danger ? ' is-danger' : ''}`}><Icon size={25} /></div>
        <div className="agent-command-target">
          <strong>{device.name}</strong>
          <span>{device.ip || 'IP 地址暂未采集'} · {device.os || '操作系统未知'}</span>
        </div>

        {!command && (
          <>
            <p className="agent-command-description">{meta.description}</p>
            {type === 'notify' && <label className="agent-notify-input"><span>提醒内容</span><textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={4} placeholder="请输入要发送给员工的提醒内容" autoFocus /></label>}
            <div className="agent-command-warning"><AlertTriangle size={15} /><span>请确认目标客户端无误。关机、重启可能中断用户正在进行的工作。</span></div>
          </>
        )}

        {status && (
          <div className={`agent-command-status is-${status.tone}`}>
            <status.Icon size={20} className={command.status === 'delivered' ? 'login-spinner' : ''} />
            <div>
              <strong>{status.label}</strong>
              <span>{command.status === 'failed' ? (command.errorMessage || '客户端未返回具体失败原因') : command.status === 'succeeded' ? '客户端已完成指令并回传结果。' : command.status === 'expired' ? '客户端未在有效期内领取指令。' : '请保持客户端在线，系统会自动刷新状态。'}</span>
            </div>
          </div>
        )}

        {error && <div className="management-form-error">{error}</div>}

        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>{finished ? '关闭' : '取消'}</button>
          {!command && <button type="button" className={meta.danger ? 'danger' : 'primary'} disabled={submitting || (type === 'notify' && !message.trim())} onClick={submit}>{submitting && <LoaderCircle size={14} className="login-spinner" />}{submitting ? '下发中' : '确认下发'}</button>}
        </div>
      </div>
    </DialogShell>
  )
}