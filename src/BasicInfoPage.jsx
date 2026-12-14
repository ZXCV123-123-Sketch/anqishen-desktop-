import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronRight,
  Cpu,
  Disc,
  HardDrive,
  Info,
  LayoutGrid,
  MemoryStick,
  Monitor,
  Network,
  Search,
  ShieldCheck,
  Usb,
  Volume2,
  X,
} from 'lucide-react'
import { fetchDeviceDetail } from './api'
import OsLogo from './OsLogo'

const buildCategoryList = (device) => [
  { id: 'basic', label: '基本信息', Icon: Info },
  { id: 'os', label: '操作系统', Icon: Monitor },
  { id: 'processor', label: '处理器', Icon: Cpu },
  { id: 'memory', label: '内存', Icon: MemoryStick },
  ...(device.motherboard ? [{ id: 'motherboard', label: '主板', Icon: LayoutGrid }] : []),
  ...(device.graphics ? [{ id: 'graphics', label: '显卡', Icon: Monitor }] : []),
  ...(device.storage ? [{ id: 'storage', label: '存储器', Icon: HardDrive }] : []),
  ...(device.opticalDrives?.length ? [{ id: 'optical', label: '光盘驱动器', Icon: Disc }] : []),
  ...(device.audioDevices?.length ? [{ id: 'audio', label: '音频', Icon: Volume2 }] : []),
  ...(device.auxiliaryDevices?.length ? [{ id: 'auxiliary', label: '辅助设备', Icon: Usb }] : []),
  { id: 'network', label: '网络', Icon: Network },
]

const EXTERNAL_IDENTITY_LABELS = {
  wecom: '企业微信',
  feishu: '飞书',
  dingtalk: '钉钉',
  custom: '自定义',
}

const createPlaceholderDevice = (employee) => ({
  clientId: '读取中...',
  department: '读取中...',
  ip: employee.ip,
  mac: '读取中...',
  computerName: employee.name,
  os: '读取中...',
  clientVersion: '读取中...',
  status: '读取中...',
  model: '读取中...',
  memory: '读取中...',
  graphics: '读取中...',
  storage: '读取中...',
  processor: '读取中...',
  processorCores: [],
  audioDevices: [],
  networkType: '读取中...',
  online: Boolean(employee.online),
})

