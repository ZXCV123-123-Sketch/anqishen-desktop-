import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, BadgeCheck, Bell, Building2, CheckCircle2, ClipboardCheck, ClipboardList, Download, FileText, Laptop, LogOut, MessageCircle, Monitor, Network, RefreshCw, ShieldCheck, Trash2, UserRound, Wifi, X } from 'lucide-react'
import { clearPresence, createEmployeeDeviceEnrollment, deleteReceivedFile, fetchPortalEarnings, fetchPortalOverview, sendPresenceHeartbeat, setEmployeeCurrentDevice } from './api'
import EmployeeChatModal from './EmployeeChatModal'
import EmployeeNotificationModal from './EmployeeNotificationModal'
import EmployeeInformationCollectionModal from './EmployeeInformationCollectionModal'
import EmployeeQuestionnaireModal from './EmployeeQuestionnaireModal'
import EmployeeTodoTaskModal from './EmployeeTodoTaskModal'
import EmployeeInternalConnectionsModal from './EmployeeInternalConnectionsModal'
import EmployeeApprovalModal from './EmployeeApprovalModal'
import OsLogo from './OsLogo'

const LOCAL_AGENT_IDENTITY_URL = 'http://127.0.0.1:17688/identity'

export default function EmployeePortal({ session, onLogout }) {
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [activeDeviceId, setActiveDeviceId] = useState('')
  const [presenceNotice, setPresenceNotice] = useState('')
  const [localIdentity, setLocalIdentity] = useState(null)
  const [detectionStatus, setDetectionStatus] = useState('detecting')
  const [detectionMessage, setDetectionMessage] = useState('正在检测当前电脑...')
  const [deleteFileTarget, setDeleteFileTarget] = useState(null)
  const [receivedFilesOpen, setReceivedFilesOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [unreadChat, setUnreadChat] = useState(0)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [notificationRefreshKey, setNotificationRefreshKey] = useState(0)
  const [fileRefreshKey, setFileRefreshKey] = useState(0)
  const [informationOpen, setInformationOpen] = useState(false)
  const [informationRefreshKey, setInformationRefreshKey] = useState(0)
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false)
  const [questionnaireRefreshKey, setQuestionnaireRefreshKey] = useState(0)
  const [todoOpen, setTodoOpen] = useState(false)
  const [todoRefreshKey, setTodoRefreshKey] = useState(0)
  const [internalConnectionsOpen, setInternalConnectionsOpen] = useState(false)
  const [approvalOpen, setApprovalOpen] = useState(false)
  const [earnings, setEarnings] = useState(null)
  const [earningsBaseAt, setEarningsBaseAt] = useState(0)
  const [earningsClock, setEarningsClock] = useState(Date.now())
  const autoInstallAttemptedRef = useRef(false)
  const handleFileReceived = useCallback(() => setFileRefreshKey((value) => value + 1), [])
  const handleNotificationReceived = useCallback(() => setNotificationRefreshKey((value) => value + 1), [])
  const handleInformationCollectionReceived = useCallback(() => setInformationRefreshKey((value) => value + 1), [])
  const handleQuestionnaireReceived = useCallback(() => setQuestionnaireRefreshKey((value) => value + 1), [])
  const handleTodoReceived = useCallback(() => setTodoRefreshKey((value) => value + 1), [])

  const installCurrentAgent = async () => {
    if (!window.desktopApp?.installAgent) {
      setDetectionStatus('unavailable')
      setDetectionMessage('当前是网页模式，无法自动安装 Agent；请先确认电脑已安装员工端应用。')
      return false
    }
    setDetectionStatus('detecting')
    setDetectionMessage('正在申请设备接入码并自动安装 Agent...')
    try {
      const enrollment = await createEmployeeDeviceEnrollment()
      const result = await window.desktopApp.installAgent({
        token: enrollment.token,
        serverUrl: enrollment.serverUrl,
      })
      if (!result?.ok) throw new Error(result?.message || 'Agent 自动安装失败')
      setDetectionMessage('Agent 安装已启动，请完成系统提示和权限授权...')
      return true
    } catch (installError) {
      setDetectionStatus('unavailable')
      setDetectionMessage(installError.message || 'Agent 自动安装失败，请点击“重新检测”后重试')
      return false
    }
  }

  const detectCurrentComputer = async (devices, options = {}) => {
    const retries = Number(options.retries || 0)
    const silent = Boolean(options.silent)
    if (!silent) {
      setDetectionStatus('detecting')
      setDetectionMessage(retries ? `正在检测当前电脑，未成功将自动重试...` : '正在检测当前电脑...')
    }
    try {
      const response = await fetch(LOCAL_AGENT_IDENTITY_URL, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
      if (!response.ok) throw new Error(`Agent 检测失败：${response.status}`)
      const local = await response.json()
      setLocalIdentity(local)
      const currentDevice = await setEmployeeCurrentDevice(local.deviceId)
      setData((current) => current ? { ...current, devices: [currentDevice, ...current.devices.filter((device) => device.id !== currentDevice.id)].slice(0, 5) } : current)
      setDetectionStatus('matched')
      setDetectionMessage(`已自动识别当前电脑：${currentDevice.clientName || currentDevice.computerName || local.hostname}`)
      setActiveDeviceId(currentDevice.id)
      return currentDevice
    } catch {
      if (retries > 0) {
        setDetectionStatus('detecting')
        setDetectionMessage(`未检测到本机 Agent，2 秒后自动重试（剩 ${retries} 次）`)
        await new Promise((resolve) => window.setTimeout(resolve, 2000))
        return detectCurrentComputer(devices, { ...options, retries: retries - 1 })
      }
      if (!autoInstallAttemptedRef.current && window.desktopApp?.installAgent) {
        autoInstallAttemptedRef.current = true
        const started = await installCurrentAgent()
        if (started) {
          await new Promise((resolve) => window.setTimeout(resolve, 5000))
          return detectCurrentComputer(devices, { retries: 3, silent: false })
        }
      }
      setLocalIdentity(null)
      setDetectionStatus('unavailable')
      setDetectionMessage('未检测到本机 Agent，请确认桌面 Agent 服务正在运行；系统会继续自动重试')
    }
    return null
  }

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    fetchPortalOverview().then(async (result) => {
      if (cancelled) return
      setData(result)
      setStatus('success')
      const matchedDevice = await detectCurrentComputer(result.devices, { retries: 5 })
      if (cancelled) return
      setActiveDeviceId((current) => matchedDevice?.id || current || result.devices[0]?.id || '')
    }).catch((loadError) => {
      if (cancelled) return
      setError(loadError.message || '员工门户加载失败')
      setStatus('error')
    })
    return () => { cancelled = true }
  }, [fileRefreshKey, informationRefreshKey, questionnaireRefreshKey, reloadKey, todoRefreshKey])

  useEffect(() => {
    if (detectionStatus !== 'unavailable') return undefined
    const timer = window.setInterval(() => {
      detectCurrentComputer(data?.devices || [], { retries: 0, silent: true })
    }, 15000)
    return () => window.clearInterval(timer)
  }, [data?.devices, detectionStatus])

  useEffect(() => {
    if (!activeDeviceId) return undefined
    let cancelled = false
    const pulse = () => sendPresenceHeartbeat(activeDeviceId).then((presence) => {
      if (cancelled) return
      setPresenceNotice('当前设备在线状态已更新')
      setData((current) => current ? { ...current, devices: current.devices.map((device) => device.id === activeDeviceId ? { ...device, presence } : device) } : current)
    }).catch(() => {})
    pulse()
    const timer = window.setInterval(pulse, 30000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [activeDeviceId])

  useEffect(() => {
    if (!activeDeviceId) return undefined
    let cancelled = false
    const load = () => fetchPortalEarnings(activeDeviceId).then((data) => {
      if (cancelled) return
      setEarnings(data)
      setEarningsBaseAt(Date.now())
    }).catch(() => {})
    load()
    const timer = window.setInterval(load, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [activeDeviceId])

  useEffect(() => {
    const timer = window.setInterval(() => setEarningsClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!receivedFilesOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setReceivedFilesOpen(false)
        setDeleteFileTarget(null)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [receivedFilesOpen])

  const removeReceivedFile = async (file) => {
    try {
      await deleteReceivedFile(file.id)
      setData((current) => current ? { ...current, receivedFiles: (current.receivedFiles || []).filter((item) => item.id !== file.id) } : current)
      setDeleteFileTarget(null)
      setPresenceNotice(`已删除接收文件「${file.fileName}」`)
    } catch (removeError) {
      setPresenceNotice(removeError.message || '删除接收文件失败')
    }
  }
  const handlePortalLogout = async () => {
    try {
      if (activeDeviceId) await clearPresence(activeDeviceId)
    } finally {
      onLogout()
    }
  }
  const user = data?.user || session
  const activeDevice = data?.devices.find((device) => device.id === activeDeviceId)
  const earningsDisplay = useMemo(() => {
    if (!earnings) return { today: 0, month: 0, total: 0 }
    const liveIncrement = earnings.salaryConfigured && earnings.online && earnings.withinWorkHours && earnings.secondRate
      ? Math.max(0, (earningsClock - earningsBaseAt) / 1000) * Number(earnings.secondRate || 0)
      : 0
    return {
      today: Number(earnings.todayEarned || 0) + liveIncrement,
      month: Number(earnings.monthEarned || 0) + liveIncrement,
      total: Number(earnings.totalEarned || 0) + liveIncrement,
    }
  }, [earnings, earningsBaseAt, earningsClock])
  const detectionTone = detectionStatus === 'matched' ? 'is-success' : detectionStatus === 'detecting' ? 'is-loading' : 'is-warning'

  return (
    <main className="employee-portal">
      <header className="employee-portal-head">
        <div className="employee-brand"><span><ShieldCheck size={22} /></span><div><strong>安企神 · 员工自助中心</strong><small>查看自己的设备、部门和受管信息</small></div></div>
        <nav className="employee-portal-nav" aria-label="员工自助一级导航">
          <button type="button" className="is-active"><Monitor size={15} />我的电脑</button>
          <button type="button" onClick={() => setReceivedFilesOpen(true)}><FileText size={15} />收到文件{Number((data?.receivedFiles || []).length) > 0 && <em>{data.receivedFiles.length}</em>}</button>
          <button type="button" onClick={() => setInformationOpen(true)}><ClipboardList size={15} />信息收集{Number(data?.pendingInformationCollections || 0) > 0 && <em>{data.pendingInformationCollections}</em>}</button>
          <button type="button" onClick={() => setQuestionnaireOpen(true)}><ClipboardList size={15} />问卷调查{Number(data?.pendingQuestionnaires || 0) > 0 && <em>{data.pendingQuestionnaires}</em>}</button>
          <button type="button" onClick={() => setTodoOpen(true)}><ClipboardList size={15} />待办任务{Number(data?.pendingTodoTasks || 0) > 0 && <em>{data.pendingTodoTasks}</em>}</button><button type="button" onClick={() => setApprovalOpen(true)}><ClipboardCheck size={15} />审批申请</button>
          <button type="button" onClick={() => setInternalConnectionsOpen(true)}><Network size={15} />内部互联区{Number(data?.internalConnections?.length || 0) > 0 && <em>{data.internalConnections.length}</em>}</button>
          <button type="button" onClick={() => { setChatOpen(true); setUnreadChat(0) }}><MessageCircle size={15} />实时沟通{unreadChat > 0 && <em>{unreadChat}</em>}</button>
          <button type="button" onClick={() => { setNotificationOpen(true); setUnreadNotifications(0) }}><Bell size={15} />通知消息{unreadNotifications > 0 && <em>{unreadNotifications}</em>}</button>
        </nav>
        <div className="employee-session"><span className="employee-avatar">{user?.displayName?.slice(0, 1) || '员'}</span><div><b>{user?.displayName || '员工'}</b><small>{user?.employeeNo || user?.username}</small></div><button type="button" onClick={handlePortalLogout}><LogOut size={14} />退出</button></div>
      </header>

      <div className="employee-portal-layout">
        <aside className="employee-profile-sidebar">
          <div className="employee-profile-card">
            <span className="employee-profile-avatar">{user?.displayName?.slice(0, 1) || '员'}</span>
            <strong>{user?.displayName || '员工'}</strong>
            <small>@{user?.username || 'employee'}</small>
            <em><i />账号正常</em>
          </div>

          <section className="employee-profile-info">
            <header><UserRound size={15} /><strong>员工信息</strong></header>
            <div><span><Building2 size={14} />所属部门</span><b>{user?.departmentName || '未分组'}</b></div>
            <div><span><BadgeCheck size={14} />员工编号</span><b>{user?.employeeNo || '未设置'}</b></div>
            <div><span><UserRound size={14} />登录账号</span><b>{user?.username || '—'}</b></div>
            <div><span><Laptop size={14} />当前电脑</span><b>{activeDevice?.clientName || localIdentity?.hostname || '未识别'}</b></div>
            <div><span><Wifi size={14} />在线状态</span><b>{activeDevice?.online ? '在线' : '离线'}</b></div>
          </section>

          <section className={`employee-local-detection ${detectionTone}`}>
            <div>
              {detectionStatus === 'matched' ? <CheckCircle2 size={17} /> : detectionStatus === 'detecting' ? <RefreshCw size={17} className="login-spinner" /> : <AlertTriangle size={17} />}
              <strong>当前电脑自动检测</strong>
            </div>
            <p>{detectionMessage}</p>
            <div className="employee-detection-actions"><button type="button" onClick={() => { autoInstallAttemptedRef.current = false; detectCurrentComputer(data?.devices || []) }}><RefreshCw size={13} />重新检测</button>{window.desktopApp?.installAgent && detectionStatus === 'unavailable' && <button type="button" onClick={() => { autoInstallAttemptedRef.current = true; installCurrentAgent() }}><Download size={13} />自动安装/修复 Agent</button>}</div>
          </section>
        </aside>

        <section className="employee-portal-body">
          <div className="employee-welcome"><div><span className="employee-eyebrow">EMPLOYEE SELF SERVICE</span><h1>{user?.displayName || '员工'}，你好</h1><p>这里只展示与你本人绑定的设备和采集信息，不展示其他员工数据。</p></div><div className="employee-welcome-actions"><div className="employee-earnings-card"><small>累计已赚</small><strong>{earnings?.salaryConfigured ? `¥${earningsDisplay.total.toFixed(2)}` : '未设置月薪'}</strong><span>{!earnings?.salaryConfigured ? '请联系管理员在账户管理中设置月薪' : earnings.weekend ? '周六日不计入，暂停累计' : earnings.online && earnings.withinWorkHours ? '实时累计中 · 每分钟自动增加' : earnings.online ? '非工作时段，暂停累计' : '当前离线，暂停累计'}</span>{earnings?.salaryConfigured && <><em>今日 ¥{earningsDisplay.today.toFixed(2)} · 本月 ¥{earningsDisplay.month.toFixed(2)} · 固定月薪 ¥{Number(earnings.monthlySalary || 0).toLocaleString('zh-CN')}</em><em>每分钟 ¥{Number(earnings.minuteRate || 0).toFixed(2)} · 每小时 ¥{Number(earnings.hourlyRate || 0).toFixed(2)}</em><i>仅周一至周五 09:00-12:00、14:00-19:00 计入；加班和周六日不计入</i></>}</div><button type="button" onClick={() => { setReloadKey((value) => value + 1); if (activeDeviceId) fetchPortalEarnings(activeDeviceId).then((data) => { setEarnings(data); setEarningsBaseAt(Date.now()) }).catch(() => {}) }}><RefreshCw size={14} />刷新</button></div></div>
          <div className="employee-stats"><div><Monitor size={18} /><span><small>识别电脑</small><b>{data?.devices.length || 0}</b></span></div><div><Activity size={18} /><span><small>当前在线</small><b>{data?.devices.filter((device) => device.online).length || 0}</b></span></div><div><ShieldCheck size={18} /><span><small>当前使用设备</small><b>{activeDevice?.online ? '在线' : '离线'}</b></span></div></div>
          {status === 'error' && <div className="employee-error"><span>{error}</span><button type="button" onClick={() => setReloadKey((value) => value + 1)}>重试</button></div>}
          <div className="employee-portal-grid">
            <section className="employee-device-section">
              <div className="employee-section-head"><div><strong>我的电脑</strong><span>{detectionStatus === 'matched' ? '已自动识别并上报当前电脑' : '登录后自动识别当前电脑'}</span></div><em>{data?.devices.length || 0} 台</em></div>
              {status === 'loading' && <div className="employee-loading">正在加载设备...</div>}
              {status === 'success' && data?.devices.length === 0 && <div className="employee-empty"><Monitor size={28} /><strong>尚未识别当前电脑</strong><span>请确认桌面 Agent 正在运行，然后点击“重新检测”。</span></div>}
              <div className="employee-device-list">{data?.devices.map((device) => (
                <button type="button" key={device.id} className={`employee-device-card${activeDeviceId === device.id ? ' is-active' : ''}`} onClick={() => setActiveDeviceId(device.id)}>
                  <span className="employee-device-icon"><OsLogo os={device.os} size={24} /></span>
                  <span className="employee-device-copy"><strong>{device.clientName}</strong><small>{device.computerName || device.os || '设备信息待采集'}</small><small>{device.localIp || '暂无 IP'} · {device.department || '未分组'}</small></span>
                  <span className="employee-device-state"><em className={device.online ? 'is-online' : 'is-offline'}>{device.online ? '在线' : '离线'}</em>{activeDeviceId === device.id && <b><CheckCircle2 size={13} />{localIdentity?.deviceId === device.id ? '自动识别' : '当前使用'}</b>}</span>
                </button>
              ))}</div>
            </section>
            <aside className="employee-privacy-panel">
              <div className="employee-section-head"><div><strong>采集与隐私</strong><span>你可以在自己的账号中查看采集范围</span></div></div>
              <div className="employee-privacy-list">{(data?.collectedFields || ['应用名称', '窗口标题', '使用时长', '活跃状态', '硬件信息']).map((field) => <span key={field}><ShieldCheck size={13} />{field}</span>)}</div>
              <div className="employee-privacy-note"><strong>设备在场状态</strong><p>{activeDevice?.presence?.active ? '当前设备已记录在线使用者，60 秒无心跳将自动失效。' : '自动识别当前设备后会发送在线心跳，用于后续远程协助授权。'}</p></div>
              <div className="employee-privacy-note"><strong>采集时段</strong><p>仅在周一至周五 09:00-12:00、14:00-19:00 采集屏幕和活动数据；非工作时段自动暂停屏幕检测和录屏。</p></div><div className="employee-privacy-note"><strong>远程协助前置条件</strong><p>后续远程协助必须由你在当前设备上确认，管理员不能绕过授权。</p></div>
            </aside>
          </div>

        </section>
      </div>
      {receivedFilesOpen && (
        <div className="employee-file-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setReceivedFilesOpen(false)
            setDeleteFileTarget(null)
          }
        }}>
          <section className="employee-file-modal" role="dialog" aria-modal="true" aria-labelledby="employee-received-files-title">
            <header>
              <div><span><FileText size={19} /></span><div><strong id="employee-received-files-title">收到文件</strong><small>管理员发送给你的文件可以在这里下载或删除</small></div></div>
              <button type="button" className="employee-file-modal-close" aria-label="关闭收到文件窗口" onClick={() => { setReceivedFilesOpen(false); setDeleteFileTarget(null) }}><X size={17} /></button>
            </header>
            <div className="employee-file-modal-summary"><span>文件数量</span><b>{(data?.receivedFiles || []).length} 个</b></div>
            <div className="employee-file-modal-body">
              {status === 'success' && (data?.receivedFiles || []).length === 0 ? (
                <div className="employee-received-empty"><FileText size={28} /><strong>暂无收到文件</strong><span>管理员发送文件后会显示在这里</span></div>
              ) : (
                <div className="employee-received-list">
                  {(data?.receivedFiles || []).map((file) => (
                    <div className={`employee-received-file${deleteFileTarget?.id === file.id ? ' is-confirming' : ''}`} key={file.id}>
                      <span className="employee-received-icon"><FileText size={19} /></span>
                      <div className="employee-received-copy">
                        <strong>{file.fileName}</strong>
                        <small>{file.size < 1024 ? `${file.size} B` : file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`} · 来自 {file.uploadedByName} · {new Date(file.receivedAt).toLocaleString('zh-CN')}</small>
                      </div>
                      <a className="employee-file-action" href={`/api/portal/files/${encodeURIComponent(file.id)}/download`}><Download size={13} />下载</a>
                      <button type="button" className="employee-file-action is-danger" onClick={() => setDeleteFileTarget(file)}><Trash2 size={13} />删除</button>
                      {deleteFileTarget?.id === file.id && (
                        <div className="employee-file-delete-confirm">
                          <span>确定从接收历史中删除这个文件吗？</span>
                          <button type="button" onClick={() => setDeleteFileTarget(null)}>取消</button>
                          <button type="button" className="danger" onClick={() => removeReceivedFile(file)}>确认删除</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      <EmployeeChatModal open={chatOpen} onClose={() => setChatOpen(false)} onUnreadChange={setUnreadChat} onFileReceived={handleFileReceived} onNotificationReceived={handleNotificationReceived} onInformationCollectionReceived={handleInformationCollectionReceived} onQuestionnaireReceived={handleQuestionnaireReceived} onTodoReceived={handleTodoReceived} />
      <EmployeeNotificationModal open={notificationOpen} onClose={() => setNotificationOpen(false)} refreshKey={notificationRefreshKey} onUnreadChange={setUnreadNotifications} />
      <EmployeeInformationCollectionModal open={informationOpen} onClose={() => setInformationOpen(false)} refreshKey={informationRefreshKey} onSubmitted={() => setInformationRefreshKey((value) => value + 1)} />
      <EmployeeQuestionnaireModal open={questionnaireOpen} onClose={() => setQuestionnaireOpen(false)} refreshKey={questionnaireRefreshKey} onSubmitted={() => setQuestionnaireRefreshKey((value) => value + 1)} />
      <EmployeeTodoTaskModal open={todoOpen} onClose={() => setTodoOpen(false)} refreshKey={todoRefreshKey} onCompleted={() => setTodoRefreshKey((value) => value + 1)} />
      <EmployeeInternalConnectionsModal open={internalConnectionsOpen} onClose={() => setInternalConnectionsOpen(false)} />
      <EmployeeApprovalModal open={approvalOpen} onClose={() => setApprovalOpen(false)} />
      {presenceNotice && <div className="employee-toast">{presenceNotice}</div>}
    </main>
  )
}
