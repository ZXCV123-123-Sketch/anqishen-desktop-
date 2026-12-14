import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, ArrowUpCircle, Ban, Building2, CheckCircle2, Clock3, Eye, KeyRound, ListChecks, LoaderCircle,
  LockKeyhole, MessageSquare, Monitor, Plus, Power, RefreshCw, RotateCcw, Search,
  ShieldCheck, ShieldOff, UnlockKeyhole, UserRound, Wifi, WifiOff,
} from 'lucide-react'
import { fetchAgentManagement, fetchOrganizationTree, revokeAgentEnrollmentToken, revokeManagedAgent, rotateManagedAgentToken, upgradeManagedAgent } from './api'
import { AgentEnrollDialog, DialogShell } from './ManagementDialogs'
import OsLogo from './OsLogo'
import './agent-management.css'

const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN') : '—'
const flattenDepartments = (nodes, output = []) => {
  nodes.forEach((node) => {
    if (node.kind === 'department') {
      output.push({ id: node.id, name: node.name })
      flattenDepartments(node.children || [], output)
    } else if (node.children?.length) {
      flattenDepartments(node.children, output)
    }
  })
  return output
}

const AGENT_STATE = {
  online: { label: '在线', className: 'is-online', Icon: Wifi },
  offline: { label: '离线', className: 'is-offline', Icon: WifiOff },
  revoked: { label: '已吊销', className: 'is-revoked', Icon: ShieldOff },
}

const CORE_CAPABILITIES = ['activity','inventory','window-list','process-list','service-list','startup-list','scheduled-task-list','account-list','software-list','device-list','share-list','disk-list','traffic-list','communication-list','screen-capture','remote-control','file-transfer','notify','lock','shutdown','restart','app-policy','website-policy','file-audit','policy-sync','print-policy','usb-policy']
const CAPABILITY_LABELS = { activity: '活动采集', inventory: '硬件采集', 'window-list': '窗口列表', 'process-list': '进程列表', 'service-list': '服务列表', 'startup-list': '启动项', 'scheduled-task-list': '计划任务', 'account-list': '账户', 'software-list': '软件', 'device-list': '设备', 'share-list': '共享', 'disk-list': '磁盘', 'traffic-list': '流量', 'communication-list': '通讯', 'screen-capture': '屏幕采集', 'remote-control': '远程控制', 'file-transfer': '文件传输', notify: '通知', lock: '锁屏', shutdown: '关机', restart: '重启', 'app-policy': '应用管控', 'website-policy': '网站管控', 'file-audit': '文件审计', 'policy-sync': '策略同步', 'print-policy': '打印管控', 'usb-policy': 'USB管控' }
const platformOf = (os) => {
  const text = String(os || '').toLowerCase()
  if (!text) return '未知平台'
  if (text.includes('windows')) return 'Windows'
  if (text.includes('mac') || text.includes('darwin') || text.includes('os x')) return 'macOS'
  if (/kylin|uos|uniontech|deepin|openkylin|neokylin|openeuler|麒麟|统信/.test(text)) return '信创 Linux'
  if (text.includes('linux')) return 'Linux'
  return '其他平台'
}
const capabilityDetail = (agent) => {
  const caps = Array.isArray(agent.capabilities) ? agent.capabilities : []
  const platform = platformOf(agent.os)
  if (!caps.length) return { platform, summary: '能力未上报', detail: 'Agent 还未上报支持的功能列表' }
  const missing = CORE_CAPABILITIES.filter((item) => !caps.includes(item))
  if (!missing.length) return { platform, summary: '全功能', detail: '支持全部检测和管控功能' }
  const missingText = missing.map((item) => CAPABILITY_LABELS[item] || item).join('、')
  return { platform, summary: `支持 ${caps.length} 项 · 缺 ${missing.length} 项`, detail: `缺少：${missingText}` }
}

const TOKEN_STATE = {
  pending: { label: '待使用', className: 'is-pending' },
  used: { label: '已使用', className: 'is-used' },
  expired: { label: '已过期', className: 'is-expired' },
  revoked: { label: '已吊销', className: 'is-revoked' },
}