function DetailSection({ section, open, onToggle, searching }) {
  const shown = open || searching
  return (
    <div className="info-section">
      <button type="button" className="info-section-toggle" onClick={onToggle}>
        <span className="info-caret">{shown ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</span>
        <strong>{section.title}</strong>
        <span className="info-section-count">{section.items.length} 项</span>
      </button>
      {shown && (
        <div className="info-section-items">
          {section.items.map((item, index) => (
            <div className="info-tree-row" key={`${section.id}-${index}`}>
              <span className="tree-branch-mark">└</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function BasicInfoPage({ employee, dataRevision = 0, hideIpInTitle = false }) {
  const [activeCategory, setActiveCategory] = useState('basic')
  const [keyword, setKeyword] = useState('')
  const [collapsed, setCollapsed] = useState({})
  const [notice, setNotice] = useState('')
  const [device, setDevice] = useState(() => createPlaceholderDevice(employee))
  const [deviceStatus, setDeviceStatus] = useState('loading')
  const [deviceError, setDeviceError] = useState('')
  const [deviceReloadKey, setDeviceReloadKey] = useState(0)
  const noticeTimer = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    setDevice(createPlaceholderDevice(employee))
    setDeviceStatus('loading')
    setDeviceError('')
    fetchDeviceDetail(employee.id, controller.signal)
      .then((detail) => {
        const employeeOffline = employee.online === false
        setDevice({
          ...detail,
          online: employeeOffline ? false : detail.online,
          status: employeeOffline ? '当前离线' : detail.status,
          lastSeenAt: employee.presenceLastSeenAt || detail.lastSeenAt,
        })
        setDeviceStatus('success')
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setDeviceError(error.message || '设备详情加载失败')
        setDeviceStatus('error')
      })
    return () => controller.abort()
  }, [employee.id, deviceReloadKey, dataRevision])

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  const showNotice = (message) => {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2200)
  }

  const formatAgentTime = (value) => value ? new Date(value).toLocaleString('zh-CN') : '暂无'
  const categoryList = useMemo(() => buildCategoryList(device), [device])
  useEffect(() => {
    if (!categoryList.some((category) => category.id === activeCategory)) setActiveCategory('basic')
  }, [activeCategory, categoryList])
  const basicFields = useMemo(() => [
    ['客户端标识', device.clientId],
    ['所属部门', device.department],
    ...(employee.employeeNo ? [['员工编号', employee.employeeNo]] : []),
    ['IP地址', device.ip],
    ['MAC地址', device.mac],
    ['计算机名', device.computerName],
    ['电脑制造商', device.manufacturer || '暂未采集'],
    ['电脑型号', device.model || '暂未采集'],
    ['外部身份', device.externalIdentity
      ? `${EXTERNAL_IDENTITY_LABELS[device.externalIdentityType] || '外部账号'} · ${device.externalIdentity}`
      : '未绑定'],
    ['操作系统', device.os],
    ['客户端 / Agent 版本', device.agentVersion || device.clientVersion || '暂未采集'],
    ['状态', device.status],
    ['最后心跳', formatAgentTime(device.lastSeenAt)],
  ], [device])

  const sections = useMemo(() => [
    {
      id: 'os',
      title: '操作系统',
      items: [
        `系统版本：${device.os || '暂未采集'}`,
        device.architecture ? `系统架构：${device.architecture}` : null,
        `最后启动：${formatAgentTime(device.lastBootAt)}`,
      ].filter(Boolean),
    },
    {
      id: 'processor',
      title: '处理器',
      items: [
        device.processor || '暂未采集到处理器型号',
        device.processorPhysicalCores ? `物理核心：${device.processorPhysicalCores}` : null,
        device.processorLogicalProcessors ? `逻辑处理器：${device.processorLogicalProcessors}` : null,
      ].filter(Boolean),
    },
    { id: 'memory', title: '内存', items: [device.memory || '暂未采集'] },
    ...(device.motherboard ? [{ id: 'motherboard', title: '主板', items: [device.motherboard] }] : []),
    ...(device.graphics ? [{ id: 'graphics', title: '显卡', items: String(device.graphics).split(/\s+\/\s+/).filter(Boolean) }] : []),
    ...(device.storage ? [{
      id: 'storage',
      title: '存储器',
      items: String(device.storage).split(/\s+\/\s+/).filter(Boolean),
    }] : []),
    ...(device.opticalDrives?.length ? [{ id: 'optical', title: '光盘驱动器', items: device.opticalDrives }] : []),
    ...(device.audioDevices?.length ? [{ id: 'audio', title: '音频', items: device.audioDevices }] : []),
    ...(device.auxiliaryDevices?.length ? [{ id: 'auxiliary', title: '辅助设备', items: device.auxiliaryDevices }] : []),
    {
      id: 'network',
      title: '网络',
      items: [
        device.ip ? `IPv4 地址：${device.ip}` : null,
        device.mac ? `MAC 地址：${device.mac}` : null,
        `连接方式：${device.networkType || '暂未采集'}`,
      ].filter(Boolean),
    },
  ], [device])

  const normalizedKeyword = keyword.trim().toLowerCase()
  const filteredBasicFields = basicFields.filter(([label, value]) =>
    !normalizedKeyword || `${label}${value}`.toLowerCase().includes(normalizedKeyword),
  )
  const filteredSections = sections
    .filter((section) => activeCategory === 'basic' || activeCategory === section.id || normalizedKeyword)
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !normalizedKeyword || item.toLowerCase().includes(normalizedKeyword)),
    }))
    .filter((section) =>
      !normalizedKeyword || section.title.toLowerCase().includes(normalizedKeyword) || section.items.length,
    )

  const noResult = filteredBasicFields.length === 0 && filteredSections.length === 0
  const currentCategoryLabel = categoryList.find((item) => item.id === activeCategory)?.label || '基本信息'
  const showOfflineSnapshot = deviceStatus === 'success' && !device.online

  return (
    <section className={`basic-info-page${showOfflineSnapshot ? ' is-offline' : ''}`} aria-label={`${employee.name}${showOfflineSnapshot ? ' 的最后采集信息' : ' 的基本信息'}`}>
      <header className="basic-page-head">
        <span className="portrait-dot" />
        <span>{employee.name}{hideIpInTitle || !employee.ip ? '' : ` (${employee.ip})`} {showOfflineSnapshot ? '的最后采集信息' : '的基本信息'}</span>
        <span className={`device-live-pill ${device.online ? 'is-online' : ''}`}>
          <i /> {device.status}
        </span>
      </header>

      <div className="basic-page-body">
        {deviceStatus === 'error' && (
          <div className="device-data-error">
            <span>{deviceError}</span>
            <button type="button" onClick={() => setDeviceReloadKey((value) => value + 1)}>重新加载</button>
          </div>
        )}
        {showOfflineSnapshot && (
          <div className="device-offline-notice" role="status">
            <AlertTriangle size={16} />
            <div><strong>终端当前离线</strong><span>以下内容为最后一次上报的采集快照，最后心跳：{formatAgentTime(device.lastSeenAt)}，不代表终端当前实时状态。</span></div>
          </div>
        )}
        <div className="device-hero">
          <div className="device-hero-icon"><OsLogo os={device.os} size={32} /></div>
          <div className="device-hero-main">
            <h2>{employee.name}{!hideIpInTitle && employee.ip ? <span> ({employee.ip})</span> : null}</h2>
            <div className="device-hero-actions">
              <button type="button" disabled={!device.online} title={device.online ? '查看该终端的防护策略' : '终端离线，无法查看实时防护状态'} onClick={() => showNotice('正在打开该终端的防护策略')}>
                <ShieldCheck size={14} />查看防护策略
              </button>
              <button type="button" disabled={!device.online} title={device.online ? '发送通知' : '终端离线，无法发送通知'} onClick={() => showNotice('通知编辑器将在后续版本接入')}>
                <Bell size={14} />发送通知
              </button>
              <button type="button" disabled={!device.online} title={device.online ? '发起远程协助' : '终端离线，无法建立远程协助'} onClick={() => showNotice('正在建立远程协助连接')}>
                <Monitor size={14} />远程协助
              </button>
            </div>
          </div>
          <div className="device-hero-meta">
            <span><small>操作系统</small><b>{device.os}</b></span>
            <span><small>Agent 版本</small><b>{device.agentVersion || '暂未采集'}</b></span>
          </div>
        </div>

        <div className="basic-info-content">
          <nav className="hardware-nav" aria-label="设备信息分类">
            {categoryList.map(({ id, label, Icon }) => (
              <button
                type="button"
                key={id}
                className={activeCategory === id ? 'is-active' : ''}
                onClick={() => setActiveCategory(id)}
              >
                <Icon size={15} strokeWidth={1.8} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="hardware-detail">
            <div className="hardware-toolbar">
              <div className="hardware-search">
                <Search size={14} />
                <input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="在此输入关键字筛选..."
                  aria-label="筛选设备信息"
                />
                {keyword && (
                  <button type="button" onClick={() => setKeyword('')} aria-label="清除筛选">
                    <X size={13} />
                  </button>
                )}
              </div>
              <span className="hardware-result-meta">
                {normalizedKeyword ? `筛选结果 · ${filteredBasicFields.length + filteredSections.reduce((sum, section) => sum + section.items.length, 0)} 项` : currentCategoryLabel}
              </span>
            </div>

            <div className="hardware-scroll">
              {activeCategory === 'basic' && (
                <div className="basic-fields-block">
                  <div className="info-section-title">
                    <ChevronDown size={13} />
                    <strong>基本信息</strong>
                  </div>
                  <div className="basic-fields">
                    {filteredBasicFields.map(([label, value]) => (
                      <div className="basic-field-row" key={label}>
                        <span>{label}</span>
                        <b className={label === '状态' && device.online ? 'is-online' : ''}>{value}</b>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredSections.map((section) => (
                <DetailSection
                  key={section.id}
                  section={section}
                  searching={Boolean(normalizedKeyword)}
                  open={!collapsed[section.id]}
                  onToggle={() => setCollapsed((previous) => ({ ...previous, [section.id]: !previous[section.id] }))}
                />
              ))}

              {noResult && (
                <div className="hardware-empty">
                  <Search size={22} />
                  <strong>没有找到匹配的信息</strong>
                  <span>换一个关键字，或清空筛选条件后重试。</span>
                  <button type="button" onClick={() => setKeyword('')}>清空筛选</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {notice && <div className="basic-toast">{notice}</div>}
    </section>
  )
}