const COMMAND_STATE = {
  pending: { label: '等待领取', className: 'is-pending', Icon: Clock3 },
  delivered: { label: '执行中', className: 'is-delivered', Icon: LoaderCircle },
  succeeded: { label: '执行成功', className: 'is-succeeded', Icon: CheckCircle2 },
  failed: { label: '执行失败', className: 'is-failed', Icon: AlertTriangle },
  expired: { label: '已过期', className: 'is-expired', Icon: Clock3 },
}

const COMMAND_TYPE = {
  shutdown: { label: '关机', Icon: Power },
  restart: { label: '重启', Icon: RotateCcw },
  lock: { label: '锁定计算机', Icon: LockKeyhole },
  unlock: { label: '解锁计算机', Icon: UnlockKeyhole },
  notify: { label: '提醒消息', Icon: MessageSquare },
  'agent-upgrade': { label: '升级 Agent', Icon: ArrowUpCircle },
  'rotate-token': { label: '轮换 Token', Icon: RotateCcw },
}

function CommandDetailDialog({ command, onClose }) {
  const type = COMMAND_TYPE[command.type] || { label: command.type, Icon: ListChecks }
  const state = COMMAND_STATE[command.status] || COMMAND_STATE.pending
  return (
    <DialogShell title="远程指令详情" description={formatDate(command.createdAt)} onClose={onClose}>
      <div className="agent-command-detail">
        <div className={`agent-command-detail-status ${state.className}`}>
          <state.Icon size={20} />
          <div><strong>{state.label}</strong><span>{type.label} · {command.deviceName}</span></div>
        </div>
        <div className="agent-command-detail-grid">
          <div><small>目标电脑</small><b>{command.deviceName}</b></div>
          <div><small>IP 地址</small><b>{command.deviceIp || '暂无'}</b></div>
          <div><small>所属部门</small><b>{command.departmentName}</b></div>
          <div><small>发起人</small><b>{command.createdByName}</b></div>
          <div><small>发起时间</small><b>{formatDate(command.createdAt)}</b></div>
          <div><small>完成时间</small><b>{formatDate(command.completedAt)}</b></div>
        </div>
        {command.payload && Object.keys(command.payload).length > 0 && <div className="agent-command-json-block"><span>指令参数</span><pre>{JSON.stringify(command.payload, null, 2)}</pre></div>}
        {command.result && <div className="agent-command-json-block"><span>执行结果</span><pre>{JSON.stringify(command.result, null, 2)}</pre></div>}
        {command.errorMessage && <div className="agent-command-detail-error"><AlertTriangle size={15} /><span>{command.errorMessage}</span></div>}
        <div className="management-form-actions"><button type="button" className="secondary" onClick={onClose}>关闭</button></div>
      </div>
    </DialogShell>
  )
}
function RevokeDialog({ title, description, target, warning, onConfirm, onClose }) {
  const [reason, setReason] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const confirm = async () => {
    setStatus('loading')
    setError('')
    try {
      await onConfirm(reason.trim())
      onClose()
    } catch (confirmError) {
      setError(confirmError.message || '吊销失败')
      setStatus('idle')
    }
  }
  return (
    <DialogShell title={title} description={description} onClose={onClose}>
      <div className="agent-revoke-dialog">
        <div className="agent-revoke-target">
          <span><AlertTriangle size={20} /></span>
          <div><strong>{target}</strong><small>{warning}</small></div>
        </div>
        <label className="agent-revoke-reason">
          <span>吊销原因（可选）</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} placeholder="例如：设备丢失、员工离职、终端更换" />
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="danger" onClick={confirm} disabled={status === 'loading'}>
            {status === 'loading' ? <LoaderCircle size={15} className="login-spinner" /> : <Ban size={15} />}
            确认吊销
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

function DepartmentPickerDialog({ departments, onSelect, onClose }) {
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || '')
  return (
    <DialogShell title="生成 Agent 接入令牌" description="选择新终端所属部门" onClose={onClose}>
      <div className="agent-department-picker">
        <label>
          <span>所属部门</span>
          <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
            {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        </label>
        <div className="agent-token-note"><KeyRound size={17} /><span>令牌只能使用一次，默认 60 分钟后失效。终端成功接入后会生成独立 Agent 身份。</span></div>
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="primary" disabled={!departmentId} onClick={() => onSelect(departments.find((department) => department.id === departmentId))}>下一步，生成令牌</button>
        </div>
      </div>
    </DialogShell>
  )
}

export default function AgentManagementPage() {
  const [data, setData] = useState(null)
  const [departments, setDepartments] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [activeTab, setActiveTab] = useState('agents')
  const [keyword, setKeyword] = useState('')
  const [agentFilter, setAgentFilter] = useState('all')
  const [departmentPickerOpen, setDepartmentPickerOpen] = useState(false)
  const [enrollDepartment, setEnrollDepartment] = useState(null)
  const [revokeAgent, setRevokeAgent] = useState(null)
  const [revokeToken, setRevokeToken] = useState(null)
  const [detailCommand, setDetailCommand] = useState(null)
  const [commandStatusFilter, setCommandStatusFilter] = useState('all')
  const [notice, setNotice] = useState('')
  const [agentAction, setAgentAction] = useState('')

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError('')
    Promise.all([fetchAgentManagement(), fetchOrganizationTree()])
      .then(([overview, tree]) => {
        if (!active) return
        setData(overview)
        setDepartments(flattenDepartments(tree))
        setStatus('success')
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError.message || 'Agent 管理数据加载失败')
        setStatus('error')
      })
    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    if (status !== 'success') return undefined
    const timer = window.setInterval(() => {
      fetchAgentManagement().then(setData).catch(() => {})
    }, 10000)
    return () => window.clearInterval(timer)
  }, [status])

  const showNotice = (message) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 2400)
  }
  const refresh = () => setReloadKey((value) => value + 1)
  const runAgentAction = async (agent, action) => {
    setAgentAction(`${agent.id}:${action}`)
    try {
      const result = action === 'upgrade' ? await upgradeManagedAgent(agent.id) : await rotateManagedAgentToken(agent.id)
      const transport = result.meta?.pushed ? 'WebSocket 实时下发' : '等待 Agent 轮询'
      showNotice(`${action === 'upgrade' ? '升级指令' : 'Token 轮换指令'}已下发 · ${transport}`)
      refresh()
    } catch (actionError) {
      showNotice(actionError.message || '指令下发失败')
    } finally {
      setAgentAction('')
    }
  }

  const filteredAgents = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return (data?.agents || []).filter((agent) => {
      if (agentFilter !== 'all' && agent.state !== agentFilter) return false
      if (!query) return true
      return [agent.name, agent.computerName, agent.employeeName, agent.departmentName, agent.ip, agent.os, agent.agentVersion]
        .some((value) => String(value || '').toLowerCase().includes(query))
    })
  }, [agentFilter, data?.agents, keyword])

  const filteredCommands = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return (data?.commands || []).filter((command) => {
      if (commandStatusFilter !== 'all' && command.status !== commandStatusFilter) return false
      if (!query) return true
      return [command.deviceName, command.deviceIp, command.departmentName, command.createdByName, command.type, command.status]
        .some((value) => String(value || '').toLowerCase().includes(query))
    })
  }, [commandStatusFilter, data?.commands, keyword])
  const filteredEnrollments = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return data?.enrollments || []
    return (data?.enrollments || []).filter((enrollment) => [enrollment.departmentName, enrollment.createdByName, enrollment.status]
      .some((value) => String(value || '').toLowerCase().includes(query)))
  }, [data?.enrollments, keyword])

  const stats = data?.stats || { totalAgents: 0, onlineAgents: 0, offlineAgents: 0, revokedAgents: 0, pendingEnrollments: 0, totalCommands: 0, succeededCommands: 0, failedCommands: 0, pendingCommands: 0 }

  return (
    <section className="agent-management-page" aria-label="Agent接入管理">
      <header className="agent-management-head">
        <div>
          <span className="agent-management-kicker">AGENT CONTROL</span>
          <h2>Agent 接入管理</h2>
          <p>统一查看终端接入状态、当前使用员工和一次性令牌。{data?.latestPackage?.version ? ` 最新安装包 v${data.latestPackage.version}` : ''}</p>
        </div>
        <div className="agent-management-actions">
          <button type="button" className="secondary" onClick={refresh} disabled={status === 'loading'}><RefreshCw size={14} />刷新</button>
          <button type="button" className="primary" onClick={() => setDepartmentPickerOpen(true)} disabled={departments.length === 0}><Plus size={14} />生成接入令牌</button>
        </div>
      </header>

      <div className="agent-stat-grid">
        <div className="agent-stat-card is-online"><span><Wifi size={18} /></span><div><small>在线 Agent</small><strong>{stats.onlineAgents}</strong></div><em>共 {stats.totalAgents} 台</em></div>
        <div className="agent-stat-card is-offline"><span><WifiOff size={18} /></span><div><small>离线 Agent</small><strong>{stats.offlineAgents}</strong></div><em>超过 90 秒未心跳</em></div>
        <div className="agent-stat-card is-revoked"><span><ShieldOff size={18} /></span><div><small>已吊销 Agent</small><strong>{stats.revokedAgents}</strong></div><em>无法继续上报或执行指令</em></div>
        <div className="agent-stat-card is-token"><span><KeyRound size={18} /></span><div><small>待使用令牌</small><strong>{stats.pendingEnrollments}</strong></div><em>一次性接入凭证</em></div>
        <div className="agent-stat-card is-command"><span><ListChecks size={18} /></span><div><small>远程指令</small><strong>{stats.totalCommands}</strong></div><em>成功 {stats.succeededCommands} · 失败 {stats.failedCommands}</em></div>
        <div className="agent-stat-card is-channel"><span><Wifi size={18} /></span><div><small>实时通道</small><strong>{stats.websocketAgents || 0}</strong></div><em>WebSocket 已连接</em></div>
      </div>

      <div className="agent-management-panel">
        <div className="agent-management-toolbar">
          <div className="agent-management-tabs">
            <button type="button" className={activeTab === 'agents' ? 'is-active' : ''} onClick={() => setActiveTab('agents')}><Monitor size={14} />已接入电脑 <b>{data?.agents?.length || 0}</b></button>
            <button type="button" className={activeTab === 'tokens' ? 'is-active' : ''} onClick={() => setActiveTab('tokens')}><KeyRound size={14} />接入令牌 <b>{data?.enrollments?.length || 0}</b></button>
            <button type="button" className={activeTab === 'commands' ? 'is-active' : ''} onClick={() => setActiveTab('commands')}><ListChecks size={14} />指令记录 <b>{data?.commands?.length || 0}</b></button>
          </div>
          <div className="agent-management-filters">
            {activeTab === 'agents' && (
              <select value={agentFilter} onChange={(event) => setAgentFilter(event.target.value)} aria-label="Agent 状态筛选">
                <option value="all">全部状态</option><option value="online">在线</option><option value="offline">离线</option><option value="revoked">已吊销</option>
              </select>
            )}
            {activeTab === 'commands' && (
              <select value={commandStatusFilter} onChange={(event) => setCommandStatusFilter(event.target.value)} aria-label="指令状态筛选">
                <option value="all">全部状态</option><option value="pending">等待领取</option><option value="delivered">执行中</option><option value="succeeded">执行成功</option><option value="failed">执行失败</option><option value="expired">已过期</option>
              </select>
            )}
            <label><Search size={14} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={activeTab === 'agents' ? '搜索电脑、员工、IP...' : activeTab === 'tokens' ? '搜索部门、创建人...' : '搜索电脑、操作、发起人...'} /></label>
          </div>
        </div>

        {error && <div className="agent-management-error"><AlertTriangle size={16} /><span>{error}</span><button type="button" onClick={refresh}>重试</button></div>}
        {status === 'loading' && <div className="agent-management-loading"><LoaderCircle size={20} className="login-spinner" /><span>正在加载 Agent 数据...</span></div>}
        {status === 'success' && activeTab === 'agents' && (
          <div className="agent-table">
            <div className="agent-table-head"><span>状态</span><span>电脑</span><span>当前员工</span><span>所属部门</span><span>网络</span><span>系统 / 版本</span><span>平台 / 能力</span><span>最后心跳</span><span>操作</span></div>
            {filteredAgents.map((agent) => {
              const state = AGENT_STATE[agent.state] || AGENT_STATE.offline
              const capability = capabilityDetail(agent)
              return (
                <div className={`agent-table-row ${state.className}`} key={agent.id}>
                  <span className="agent-state-badge"><state.Icon size={13} />{state.label}</span>
                  <span className="agent-computer-cell"><i><OsLogo os={agent.os} size={22} /></i><span><b>{agent.name}</b><small>{agent.computerName && agent.computerName !== agent.name ? agent.computerName : agent.id.slice(0, 8)}</small></span></span>
                  <span className="agent-employee-cell">{agent.employeeName ? <><b>{agent.employeeName}</b><small>{agent.employeeNo || '当前登录员工'}</small></> : <em>未登录员工</em>}</span>
                  <span>{agent.departmentName}</span>
                  <span className="agent-network-cell"><b>{agent.ip || '暂无 IP'}</b><small>{agent.mac || 'MAC 未采集'}</small></span>
                  <span className="agent-system-cell"><b>{agent.os || '系统未知'}</b><small>{agent.agentVersion || '版本未知'}</small></span>
                  <span className="agent-capability-cell"><b>{capability.platform}</b><small title={capability.detail}>{capability.summary}</small></span>
                  <span className="agent-heartbeat-cell"><b>{formatDate(agent.lastSeenAt)}</b><small>{agent.agentRevokedReason || (agent.state === 'online' ? '实时心跳正常' : '等待心跳')}</small></span>
                  <span className="agent-row-actions">
                    {agent.state !== 'revoked' && <button type="button" className="agent-row-action" disabled={Boolean(agentAction)} onClick={() => runAgentAction(agent, 'upgrade')} title="升级到最新版本"><ArrowUpCircle size={13} />升级</button>}
                    {agent.state !== 'revoked' && <button type="button" className="agent-row-action" disabled={Boolean(agentAction)} onClick={() => runAgentAction(agent, 'rotate')} title="轮换 Agent Token"><RotateCcw size={13} />轮换</button>}
                    {agent.state === 'revoked' ? <em className="agent-revoked-text">已吊销</em> : <button type="button" className="agent-row-action is-danger" onClick={() => setRevokeAgent(agent)}><Ban size={13} />吊销</button>}
                  </span>
                </div>
              )
            })}
            {filteredAgents.length === 0 && <div className="agent-table-empty"><Monitor size={28} /><strong>没有符合条件的 Agent</strong><span>终端安装 Agent 并完成接入后会显示在这里。</span></div>}
          </div>
        )}

        {status === 'success' && activeTab === 'tokens' && (
          <div className="agent-table agent-token-table">
            <div className="agent-table-head agent-token-head"><span>状态</span><span>所属部门</span><span>创建人</span><span>创建时间</span><span>有效期</span><span>使用 / 吊销时间</span><span>操作</span></div>
            {filteredEnrollments.map((enrollment) => {
              const tokenState = TOKEN_STATE[enrollment.status] || TOKEN_STATE.expired
              return (
                <div className="agent-table-row agent-token-row" key={enrollment.id}>
                  <span className={`agent-token-badge ${tokenState.className}`}>{enrollment.status === 'pending' ? <Clock3 size={13} /> : enrollment.status === 'used' ? <CheckCircle2 size={13} /> : <ShieldOff size={13} />}{tokenState.label}</span>
                  <span className="agent-token-department"><Building2 size={15} /><b>{enrollment.departmentName}</b></span>
                  <span><UserRound size={14} /> {enrollment.createdByName}</span>
                  <span>{formatDate(enrollment.createdAt)}</span>
                  <span>{formatDate(enrollment.expiresAt)}</span>
                  <span>{formatDate(enrollment.usedAt || enrollment.revokedAt)}</span>
                  <span>{enrollment.status === 'pending' ? <button type="button" className="agent-row-action is-danger" onClick={() => setRevokeToken(enrollment)}><Ban size={13} />吊销</button> : <em className="agent-revoked-text">—</em>}</span>
                </div>
              )
            })}
            {filteredEnrollments.length === 0 && <div className="agent-table-empty"><KeyRound size={28} /><strong>暂无接入令牌</strong><span>点击右上角“生成接入令牌”创建新的接入凭证。</span></div>}
          </div>
        )}
        {status === 'success' && activeTab === 'commands' && (
          <div className="agent-table agent-command-table">
            <div className="agent-table-head agent-command-head"><span>状态</span><span>操作</span><span>目标电脑</span><span>所属部门</span><span>发起人</span><span>发起时间</span><span>完成时间</span><span>操作</span></div>
            {filteredCommands.map((command) => {
              const state = COMMAND_STATE[command.status] || COMMAND_STATE.pending
              const type = COMMAND_TYPE[command.type] || { label: command.type, Icon: ListChecks }
              return (
                <div className="agent-table-row agent-command-row" key={command.id}>
                  <span className={`agent-command-badge ${state.className}`}><state.Icon size={13} className={command.status === 'delivered' ? 'login-spinner' : ''} />{state.label}</span>
                  <span className="agent-command-type"><i><type.Icon size={15} /></i><b>{type.label}</b></span>
                  <span><b>{command.deviceName}</b><small>{command.deviceIp || '暂无 IP'}</small></span>
                  <span>{command.departmentName}</span>
                  <span>{command.createdByName}</span>
                  <span>{formatDate(command.createdAt)}</span>
                  <span>{formatDate(command.completedAt)}</span>
                  <span><button type="button" className="agent-row-action" onClick={() => setDetailCommand(command)}><Eye size={13} />详情</button></span>
                </div>
              )
            })}
            {filteredCommands.length === 0 && <div className="agent-table-empty"><ListChecks size={28} /><strong>暂无远程指令记录</strong><span>锁屏、关机、重启和提醒消息的执行记录会显示在这里。</span></div>}
          </div>
        )}
      </div>

      {departmentPickerOpen && <DepartmentPickerDialog departments={departments} onClose={() => setDepartmentPickerOpen(false)} onSelect={(department) => { setDepartmentPickerOpen(false); setEnrollDepartment(department) }} />}
      {enrollDepartment && <AgentEnrollDialog department={enrollDepartment} onClose={() => { setEnrollDepartment(null); refresh() }} />}
      {revokeAgent && <RevokeDialog title="吊销 Agent" description="吊销后该电脑将失去 Agent 身份" target={revokeAgent.name} warning="该终端会立即停止上报、无法接收远程指令，需要重新安装 Agent 才能再次接入。" onConfirm={async (reason) => { await revokeManagedAgent(revokeAgent.id, reason || '管理员手动吊销 Agent'); showNotice(`已吊销 Agent「${revokeAgent.name}」`); refresh() }} onClose={() => setRevokeAgent(null)} />}
      {detailCommand && <CommandDetailDialog command={detailCommand} onClose={() => setDetailCommand(null)} />}
      {revokeToken && <RevokeDialog title="吊销接入令牌" description="吊销后该一次性令牌将立即失效" target={`${revokeToken.departmentName} · ${formatDate(revokeToken.expiresAt)}`} warning="尚未使用的终端将无法通过该令牌完成注册，请重新生成新令牌。" onConfirm={async (reason) => { await revokeAgentEnrollmentToken(revokeToken.id, reason || '管理员手动吊销'); showNotice('接入令牌已吊销'); refresh() }} onClose={() => setRevokeToken(null)} />}
      {notice && <div className="agent-management-toast"><ShieldCheck size={15} />{notice}</div>}
    </section>
  )
}