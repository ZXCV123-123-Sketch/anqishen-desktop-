import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Shield, LayoutDashboard, MonitorSmartphone, ShieldCheck, Lock, AppWindow,
  Wrench, History, Globe, LineChart, FileLock2, Briefcase, Settings,
  Search, ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minus, Plus, Coffee,
  Bell, User, Network, Laptop, Building2, Users, MousePointerClick,
  CalendarDays, PanelLeftClose, PanelLeftOpen, Clock3, LogOut,
} from 'lucide-react'
import {
  brand, subnavGroups, apps,
  appUsage, minuteToClock, formatSeconds,
  AXIS_START, AXIS_END,
} from './data'
import { createDepartment as createDepartmentApi, deleteDepartment as deleteDepartmentApi, deleteEmployee as deleteEmployeeApi, fetchDepartmentClients, fetchDeviceActivity, fetchNotifications, fetchOrganizationTree, importOrganization as importOrganizationApi, updateDepartment, updateTerminal } from './api'
import { buildOrganizationIndex, collectMembers, collectTerminalNodes, findFirstTerminal, resolveDepartment } from './orgUtils'
import AdminManagementPage from './AdminManagementPage'
import AgentManagementPage from './AgentManagementPage'
import SystemConfigPage from './SystemConfigPage'
import SystemUpgradePage from './SystemUpgradePage'
import SystemLicensePage from './SystemLicensePage'
import LanInstallPage from './LanInstallPage'
import ApplicationLogPage from './ApplicationLogPage'
import ApplicationControlPage from './ApplicationControlPage'
import WebsiteControlPage from './WebsiteControlPage'
import PrintControlPage from './PrintControlPage'
import FileAuditPage from './FileAuditPage'
import UsbAuditPage from './UsbAuditPage'
import NetworkAccessPage from './NetworkAccessPage'
import UploadDownloadPage from './UploadDownloadPage'
import AiFileOperationPage from './AiFileOperationPage'
import EmployeeAccountDetailPage from './EmployeeAccountDetailPage'
import AgentCommandDialog from './AgentCommandDialog'
import RemoteFileManagerDialog, { RemoteFileManagerPanel } from './RemoteFileManagerDialog'
import FileDistributionDialog from './FileDistributionDialog'
import EmployeePortal from './EmployeePortal'
import PasswordChangePage from './PasswordChangePage'
import AuditLogPage from './AuditLogPage'
import BasicInfoPage from './BasicInfoPage'
import TerminalPortraitPage from './TerminalPortraitPage'
import PolicyCenterPage from './PolicyCenterPage'
import TodayOverviewPage from './TodayOverviewPage'
import WorkEfficiencyPage from './WorkEfficiencyPage'
import ModelAnalysisPage from './ModelAnalysisPage'
import SecurityAlertsPage from './SecurityAlertsPage'
import AttritionRiskPage from './AttritionRiskPage'
import OvertimePage from './OvertimePage'
import UnshutdownPage from './UnshutdownPage'
import TerminalUsagePage from './TerminalUsagePage'
import BehaviorWebsiteReportPage from './BehaviorWebsiteReportPage'
import BehaviorImReportPage from './BehaviorImReportPage'
import BehaviorEmailReportPage from './BehaviorEmailReportPage'
import BehaviorSearchReportPage from './BehaviorSearchReportPage'
import BehaviorPrintReportPage from './BehaviorPrintReportPage'
import BehaviorFileReportPage from './BehaviorFileReportPage'
import BehaviorUsbFileReportPage from './BehaviorUsbFileReportPage'
import BehaviorAiReportPage from './BehaviorAiReportPage'
import OfficeApplicationStandardPage from './OfficeApplicationStandardPage'
import CustomApplicationPage from './CustomApplicationPage'
import CustomUrlPage from './CustomUrlPage'
import ScreenRecordingPage from './ScreenRecordingPage'
import WindowListPage from './WindowListPage'
import ProcessListPage from './ProcessListPage'
import ServiceListPage from './ServiceListPage'
import StartupListPage from './StartupListPage'
import ScheduledTaskListPage from './ScheduledTaskListPage'
import AccountListPage from './AccountListPage'
import SoftwareListPage from './SoftwareListPage'
import DeviceListPage from './DeviceListPage'
import SharedListPage from './SharedListPage'
import DiskListPage from './DiskListPage'
import TrafficListPage from './TrafficListPage'
import CommunicationListPage from './CommunicationListPage'
import LiveScreenPage from './LiveScreenPage'
import RemoteAssistancePage from './RemoteAssistancePage'
import RealTimeChatPage from './RealTimeChatPage'
import CommunicationLogPage from './CommunicationLogPage'
import NotificationMessagePage from './NotificationMessagePage'
import PasswordResetPage from './PasswordResetPage'
import InformationCollectionPage from './InformationCollectionPage'
import QuestionnairePage from './QuestionnairePage'
import TodoTaskPage from './TodoTaskPage'
import USBStoragePage from './USBStoragePage'
import WebsiteLibraryPage from './WebsiteLibraryPage'
import InternalConnectionsPage from './InternalConnectionsPage'
import ApprovalWorkflowPage from './ApprovalWorkflowPage'
import WatermarkTemplatePage from './WatermarkTemplatePage'
import ConditionLibraryPage from './ConditionLibraryPage'
import FaceLibraryPage from './FaceLibraryPage'
import ApprovalRequestPage from './ApprovalRequestPage'
import DepartmentPage from './DepartmentPage'
import ModuleNav from './ModuleNav'
import { canViewMenuItem, getAccessibleItemForPrimary, getFirstAccessibleTarget, getVisiblePrimaryNav } from './menuAccess'
import LoginPage from './LoginPage'
import { authenticateAdmin, clearSession, readSession } from './auth'
import { DeleteDepartmentDialog, DeleteEmployeeDialog, DepartmentDialog, DepartmentDescriptionDialog, EditTextDialog, ExternalIdentityDialog, ImportOrganizationDialog, MoveNodeDialog } from './ManagementDialogs'
import OrganizationContextMenu from './OrganizationContextMenu'
import { exportClientRows, exportDepartmentTree } from './exportUtils'
import OsLogo from './OsLogo'

const ROLE_LABELS = {
  super_admin: '超级管理员',
  admin: '管理员',
  employee: '员工',
}

const IMPLEMENTED_WORKSPACE_ROUTES = new Set([
  'home:基本信息',
  'home:待审批事务',
  'home:策略集管理',
  'home:策略使用',
  'home:今日一览',
  'home:远程文件',
  'home:终端画像',
  'home:时间画像',
  'terminal:窗口列表',
  'terminal:进程列表',
  'terminal:服务列表',
  'terminal:启动项',
  'terminal:计划任务',
  'terminal:账户列表',
  'terminal:软件列表',
  'terminal:设备列表',
  'terminal:共享列表',
  'terminal:磁盘信息',
  'terminal:远程文件',
  'terminal:实时流量',
  'terminal:通信列表',
  'toolbox:实时屏幕',
  'toolbox:远程协助',
  'toolbox:实时沟通',
  'toolbox:沟通日志',
  'toolbox:通知消息',
  'toolbox:密码重置',
  'toolbox:信息收集',
  'toolbox:问卷调查',
  'toolbox:待办任务',
  'toolbox:USB存储库',
  'toolbox:网址库',
  'toolbox:内部互联区',
  'toolbox:审批流程库',
  'toolbox:水印模板',
  'toolbox:条件库',
  'toolbox:人脸库',
  'system:Agent接入管理',
  'system:系统配置',
  'system:系统升级',
  'system:系统授权',
  'system:局域网安装',
  'system:申请日志',
  'system:账户管理',
  'system:操作日志',
  'security:应用管控',
  'security:网站控制',
  'security:打印管理',
  'local-audit:文件操作',
  'local-audit:U盘使用',
  'local-audit:屏幕录像',
  'network-audit:浏览网站',
  'network-audit:电子邮件',
  'network-audit:网络访问',
  'network-audit:网络搜索',
  'network-audit:上传下载',
  'network-audit:AI调用程序',
  'network-audit:AI文件操作',
  'network-audit:豆包',
  'network-audit:千问',
  'network-audit:Deepseek',
  'network-audit:元宝',
  'network-audit:Mimo',
  'network-audit:钉钉',
  'network-audit:飞书',
  'behavior:工作效率',
  'behavior:离职风险',
  'behavior:员工加班',
  'behavior:终端未关机',
  'behavior:终端使用率',
  'behavior:模型分析',
  'behavior:安全事件告警',
  'behavior:浏览网站',
  'behavior:即时通讯',
  'behavior:邮件发送',
  'behavior:网络搜索',
  'behavior:终端打印',
  'behavior:文件操作',
  'behavior:USB文件操作',
  'behavior:AI工具使用',
  'behavior:办公应用标准',
  'behavior:自定义应用',
  'behavior:自定义网址',
])

const AI_TOOL_MENU_MAP = {
  '豆包': { tool: '豆包', pageName: '豆包' },
  '千问': { tool: '通义千问', pageName: '千问' },
  'Deepseek': { tool: 'DeepSeek', pageName: 'DeepSeek' },
  '元宝': { tool: '腾讯元宝', pageName: '元宝' },
  'Mimo': { tool: 'Mimo', pageName: 'Mimo' },
}

const IM_TOOL_MENU_MAP = {
  '钉钉': { tool: '钉钉', pageName: '钉钉' },
  '飞书': { tool: '飞书', pageName: '飞书' },
}

const NAV_ICONS = {
  home: LayoutDashboard,
  terminal: MonitorSmartphone,
  security: ShieldCheck,
  endpoint: Lock,
  apps: AppWindow,
  patch: Wrench,
  'local-audit': History,
  'network-audit': Globe,
  behavior: LineChart,
  documents: FileLock2,
  toolbox: Briefcase,
  system: Settings,
}

const STATUS_META = {
  online: { color: '#4c9a2a', label: '在线' },
  away: { color: '#f0d9a8', label: '离开' },
  offline: { color: '#b3310b', label: '离线' },
  unknown: { color: '#c7d0da', label: '无数据' },
}

const LIVE_CATEGORY_COLORS = {
  development: '#3f7edb',
  office: '#7c9f24',
  communication: '#e8a13b',
  browser: '#39b7c8',
  design: '#a25dbb',
  media: '#e06b5e',
  other: '#7183a3',
}

const mergeTimelineSegments = (segments) => segments.reduce((result, segment) => {
  const previous = result[result.length - 1]
  if (previous && previous.tone === segment.tone && Math.abs(previous.end - segment.start) < 0.02) {
    previous.end = segment.end
  } else {
    result.push({ ...segment })
  }
  return result
}, [])

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const mergeProgramSegments = (segments, maxGapMinutes = 0.3) => {
  const result = []
  ;[...segments]
    .sort((left, right) => left.start - right.start)
    .forEach((segment) => {
      const previous = result[result.length - 1]
      const sameProgram = previous && previous.appName === segment.appName && previous.category === segment.category
      if (sameProgram && segment.start - previous.end <= maxGapMinutes) {
        previous.end = Math.max(previous.end, segment.end)
      } else {
        result.push({ ...segment })
      }
    })
  return result
}

const pct = (value) => ((value - AXIS_START) / (AXIS_END - AXIS_START)) * 100

/* ------------------------------ 顶部品牌栏 ------------------------------ */
function TopBar() {
  return (
    <div className="topbar">
      <div className="topbar-brand">
        <div className="brand-mark">
          <Shield size={16} strokeWidth={2.4} />
        </div>
        <span className="brand-name">{brand.product}</span>
        <span className="brand-divider">|</span>
        <span className="brand-company">{brand.company}</span>
        <span className="brand-divider">|</span>
        <span className="brand-meta">{brand.console}</span>
        <span className="brand-divider">|</span>
        <span className="brand-meta">{brand.server}</span>
      </div>
      <div className="topbar-search">
        <Search size={13} />
        <span>快速查找功能</span>
      </div>
    </div>
  )
}

/* ------------------------------ 一级导航 ------------------------------ */
function PrimaryNav({ active, onChange, session, onLogout }) {
  const visibleItems = useMemo(() => getVisiblePrimaryNav(session), [session])
  return (
    <nav className="primary-nav">
      {visibleItems.map((item) => {
        const Icon = NAV_ICONS[item.id] || LayoutDashboard
        return (
          <button
            key={item.id}
            className={`primary-tab${active === item.id ? ' is-active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            <Icon size={15} strokeWidth={1.8} />
            <span>{item.label}</span>
          </button>
        )
      })}
      <button type="button" className="primary-quick-search" title="快速查找功能">
        <Search size={14} />
        <span>快速查找功能</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button type="button" className="primary-session" onClick={onLogout} title="退出登录">
        <span className="primary-session-avatar">{session?.displayName?.slice(0, 1) || '管'}</span>
        <span className="primary-session-copy">
          <b>{session?.displayName || '系统管理员'}</b>
          <small>{ROLE_LABELS[session?.role] || '管理员'}</small>
        </span>
        <LogOut size={14} />
      </button>
    </nav>
  )
}

/* ------------------------------ 二级导航 ------------------------------ */
function SubNav({ active, onChange }) {
  return (
    <div className="subnav">
      {subnavGroups.map((group) => (
        <div className="subnav-group" key={group.label}>
          <div className="subnav-label">{group.label}</div>
          <div className="subnav-items">
            {group.items.map((item) => (
              <button
                key={item}
                className={`subnav-item${active === item ? ' is-active' : ''}`}
                onClick={() => onChange(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------ 组织树 ------------------------------ */
function TreeNode({ node, depth, selectedId, onSelect, expanded, toggle, showIps, onContextMenu }) {
  const isLeaf = !node.children || node.children.length === 0
  const open = expanded[node.id] !== false
  const isSelected = selectedId === node.id
  const Icon = node.kind === 'company' ? Building2
    : node.kind === 'department' ? Users
      : node.kind === 'device' ? Laptop : User

  return (
    <div className="tree-node">
      <div
        className={`tree-row${isSelected ? ' is-selected' : ''}`}
        data-node-kind={node.kind}
        style={{ paddingLeft: 6 + depth * 13 }}
        onClick={() => onSelect(node)}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onSelect(node)
          onContextMenu?.(node, event)
        }}
      >
        <span
          className={`tree-caret${isLeaf ? ' is-hidden' : ''}`}
          onClick={(e) => { e.stopPropagation(); toggle(node.id) }}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </span>
        <span className={`tree-icon tone-${node.kind}`}>
          {node.os && (node.kind === 'account' || isLeaf) ? <OsLogo os={node.os} size={14} className="tree-node-os" /> : <Icon size={13} strokeWidth={1.9} />}
        </span>
        <span className="tree-name" title={node.account ? `${node.name} (@${node.account})` : node.name}>{node.name}</span>
        {(node.kind === 'employee' || node.kind === 'device') && <span className="tree-kind-badge">电脑</span>}
        {node.count && <span className="tree-count">({node.count})</span>}
        {showIps && node.ip && <span className="tree-ip">{node.ip}</span>}
        {isLeaf && <span className={`presence${node.online ? ' is-online' : ''}`} />}
      </div>
      {!isLeaf && open && (
        <div className="tree-children">
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              expanded={expanded}
              showIps={showIps}
              onContextMenu={onContextMenu}
              toggle={toggle}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function OrgPanel({ selectedId, onSelect, collapsed, onToggleCollapse, onAddDepartment, onNodeAction, onRefresh, treeData = [], loading = false, readOnly = false }) {
  const [keyword, setKeyword] = useState('')
  const [expanded, setExpanded] = useState({})
  const [showIps, setShowIps] = useState(true)
  const [onlineOnly, setOnlineOnly] = useState(false)
  const [platformFilters, setPlatformFilters] = useState([])
  const [contextMenu, setContextMenu] = useState(null)

  const toggle = (id) => setExpanded((prev) => ({ ...prev, [id]: prev[id] === false ? true : false }))


  const visibleTree = useMemo(() => {
    const platformMatchers = {
      windows: (os) => /windows|win32|win64/i.test(os),
      xinchuang: (os) => /信创|kylin|uos|uniontech|deepin|openkylin|neokylin|openeuler|统信|麒麟/i.test(os),
      mac: (os) => /mac|darwin|os\s*x/i.test(os),
      android: (os) => /android/i.test(os),
      linux: (os) => /linux/i.test(os),
    }
    const matchesPlatform = (os = '') => platformFilters.length === 0
      || platformFilters.some((platform) => platformMatchers[platform]?.(os))
    const walk = (nodes) => nodes.map((node) => {
      const children = node.children ? walk(node.children) : []
      if (node.kind === 'employee' || node.kind === 'device') {
        if (onlineOnly && !node.online) return null
        if (!matchesPlatform(node.os)) return null
        return node
      }
      if ((onlineOnly || platformFilters.length > 0) && children.length === 0 && node.kind === 'department') return null
      return { ...node, children }
    }).filter(Boolean)
    return walk(treeData)
  }, [treeData, onlineOnly, platformFilters])

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    if (!kw) return visibleTree
    const walk = (nodes) => nodes
      .map((node) => {
        const children = node.children ? walk(node.children) : []
        const hit = node.name.toLowerCase().includes(kw)
        return children.length || hit ? { ...node, children } : null
      })
      .filter(Boolean)
    return walk(visibleTree)
  }, [keyword, visibleTree])

  const collapseAll = () => {
    const collapsedState = {}
    const walk = (nodes) => nodes.forEach((node) => {
      if (node.children?.length) {
        collapsedState[node.id] = false
        walk(node.children)
      }
    })
    walk(treeData)
    setExpanded(collapsedState)
  }

  const handleContextAction = (action, node) => {
    if (action === 'toggle-ip') return setShowIps((value) => !value)
    if (action === 'toggle-online') return setOnlineOnly((value) => !value)
    if (action === 'collapse-all') return collapseAll()
    if (action === 'refresh') return onRefresh?.()
    if (action === 'platform-all') return setPlatformFilters([])
    if (action.startsWith('platform-')) {
      const platform = action.replace('platform-', '')
      return setPlatformFilters((current) => current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform])
    }
    onNodeAction?.(action, node)
  }

  if (collapsed) {
    return (
      <aside className="org-panel is-collapsed">
        <button className="icon-btn" onClick={onToggleCollapse} title="展开岗位目录">
          <PanelLeftOpen size={16} />
        </button>
        <div className="org-collapsed-text">岗位 / 员工</div>
      </aside>
    )
  }

  return (
    <aside className="org-panel">
      <div className="org-toolbar">
        <div className="org-search">
          <Search size={12} />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="在此处输入关键字搜索"
          />
        </div>
        {!readOnly && <button className="icon-btn" onClick={onAddDepartment} title="新增部门">
          <Plus size={15} />
        </button>}
        <button className="icon-btn" onClick={onToggleCollapse} title="收起岗位目录">
          <PanelLeftClose size={15} />
        </button>
      </div>
      <div className="tree-scroll">
        {loading && (
          <div className="tree-loading" aria-label="组织数据加载中">
            {Array.from({ length: 8 }).map((_, index) => (
              <span key={index} style={{ '--tree-loading-indent': `${8 + (index % 3) * 14}px` }} />
            ))}
          </div>
        )}
        {!loading && filtered.map((node) => (
          <TreeNode
            key={node.id}
            node={node}
            depth={0}
            selectedId={selectedId}
            onSelect={onSelect}
            expanded={expanded}
            showIps={showIps}
            onContextMenu={readOnly ? null : (target, event) => setContextMenu({ node: target, x: event.clientX, y: event.clientY })}
            toggle={toggle}
          />
        ))}
        {!loading && filtered.length === 0 && <div className="tree-empty">无匹配的岗位或员工</div>}
      </div>
      <div className="org-footer">
        <User size={13} />
        <span>客户端</span>
        <ChevronDown size={12} className="org-footer-caret" />
      </div>
      {contextMenu && (
        <OrganizationContextMenu
          menu={contextMenu}
          state={{ showIps, onlineOnly, platformFilters }}
          onAction={(action) => handleContextAction(action, contextMenu.node)}
          onClose={() => setContextMenu(null)}
        />
      )}
    </aside>
  )
}
/* ------------------------------ 时间轴刻度 ------------------------------ */
function ZoomControl({ zoom, onZoom, onZoomReset }) {
  return (
    <div className="zoom-ctl portrait-zoom" aria-label="时间画像缩放">
      <button type="button" className="icon-btn" onClick={() => onZoom(-0.2)} title="缩小">
        <Minus size={12} />
      </button>
      <input
        className="zoom-range"
        type="range"
        min="1"
        max="3"
        step="0.2"
        value={zoom}
        aria-label="时间画像缩放比例"
        onChange={(event) => onZoomReset(Number(event.target.value))}
      />
      <button type="button" className="icon-btn" onClick={() => onZoom(0.2)} title="放大">
        <Plus size={12} />
      </button>
    </div>
  )
}

function Ruler({ date }) {
  const dateValue = new Date(`${date}T00:00:00`)
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const dateLabel = `${weekdays[dateValue.getDay()]}，${dateValue.getFullYear()}年${dateValue.getMonth() + 1}月${dateValue.getDate()}日`
  const ticks = []
  for (let m = AXIS_START; m <= AXIS_END; m += 15) {
    const isHour = m % 60 === 0
    ticks.push(
      <div key={m} className={`ruler-tick${isHour ? ' is-hour' : ''}`} style={{ left: `${pct(m)}%` }}>
        <span className="ruler-line" />
        {isHour && <span className="ruler-label">{m / 60}</span>}
      </div>,
    )
  }
  return (
    <div className="ruler">
      <div className="ruler-head">
        <span className="date-btn" title="当前查看日期">
          <CalendarDays size={12} />
          {dateLabel}
        </span>
      </div>
      <div className="ruler-body">
        <div className="ruler-track">{ticks}</div>
      </div>
    </div>
  )
}

/* ------------------------------ 时间条 ------------------------------ */
function TrackRow({
  label, icon, summary, summaryTitle, segments, accent, onHover, hoveredKey, tall, empty,
}) {
  return (
    <div className={`track${tall ? ' is-tall' : ''}`}>
      <div className="track-head">
        <div className="track-title">
          {icon}
          <span>{label}</span>
        </div>
        <div className="track-summary" title={summaryTitle}>{summary}</div>
      </div>
      <div className="track-lane">
        <div className={`lane-inner${empty ? ' is-empty' : ''}`}>
          {!empty && segments.map((seg, idx) => {
            const key = `${label}-${idx}`
            const width = pct(seg.end) - pct(seg.start)
            const color = seg.color || STATUS_META[seg.tone]?.color || accent
            return (
              <div
                key={key}
                className={`segment${hoveredKey === key ? ' is-hovered' : ''}`}
                data-tone={seg.tone || ''}
                data-start={seg.start}
                data-end={seg.end}
                style={{
                  left: `${pct(seg.start)}%`,
                  width: `${Math.max(width, 0.22)}%`,
                  background: color,
                }}
                onMouseEnter={() => onHover({ key, label, seg })}
                onMouseLeave={() => onHover(null)}
              />
            )
          })}
          <div className="lane-grid">
            {Array.from({ length: 25 }).map((_, i) => (
              <span key={i} style={{ left: `${(i / 19) * 100}%` }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ 明细表 ------------------------------ */
function DetailTable({ rows, activeRow, onRowHover }) {
  return (
    <div className="detail-panel">
      <div className="detail-head">
        <span className="detail-cell title">标题</span>
        <span className="detail-cell">开始时间</span>
        <span className="detail-cell">持续时间</span>
      </div>
      <div className="detail-body">
        {rows.map((row, idx) => {
          const app = apps[row.appId]
          const color = row.color || app?.color || '#7a879a'
          return (
            <div
              key={idx}
              className={`detail-row${activeRow === idx ? ' is-active' : ''}`}
              onMouseEnter={() => onRowHover(idx)}
              onMouseLeave={() => onRowHover(null)}
            >
              <span className="detail-cell title">
                <i className="app-chip" style={{ background: color }} />
                <span className="ellipsis">{row.title}</span>
              </span>
              <span className="detail-cell">{row.start}</span>
              <span className="detail-cell">{formatSeconds(row.seconds)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ------------------------------ 程序占比 ------------------------------ */
function UsagePanel({ onHover, hovered, items = appUsage }) {
  return (
    <div className="usage-panel">
      <div className="usage-body">
        {items.map((item) => {
          const app = apps[item.appId]
          const key = item.key || item.appId
          const name = item.name || app?.name || '未知应用'
          const color = item.color || app?.color || '#8794a6'
          return (
            <div
              key={key}
              className={`usage-row${hovered === key ? ' is-active' : ''}`}
              onMouseEnter={() => onHover(key)}
              onMouseLeave={() => onHover(null)}
            >
              <i className="app-chip" style={{ background: color }} />
              <span className="usage-name ellipsis">{name}</span>
              <span className="usage-pct">{item.percent}%</span>
              <span className="usage-dur">{item.duration}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ------------------------------ 快照占位 ------------------------------ */
function SnapshotPanel() {
  return (
    <div className="snapshot-panel">
      <div className="snapshot-empty">
        <Clock3 size={22} strokeWidth={1.4} />
        <span>未开启审计屏幕快照</span>
      </div>
    </div>
  )
}

function WorkspaceState({ kind, message, onRetry }) {
  return (
    <section className={`workspace-state is-${kind}`}>
      <span className="workspace-state-icon">
        {kind === 'loading' ? <Clock3 size={25} /> : kind === 'empty' ? <Shield size={25} /> : <Network size={25} />}
      </span>
      <strong>{kind === 'loading' ? '数据加载中' : kind === 'empty' ? '暂无可用功能' : '数据接口连接失败'}</strong>
      <span>{message}</span>
      {kind === 'error' && <button type="button" onClick={onRetry}>重新加载</button>}
    </section>
  )
}

/* ------------------------------ 主应用 ------------------------------ */
function AdminApp({ session, onLogout }) {
  const initialMenuTarget = useMemo(() => getFirstAccessibleTarget(session), [session])
  const [primary, setPrimary] = useState(initialMenuTarget?.primary || 'home')
  const [sub, setSub] = useState(initialMenuTarget?.item || '基本信息')
  const [selectedId, setSelectedId] = useState('xiaoma')
  const [accountPreviewId, setAccountPreviewId] = useState(null)
  const [orgCollapsed, setOrgCollapsed] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [hover, setHover] = useState(null)
  const [activeRow, setActiveRow] = useState(null)
  const [usageHover, setUsageHover] = useState(null)
  const [organizationTree, setOrganizationTree] = useState([])
  const [orgStatus, setOrgStatus] = useState('loading')
  const [orgError, setOrgError] = useState('')
  const [orgReloadKey, setOrgReloadKey] = useState(0)
  const [departmentDialogOpen, setDepartmentDialogOpen] = useState(false)
  const [departmentDialogParentId, setDepartmentDialogParentId] = useState('company')
  const [importOrganizationOpen, setImportOrganizationOpen] = useState(false)
  const [deleteDepartmentNode, setDeleteDepartmentNode] = useState(null)
  const [deleteEmployeeNode, setDeleteEmployeeNode] = useState(null)
  const [editDialog, setEditDialog] = useState(null)
  const [identityDialog, setIdentityDialog] = useState(null)
  const [moveDialog, setMoveDialog] = useState(null)
  const [commandDialog, setCommandDialog] = useState(null)
  const [fileDialog, setFileDialog] = useState(null)
  const [fileDistributionDialog, setFileDistributionDialog] = useState(null)
  const [appNotice, setAppNotice] = useState('')
  const [activityDate, setActivityDate] = useState(() => localDateKey())
  const [activityData, setActivityData] = useState(null)
  const [activityStatus, setActivityStatus] = useState('idle')
  const [activityReloadKey, setActivityReloadKey] = useState(0)
  const [clockNow, setClockNow] = useState(() => new Date())
  const [notificationTotal, setNotificationTotal] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    const loadNotificationCount = () => {
      fetchNotifications(200).then((rows) => {
        if (active) setNotificationTotal(Array.isArray(rows) ? rows.length : 0)
      }).catch(() => {})
    }
    loadNotificationCount()
    const timer = window.setInterval(loadNotificationCount, 60000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (canViewMenuItem(sub, session, primary)) return
    const target = getFirstAccessibleTarget(session)
    if (!target) return
    setPrimary(target.primary)
    setSub(target.item)
  }, [primary, session, sub])

  useEffect(() => {
    const controller = new AbortController()
    setOrgStatus('loading')
    setOrgError('')
    fetchOrganizationTree(controller.signal)
      .then((tree) => {
        setOrganizationTree(tree)
        setOrgStatus('success')
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setOrgError(error.message || '组织数据加载失败')
        setOrgStatus('error')
      })
    return () => controller.abort()
  }, [orgReloadKey])

  useEffect(() => {
    if (orgStatus !== 'success') return undefined
    const refreshPresence = () => {
      fetchOrganizationTree().then(setOrganizationTree).catch(() => {})
    }
    const timer = window.setInterval(refreshPresence, 5000)
    window.addEventListener('focus', refreshPresence)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshPresence)
    }
  }, [orgStatus])

  const organizationIndex = useMemo(() => buildOrganizationIndex(organizationTree), [organizationTree])
  const rootNode = useMemo(
    () => organizationTree[0] || { id: 'company', name: '深圳市恪尽职守科技有限公司', kind: 'company', children: [] },
    [organizationTree],
  )
  const selectedNode = organizationIndex.nodeIndex[selectedId] || findFirstTerminal(organizationTree) || rootNode
  const departmentOptions = useMemo(() => {
    const options = [{ id: rootNode.id, name: rootNode.name, kind: 'company', parentId: null, depth: 0 }]
    const walk = (nodes, depth) => nodes.forEach((node) => {
      if (node.kind !== 'department') return
      options.push({ id: node.id, name: node.name, kind: node.kind, parentId: node.parentId || null, depth })
      walk(node.children || [], depth + 1)
    })
    walk(rootNode.children || [], 1)
    return options
  }, [rootNode])
  const department = resolveDepartment(selectedNode, organizationIndex.nodeIndex, organizationIndex.parentIndex, rootNode)
  const departmentMembers = collectMembers(department)
  const fallbackEmployee = { id: 'xiaoma', name: '小马', ip: '198.18.0.1', online: true, kind: 'employee' }
  const selectedAccountChildDevice = selectedNode.kind === 'account'
    ? (selectedNode.children || []).find((child) => child.kind === 'device' || child.kind === 'employee')
    : null
  const selectedAccountDevice = selectedNode.kind === 'account' && (selectedNode.currentDeviceId || selectedAccountChildDevice)
    ? {
        id: selectedNode.currentDeviceId || selectedAccountChildDevice.id,
        name: selectedNode.name,
        employeeNo: selectedNode.employeeNo || null,
        account: selectedNode.account || null,
        computerName: selectedNode.currentDeviceName || selectedAccountChildDevice?.computerName || selectedAccountChildDevice?.name || null,
        ip: selectedNode.ip || selectedAccountChildDevice?.ip,
        online: selectedNode.online ?? selectedAccountChildDevice?.online,
        presenceActive: selectedNode.presenceActive ?? null,
        presenceLastSeenAt: selectedNode.presenceLastSeenAt || null,
        kind: 'device',
        os: selectedNode.os || selectedAccountChildDevice?.os,
        capabilities: selectedNode.capabilities || selectedAccountChildDevice?.capabilities || [],
        agentVersion: selectedNode.agentVersion || selectedAccountChildDevice?.agentVersion || null,
      }
    : null
  const employee = (selectedNode.kind === 'employee' || selectedNode.kind === 'device')
    ? selectedNode
    : (selectedAccountDevice || departmentMembers[0] || fallbackEmployee)
  const todayOverviewDevices = collectTerminalNodes(selectedNode)
  const allTerminalNodes = useMemo(() => collectTerminalNodes(rootNode), [rootNode])
  const onlineTerminalCount = allTerminalNodes.filter((node) => node.online).length
  const connectionStatus = orgStatus === 'error' ? '网络异常' : orgStatus === 'loading' ? '连接中' : '网络正常'
  const statusbarTime = clockNow.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const todayOverviewScopeName = selectedNode.name || department?.name || rootNode.name
  const accountSessionInactive = selectedNode.kind === 'account' && selectedNode.online !== true
  const communicationTarget = selectedNode.kind === 'account'
    ? { id: selectedNode.id, name: selectedNode.name, departmentName: selectedNode.departmentName || department?.name || '未分组', online: selectedNode.online === true, kind: 'account' }
    : null
  const communicationLogTarget = {
    defaultScope: selectedNode.kind === 'account' ? 'employee' : selectedNode.kind === 'department' ? 'department' : selectedNode.kind === 'company' ? 'all' : 'employee',
    targetId: selectedNode.kind === 'company' ? rootNode.id : selectedNode.id,
    departmentId: selectedNode.kind === 'department' ? selectedNode.id : (selectedNode.departmentId || department?.id || null),
    employeeName: selectedNode.kind === 'account' ? selectedNode.name : (selectedNode.kind === 'employee' || selectedNode.kind === 'device') ? (selectedNode.employeeName || selectedNode.name) : null,
    departmentName: selectedNode.kind === 'department' ? selectedNode.name : (selectedNode.departmentName || department?.name || '未分组'),
  }
  const remoteFileTarget = selectedNode.kind === 'account'
    ? (selectedAccountDevice && !accountSessionInactive ? {
        id: selectedAccountDevice.id,
        name: selectedAccountDevice.computerName || selectedAccountDevice.name,
        employeeName: selectedNode.name,
        departmentName: selectedNode.departmentName || department?.name || '未分组',
        ip: selectedAccountDevice.ip,
        online: selectedAccountDevice.online,
        os: selectedAccountDevice.os,
        capabilities: selectedAccountDevice.capabilities || [],
        agentVersion: selectedAccountDevice.agentVersion || null,
      } : null)
    : (selectedNode.kind === 'employee' || selectedNode.kind === 'device') && selectedNode.online ? {
        id: selectedNode.id,
        name: selectedNode.computerName || selectedNode.name,
        employeeName: selectedNode.employeeName || selectedNode.name,
        departmentName: selectedNode.departmentName || department?.name || '未分组',
        ip: selectedNode.ip,
        online: selectedNode.online,
        os: selectedNode.os,
        capabilities: selectedNode.capabilities || [],
        agentVersion: selectedNode.agentVersion || null,
      } : null

  useEffect(() => {
    if (sub !== '时间画像' || !employee?.id) {
      setActivityData(null)
      setActivityStatus('idle')
      return undefined
    }
    let active = true
    let controller = null
    const load = async (initial = false) => {
      controller?.abort()
      controller = new AbortController()
      if (initial) {
        setActivityData(null)
        setActivityStatus('loading')
      }
      try {
        const data = await fetchDeviceActivity(employee.id, activityDate, controller.signal)
        if (!active) return
        setActivityData(data)
        setActivityStatus('success')
      } catch (error) {
        if (!active || error.name === 'AbortError') return
        if (initial) setActivityStatus('error')
      }
    }
    load(true)
    const timer = activityDate === localDateKey() ? window.setInterval(() => load(false), 10000) : null
    return () => {
      active = false
      controller?.abort()
      if (timer) window.clearInterval(timer)
    }
  }, [activityDate, activityReloadKey, employee.id, sub])

  useEffect(() => {
    if (orgStatus === 'success' && !organizationIndex.nodeIndex[selectedId]) {
      const firstTerminal = findFirstTerminal(organizationTree)
      if (firstTerminal) setSelectedId(firstTerminal.id)
    }
  }, [orgStatus, organizationTree, organizationIndex, selectedId])

  const activityDayStart = new Date(`${activityDate}T00:00:00`).getTime()
  const toActivityMinute = (value) => {
    const minute = (new Date(value).getTime() - activityDayStart) / 60000
    return Math.max(AXIS_START, Math.min(AXIS_END, minute))
  }

  const presenceCutoffMinute = activityData?.presence?.active === false && activityData.presence.lastSeenAt
    ? toActivityMinute(activityData.presence.lastSeenAt)
    : null

  const liveProgramSegments = useMemo(() => mergeProgramSegments((activityData?.activities || [])
    .map((activity) => {
      const start = toActivityMinute(activity.startedAt)
      const rawEnd = toActivityMinute(activity.endedAt)
      const end = presenceCutoffMinute == null ? rawEnd : Math.min(rawEnd, presenceCutoffMinute)
      return {
        start,
        end,
        appName: activity.appName,
        title: activity.windowTitle || activity.appName,
        category: activity.category,
        color: LIVE_CATEGORY_COLORS[activity.category] || LIVE_CATEGORY_COLORS.other,
      }
    })
    .filter((activity) => activity.end > activity.start)), [activityData, activityDate, presenceCutoffMinute])

  const liveStatusSegments = useMemo(() => {
    const now = new Date()
    const nowMinute = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
    const timelineEnd = activityDate === localDateKey(now) ? Math.min(AXIS_END, nowMinute) : AXIS_END
    const presenceEnd = presenceCutoffMinute == null ? timelineEnd : Math.min(timelineEnd, presenceCutoffMinute)
    if (timelineEnd <= AXIS_START) return []
    const heartbeats = [...(activityData?.heartbeats || [])]
      .filter((heartbeat) => toActivityMinute(heartbeat.receivedAt) <= presenceEnd)
      .sort((left, right) => new Date(left.receivedAt) - new Date(right.receivedAt))
    const segments = []
    if (!heartbeats.length) {
      if (presenceEnd > AXIS_START) segments.push({ start: AXIS_START, end: presenceEnd, tone: 'unknown', label: '无数据' })
      if (timelineEnd > presenceEnd) segments.push({ start: presenceEnd, end: timelineEnd, tone: 'offline', label: '离线' })
      return mergeTimelineSegments(segments)
    }
    let cursor = AXIS_START
    heartbeats.forEach((heartbeat, index) => {
      const start = toActivityMinute(heartbeat.receivedAt)
      if (start > presenceEnd) return
      if (start > cursor) segments.push({ start: cursor, end: start, tone: segments.length ? 'offline' : 'unknown', label: segments.length ? '离线' : '无数据' })
      const next = heartbeats[index + 1]
      const nextMinute = next ? Math.min(presenceEnd, toActivityMinute(next.receivedAt)) : presenceEnd
      const holdUntil = Math.min(presenceEnd, start + 1.5)
      const end = Math.max(start, Math.min(holdUntil, nextMinute))
      if (end > start) segments.push({ start, end, tone: heartbeat.active ? 'online' : 'away', label: heartbeat.active ? '在线' : '离开' })
      cursor = Math.max(cursor, end)
    })
    if (cursor < presenceEnd) segments.push({ start: cursor, end: presenceEnd, tone: 'offline', label: '离线' })
    if (timelineEnd > presenceEnd) segments.push({ start: presenceEnd, end: timelineEnd, tone: 'offline', label: '离线' })
    return mergeTimelineSegments(segments)
  }, [activityData, activityDate, presenceCutoffMinute])

  const programSegments = liveProgramSegments
  const officeSegments = useMemo(() => liveProgramSegments.filter((seg) => seg.category === 'office'), [liveProgramSegments])
  const webSegments = useMemo(() => liveProgramSegments.filter((seg) => seg.category === 'browser'), [liveProgramSegments])
  const statusSegments = liveStatusSegments

  const liveRows = useMemo(() => [...liveProgramSegments]
    .sort((left, right) => right.start - left.start)
    .map((segment) => ({
      title: segment.title,
      start: minuteToClock(segment.start),
      seconds: Math.max(1, Math.round((segment.end - segment.start) * 60)),
      color: segment.color,
    })), [liveProgramSegments])

  const liveUsage = useMemo(() => {
    const groups = new Map()
    liveProgramSegments.forEach((segment) => {
      const current = groups.get(segment.appName) || { name: segment.appName, seconds: 0, color: segment.color }
      current.seconds += Math.max(1, Math.round((segment.end - segment.start) * 60))
      groups.set(segment.appName, current)
    })
    const total = [...groups.values()].reduce((sum, item) => sum + item.seconds, 0) || 1
    return [...groups.values()]
      .sort((left, right) => right.seconds - left.seconds)
      .map((item) => ({
        key: item.name,
        name: item.name,
        color: item.color,
        percent: Math.round((item.seconds / total) * 100),
        duration: formatSeconds(item.seconds),
      }))
  }, [liveProgramSegments])

  const sumMinutes = (list) => list.reduce((acc, seg) => acc + (seg.end - seg.start), 0)
  const fmtDuration = (mins) => {
    if (mins <= 0) return '0秒'
    if (mins < 1) return `${Math.round(mins * 60)}秒`
    const h = Math.floor(mins / 60)
    const m = Math.round(mins % 60)
    if (!h) return `${m}分`
    return `${h}小时${m}分`
  }
  const fmtMinutes = (mins) => `累计时长：${fmtDuration(mins)}`
  const statusOnlineMinutes = sumMinutes(statusSegments.filter((segment) => segment.tone === 'online'))
  const statusAwayMinutes = sumMinutes(statusSegments.filter((segment) => segment.tone === 'away'))
  const statusOfflineMinutes = sumMinutes(statusSegments.filter((segment) => segment.tone === 'offline'))
  const statusUnknownMinutes = sumMinutes(statusSegments.filter((segment) => segment.tone === 'unknown'))
  const statusPresenceMinutes = statusOnlineMinutes + statusAwayMinutes
  const statusSummaryTitle = `在线 ${fmtDuration(statusOnlineMinutes)} + 离开 ${fmtDuration(statusAwayMinutes)}；离线 ${fmtDuration(statusOfflineMinutes)}、无数据 ${fmtDuration(statusUnknownMinutes)} 不计入在岗时长。`

  const appNoticeTimer = useRef(null)
  useEffect(() => () => window.clearTimeout(appNoticeTimer.current), [])

  const showAppNotice = (message) => {
    setAppNotice(message)
    window.clearTimeout(appNoticeTimer.current)
    appNoticeTimer.current = window.setTimeout(() => setAppNotice(''), 2600)
  }

  const handleConfirmDeleteEmployee = async (node) => {
    const parent = organizationIndex.parentIndex[node.id]
    await deleteEmployeeApi(node.id)
    setSelectedId(parent?.id || 'ungrouped')
    setOrgReloadKey((value) => value + 1)
    showAppNotice(`已删除用户「${node.name}」`)
  }

  const handleNodeAction = async (action, node) => {
    const accountScopedActions = new Set([
      'view-account', 'manage-account', 'move-node', 'delete-employee',
      'toggle-ip', 'toggle-online', 'platform-all', 'platform-windows', 'platform-xinchuang',
      'platform-mac', 'platform-android', 'platform-linux', 'collapse-all', 'refresh', 'distribute-file',
    ])
    let actionNode = node
    if (node.kind === 'account' && !accountScopedActions.has(action)) {
      let latestNode = node
      try {
        const latestTree = await fetchOrganizationTree()
        setOrganizationTree(latestTree)
        latestNode = buildOrganizationIndex(latestTree).nodeIndex[node.id] || node
      } catch {}
      if (!latestNode.currentDeviceId) {
        showAppNotice(`员工「${latestNode.name}」尚未登录桌面端，暂时无法执行终端操作`)
        return
      }
      actionNode = {
        ...latestNode,
        id: latestNode.currentDeviceId,
        kind: 'device',
        name: latestNode.currentDeviceName || latestNode.name,
        employeeName: latestNode.name,
        employeeNo: latestNode.employeeNo || null,
        departmentName: latestNode.departmentName || null,
        accountId: latestNode.id,
        capabilities: latestNode.capabilities || [],
      }
    }
    const placeholderActions = {
      'view-policy': '防护策略页面将在安全策略模块接入',
      'realtime-chat': '实时沟通将在工具箱模块接入',
      'remote-assist': '远程协助将在工具箱模块接入',
      'ssh': 'SSH 连接将在远程运维模块接入',
      'wake-client': '尝试开机需要网络唤醒与 Agent 支持',
      'uninstall-client': '卸载客户端将在安装包管理中接入',
      'temporary-password': '临时管理密码将在身份与授权模块接入',
      'issue-password': '下发管理密码将在身份与授权模块接入',
      'extract-logs': '日志提取将在 Agent 日志管理中接入',
      'access-code': '上机码将在终端准入模块接入',
      'open-access': '开放上机将在终端准入模块接入',
      'close-access': '立即下机将在终端准入模块接入',
      'batch-operation': '请在客户端列表中勾选需要批量操作的用户',
    }
    if (action === 'view-account') {
      setSelectedId(node.id)
      setPrimary('home')
      setSub('基本信息')
      setAccountPreviewId(node.id)
      return
    }
    if (action === 'manage-account') {
      setAccountPreviewId(null)
      setPrimary('system')
      setSub('账户管理')
      return
    }
    if (action === 'notify' || action === 'remind-client') {
      if (Array.isArray(actionNode.capabilities) && actionNode.capabilities.length && !actionNode.capabilities.includes('notify')) {
        showAppNotice('当前电脑系统暂不支持发送桌面提醒')
        return
      }
      setCommandDialog({ node: actionNode, type: 'notify' })
      return
    }
    if (action === 'distribute-file') {
      setFileDistributionDialog({
        initialDepartmentId: node.kind === 'department' ? node.id : null,
        initialEmployeeId: node.kind !== 'department' ? node.id : null,
      })
      return
    }    if (action === 'remote-file') {
      setFileDialog({ node: actionNode })
      return
    }
    const remoteCommandActions = {
      'shutdown-client': { type: 'shutdown', capability: 'shutdown' },
      'restart-client': { type: 'restart', capability: 'restart' },
      'lock-computer': { type: 'lock', capability: 'lock' },
      'unlock-computer': { type: 'unlock', capability: 'unlock' },
    }
    if (remoteCommandActions[action]) {
      const commandAction = remoteCommandActions[action]
      if (Array.isArray(actionNode.capabilities) && actionNode.capabilities.length && !actionNode.capabilities.includes(commandAction.capability)) {
        showAppNotice('当前电脑系统暂不支持该远程操作')
        return
      }
      setCommandDialog({ node: actionNode, type: commandAction.type })
      return
    }
    if (placeholderActions[action]) return showAppNotice(placeholderActions[action])
    if (action === 'rename-client') return setEditDialog({ type: 'client-name', node: actionNode })
    if (action === 'rename-computer') return setEditDialog({ type: 'computer-name', node: actionNode })
    if (action === 'rename-department') return setEditDialog({ type: 'department-name', node })
    if (action === 'edit-department-description') return setEditDialog({ type: 'department-description', node })
    if (action === 'move-node') return setMoveDialog({ node })
    if (action === 'bind-identity') return setIdentityDialog({ node: actionNode })
    if (action === 'delete-employee') return setDeleteEmployeeNode(node)
    if (action === 'delete-department') return setDeleteDepartmentNode(node)
    if (action === 'import-organization') return setImportOrganizationOpen(true)
    if (action === 'new-department') {
      setDepartmentDialogParentId(node.kind === 'department' ? node.id : 'company')
      setDepartmentDialogOpen(true)
      return
    }
    if (action === 'export-clients') {
      try {
        const result = await fetchDepartmentClients(node.id)
        exportClientRows(node.name, result.clients)
        showAppNotice(`已导出「${node.name}」客户端信息`)
      } catch (error) { showAppNotice(error.message || '导出失败') }
      return
    }
    if (action === 'export-departments') {
      exportDepartmentTree(organizationTree)
      showAppNotice('已导出部门信息')
    }
  }

  const handleEditSubmit = async (value) => {
    const { type, node } = editDialog
    if (type === 'department-name') {
      await updateDepartment(node.id, { name: value })
    } else if (type === 'department-description') {
      await updateDepartment(node.id, { description: value })
    } else if (type === 'client-name') {
      await updateTerminal(node.id, { name: value })
    } else if (type === 'computer-name') {
      await updateTerminal(node.id, { computerName: value })
    }
    setOrgReloadKey((count) => count + 1)
    showAppNotice('修改已保存')
  }

  const handleExternalIdentitySubmit = async ({ type, value }) => {
    await updateTerminal(identityDialog.node.id, {
      externalIdentityType: type || null,
      externalIdentity: value || null,
    })
    setOrgReloadKey((count) => count + 1)
    showAppNotice(value ? '外部身份已绑定' : '外部身份已解绑')
  }

  const handleMoveSubmit = async (targetId) => {
    const { node } = moveDialog
    if (node.kind === 'department') await updateDepartment(node.id, { parentId: targetId })
    else await updateTerminal(node.id, { departmentId: targetId })
    setOrgReloadKey((count) => count + 1)
    showAppNotice('移动已完成')
  }

  const handleConfirmDeleteDepartment = async (node) => {
    const result = await deleteDepartmentApi(node.id)
    setSelectedId('ungrouped')
    setPrimary('home')
    setSub('基本信息')
    setOrgReloadKey((count) => count + 1)
    showAppNotice(`已删除岗位「${node.name}」，${result.movedEmployeeCount} 名员工已移至未分组`)
  }

  const handleImportOrganization = async (rows) => {
    const result = await importOrganizationApi(rows)
    setOrgReloadKey((value) => value + 1)
    return result
  }

  const handleCreateDepartment = async (values) => {
    const created = await createDepartmentApi(values)
    setSelectedId(created.id)
    setSub('基本信息')
    setOrgReloadKey((value) => value + 1)
    return created
  }

  const handleSelect = (node) => {
    // 切换组织节点时只更新当前数据对象，保持用户正在查看的功能模块。
    setAccountPreviewId(null)
    setSelectedId(node.id)
    if (node.kind !== 'account') return

    const hasCurrentDevice = node.currentDeviceId || (node.children || []).some((child) => child.kind === 'device' || child.kind === 'employee')
    if (!hasCurrentDevice) {
      fetchOrganizationTree().then(setOrganizationTree).catch(() => {})
    }
  }

  const hoveredKey = hover?.key
  const isDevice = employee.kind === 'device'
  const todayActivityDate = localDateKey()
  const changeActivityDate = (offset) => {
    const target = new Date(`${activityDate}T12:00:00`)
    target.setDate(target.getDate() + offset)
    const nextDate = localDateKey(target)
    if (nextDate <= todayActivityDate) setActivityDate(nextDate)
  }
  const selectActivityDate = (value) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value <= todayActivityDate) setActivityDate(value)
  }

  return (
    <div className="app-shell">
      <PrimaryNav active={primary} onChange={(id) => {
        const nextSub = getAccessibleItemForPrimary(id, session)
        if (!nextSub) return
        setPrimary(id)
        setSub(nextSub)
        if (id !== 'home' && selectedNode.kind !== 'department' && selectedNode.kind !== 'company' && department?.id) setSelectedId(department.id)
      }} session={session} onLogout={onLogout} />
      <ModuleNav activePrimary={primary} activeItem={sub} session={session} onChange={(item) => setSub(item)} />

      <div className="workspace">
        <OrgPanel
          selectedId={selectedId}
          onSelect={handleSelect}
          collapsed={orgCollapsed}
          onToggleCollapse={() => setOrgCollapsed((v) => !v)}
          onAddDepartment={() => {
            setDepartmentDialogParentId(department?.id || 'company')
            setDepartmentDialogOpen(true)
          }}
          onNodeAction={handleNodeAction}
          onRefresh={() => setOrgReloadKey((value) => value + 1)}
          treeData={organizationTree}
          loading={orgStatus === 'loading'}
        />

        {!canViewMenuItem(sub, session, primary) ? (
          <WorkspaceState kind="empty" message="当前账号尚未分配可访问的功能，请联系超级管理员。" />
        ) : !IMPLEMENTED_WORKSPACE_ROUTES.has(`${primary}:${sub}`) ? (
          <WorkspaceState kind="empty" message={`「${sub}」功能尚未接入，当前不会展示与员工无关的部门列表。`} />
        ) : orgStatus === 'loading' ? (
          <WorkspaceState kind="loading" message="正在加载组织与设备数据..." />
        ) : orgStatus === 'error' ? (
          <WorkspaceState kind="error" message={orgError} onRetry={() => setOrgReloadKey((value) => value + 1)} />
        ) : accountSessionInactive && (primary === 'terminal' || sub === '远程文件' || sub === '终端画像' || sub === '实时屏幕' || sub === '远程协助') ? (
          <WorkspaceState kind="empty" message={`员工「${selectedNode.name}」已退出登录，终端信息已停止展示。员工重新登录后才能查看。`} />
        ) : primary === 'terminal' && sub === '窗口列表' ? (
          <WindowListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '进程列表' ? (
          <ProcessListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '服务列表' ? (
          <ServiceListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '启动项' ? (
          <StartupListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '计划任务' ? (
          <ScheduledTaskListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '账户列表' ? (
          <AccountListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '软件列表' ? (
          <SoftwareListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '设备列表' ? (
          <DeviceListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '共享列表' ? (
          <SharedListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '磁盘信息' ? (
          <DiskListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '实时流量' ? (
          <TrafficListPage device={remoteFileTarget} />
        ) : primary === 'terminal' && sub === '通信列表' ? (
          <CommunicationListPage device={remoteFileTarget} />
        ) : primary === 'toolbox' && sub === '实时屏幕' ? (
          <LiveScreenPage device={remoteFileTarget} />
        ) : primary === 'toolbox' && sub === '远程协助' ? (
          <RemoteAssistancePage device={remoteFileTarget} />
        ) : primary === 'toolbox' && sub === '实时沟通' ? (
          <RealTimeChatPage target={communicationTarget} selectedKind={selectedNode.kind} selectedName={selectedNode.name} />
        ) : primary === 'toolbox' && sub === '沟通日志' ? (
          <CommunicationLogPage scopeTarget={communicationLogTarget} />
        ) : primary === 'toolbox' && sub === '通知消息' ? (
          <NotificationMessagePage />
        ) : primary === 'toolbox' && sub === '密码重置' ? (
          <PasswordResetPage selectedNode={selectedNode} />
        ) : primary === 'toolbox' && sub === '信息收集' ? (
          <InformationCollectionPage />
        ) : primary === 'toolbox' && sub === '问卷调查' ? (
          <QuestionnairePage />
        ) : primary === 'toolbox' && sub === '待办任务' ? (
          <TodoTaskPage />
        ) : primary === 'toolbox' && sub === 'USB存储库' ? (
          <USBStoragePage />
        ) : primary === 'toolbox' && sub === '网址库' ? (
          <WebsiteLibraryPage />
        ) : primary === 'toolbox' && sub === '内部互联区' ? (
          <InternalConnectionsPage />
        ) : primary === 'toolbox' && sub === '审批流程库' ? (
          <ApprovalWorkflowPage />
        ) : primary === 'toolbox' && sub === '水印模板' ? (
          <WatermarkTemplatePage />
        ) : primary === 'toolbox' && sub === '条件库' ? (
          <ConditionLibraryPage />
        ) : primary === 'toolbox' && sub === '人脸库' ? (
          <FaceLibraryPage />
        ) : primary === 'system' && sub === 'Agent接入管理' ? (
          <AgentManagementPage />
        ) : primary === 'system' && sub === '系统配置' ? (
          <SystemConfigPage onOrganizationChanged={() => setOrgReloadKey((value) => value + 1)} />
        ) : primary === 'system' && sub === '系统升级' ? (
          <SystemUpgradePage />
        ) : primary === 'system' && sub === '系统授权' ? (
          <SystemLicensePage />
        ) : primary === 'system' && sub === '局域网安装' ? (
          <LanInstallPage />
        ) : primary === 'system' && sub === '申请日志' ? (
          <ApplicationLogPage />
        ) : primary === 'system' && sub === '账户管理' ? (
          <AdminManagementPage session={session} onSessionExpired={onLogout} />
        ) : primary === 'system' && sub === '操作日志' ? (
          <AuditLogPage />
        ) : primary === 'security' && sub === '应用管控' ? (
          <ApplicationControlPage onOpenPolicyManager={() => { setPrimary('home'); setSub('策略集管理') }} />
        ) : primary === 'security' && sub === '网站控制' ? (
          <WebsiteControlPage onOpenPolicyManager={() => { setPrimary('home'); setSub('策略集管理') }} />
        ) : primary === 'security' && sub === '打印管理' ? (
          <PrintControlPage onOpenPolicyManager={() => { setPrimary('home'); setSub('策略集管理') }} />
        ) : primary === 'local-audit' && sub === '文件操作' ? (
          <FileAuditPage onOpenPolicyManager={() => { setPrimary('home'); setSub('策略集管理') }} />
        ) : primary === 'local-audit' && sub === 'U盘使用' ? (
          <UsbAuditPage onOpenPolicyManager={() => { setPrimary('home'); setSub('策略集管理') }} />
        ) : primary === 'local-audit' && sub === '屏幕录像' ? (
          <ScreenRecordingPage scopeNode={selectedNode} devices={todayOverviewDevices} />
        ) : primary === 'network-audit' && (sub === '浏览网站' || sub === '电子邮件' || sub === '网络访问' || sub === '网络搜索' || sub === 'AI调用程序' || Boolean(AI_TOOL_MENU_MAP[sub]) || Boolean(IM_TOOL_MENU_MAP[sub])) ? (
          <NetworkAccessPage scopeNode={selectedNode} mode={sub === '网络搜索' ? 'search' : sub === '浏览网站' ? 'website' : sub === '电子邮件' ? 'email' : sub === 'AI调用程序' ? 'ai' : AI_TOOL_MENU_MAP[sub] ? 'ai-tool' : IM_TOOL_MENU_MAP[sub] ? 'im-tool' : 'access'} aiTool={AI_TOOL_MENU_MAP[sub]?.tool || ''} aiPageName={AI_TOOL_MENU_MAP[sub]?.pageName || ''} imTool={IM_TOOL_MENU_MAP[sub]?.tool || ''} imPageName={IM_TOOL_MENU_MAP[sub]?.pageName || ''} />
        ) : primary === 'network-audit' && sub === '上传下载' ? (
          <UploadDownloadPage scopeNode={selectedNode} />
        ) : primary === 'network-audit' && sub === 'AI文件操作' ? (
          <AiFileOperationPage scopeNode={selectedNode} />
        ) : sub === '基本信息' && selectedNode.kind === 'account' ? (
          accountPreviewId === selectedNode.id
            ? <EmployeeAccountDetailPage account={selectedNode} onManage={() => { setAccountPreviewId(null); setPrimary('system'); setSub('账户管理') }} />
            : selectedAccountDevice
              ? <BasicInfoPage employee={selectedAccountDevice} dataRevision={orgReloadKey} hideIpInTitle />
              : <WorkspaceState kind="empty" message="该员工当前未登录桌面端，暂无可展示的电脑信息。" />
        ) : sub === '基本信息' && (selectedNode.kind === 'employee' || selectedNode.kind === 'device') ? (
          <BasicInfoPage employee={employee} dataRevision={orgReloadKey} onDeleteEmployee={() => setDeleteEmployeeNode(employee)} />
        ) : sub === '基本信息' ? (
          <DepartmentPage department={department} departments={departmentOptions} dataRevision={orgReloadKey} onOpenEmployee={setSelectedId} onDeleteDepartment={() => setDeleteDepartmentNode(department)} onDataChanged={() => setOrgReloadKey((value) => value + 1)} />
        ) : sub === '待审批事务' ? (
          <ApprovalRequestPage />
        ) : sub === '策略集管理' ? (
          <PolicyCenterPage mode="manage" />
        ) : sub === '策略使用' ? (
          <PolicyCenterPage mode="usage" />
        ) : sub === '今日一览' ? (
          <TodayOverviewPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '工作效率' ? (
          <WorkEfficiencyPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '离职风险' ? (
          <AttritionRiskPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '员工加班' ? (
          <OvertimePage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '终端未关机' ? (
          <UnshutdownPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '终端使用率' ? (
          <TerminalUsagePage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '安全事件告警' ? (
          <SecurityAlertsPage session={session} scopeName={todayOverviewScopeName} devices={todayOverviewDevices} />
        ) : primary === 'behavior' && sub === '模型分析' ? (
          <ModelAnalysisPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '浏览网站' ? (
          <BehaviorWebsiteReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '即时通讯' ? (
          <BehaviorImReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '邮件发送' ? (
          <BehaviorEmailReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '网络搜索' ? (
          <BehaviorSearchReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '终端打印' ? (
          <BehaviorPrintReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '文件操作' ? (
          <BehaviorFileReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === 'USB文件操作' ? (
          <BehaviorUsbFileReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === 'AI工具使用' ? (
          <BehaviorAiReportPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '办公应用标准' ? (
          <OfficeApplicationStandardPage devices={todayOverviewDevices} scopeName={todayOverviewScopeName} />
        ) : primary === 'behavior' && sub === '自定义应用' ? (
          <CustomApplicationPage />
        ) : primary === 'behavior' && sub === '自定义网址' ? (
          <CustomUrlPage />
        ) : sub === '远程文件' ? (
          remoteFileTarget
            ? <RemoteFileManagerPanel key={remoteFileTarget.id} device={remoteFileTarget} embedded />
            : <WorkspaceState kind="empty" message="请先在左侧选择一台已登录 Agent 的员工电脑，再进行远程文件管理。" />
        ) : sub === '终端画像' ? (
          <TerminalPortraitPage employee={employee} />
        ) : sub === '时间画像' && activityStatus === 'loading' ? (
          <WorkspaceState kind="loading" message="正在加载该终端的时间画像..." />
        ) : sub === '时间画像' && activityStatus === 'error' ? (
          <WorkspaceState kind="error" message="时间画像数据加载失败，请确认 Agent 在线后重试。" onRetry={() => setActivityReloadKey((value) => value + 1)} />
        ) : sub === '时间画像' ? (
        <section className="portrait">
          <header className="portrait-head">
            <div className="portrait-title">
              <span className="portrait-dot" />
              <span>
                位于&nbsp;<b>{employee.name}</b>&nbsp;({employee.ip})&nbsp;上的时间画像
              </span>
              {isDevice && <span className="portrait-tag">终端设备</span>}
              <span className="portrait-sampling-note"><Clock3 size={11} />{activityData?.presence?.active === false ? '员工已退出，停止采集' : `状态每 30 秒采样 · 程序每 10 秒采样${activityDate === todayActivityDate ? ' · 每 10 秒刷新' : ' · 历史数据'}`}</span>
            </div>
            {hover ? (
              <div className="track-tip">
                <b>{hover.seg.tone ? STATUS_META[hover.seg.tone].label : (hover.seg.appName || apps[hover.seg.appId]?.name || '程序')}</b>
                <span>{minuteToClock(hover.seg.start)} - {minuteToClock(hover.seg.end)}</span>
                <span>{formatSeconds(Math.max(1, Math.round((hover.seg.end - hover.seg.start) * 60)))}</span>
              </div>
            ) : null}
            <div className="portrait-actions">
              <div className="portrait-date-nav" aria-label="时间画像日期选择">
                <button type="button" className="icon-btn" title="前一天" onClick={() => changeActivityDate(-1)}>
                  <ChevronLeft size={14} />
                </button>
                <CalendarDays size={13} />
                <input
                  type="date"
                  aria-label="选择时间画像日期"
                  value={activityDate}
                  max={todayActivityDate}
                  onChange={(event) => selectActivityDate(event.target.value)}
                />
                <button type="button" className="icon-btn" title="后一天" disabled={activityDate >= todayActivityDate} onClick={() => changeActivityDate(1)}>
                  <ChevronRight size={14} />
                </button>
                {activityDate !== todayActivityDate && (
                  <button type="button" className="portrait-today" onClick={() => setActivityDate(todayActivityDate)}>今天</button>
                )}
              </div>
              <ZoomControl
                zoom={zoom}
                onZoom={(delta) => setZoom((z) => Math.min(3, Math.max(1, +(z + delta).toFixed(1))))}
                onZoomReset={setZoom}
              />
              <button className="icon-btn portrait-full" title="全屏">
                <Maximize2 size={14} />
              </button>
            </div>
          </header>
          {activityData?.presence && !activityData.presence.active && (
            <div className="portrait-tracking-stopped">
              <Clock3 size={15} />
              <div><strong>员工已退出登录</strong><span>从 {new Date(activityData.presence.lastSeenAt).toLocaleString('zh-CN', { hour12: false })} 起停止记录新的时间画像数据，当前展示的是退出前的历史记录。</span></div>
            </div>
          )}

          <div className="timeline-scroll">
            <div className="timeline" style={{ '--zoom': zoom }}>
              <Ruler date={activityDate} />

              <TrackRow
                label="状态"
                tall
                icon={<span className="track-dot" style={{ background: '#4c9a2a' }} />}
                summary={`在岗 ${fmtDuration(statusPresenceMinutes)}`}
                summaryTitle={statusSummaryTitle}
                segments={statusSegments}
                accent="#4c9a2a"
                onHover={setHover}
                hoveredKey={hoveredKey}
              />
              <TrackRow
                label="程序"
                tall
                icon={<span className="track-dot" style={{ background: '#286bd5' }} />}
                summary={fmtMinutes(sumMinutes(programSegments))}
                segments={programSegments}
                accent="#286bd5"
                onHover={setHover}
                hoveredKey={hoveredKey}
              />
              <TrackRow
                label="办公"
                icon={<Coffee size={13} strokeWidth={1.8} className="track-icon" />}
                summary={fmtMinutes(sumMinutes(officeSegments))}
                segments={officeSegments}
                accent="#b08a3e"
                onHover={setHover}
                hoveredKey={hoveredKey}
                empty={officeSegments.length === 0}
              />
              <TrackRow
                label="网页"
                icon={<Globe size={13} strokeWidth={1.8} className="track-icon" />}
                summary={fmtMinutes(sumMinutes(webSegments))}
                segments={webSegments}
                accent="#49c9d5"
                onHover={setHover}
                hoveredKey={hoveredKey}
                empty={webSegments.length === 0}
              />
            </div>
          </div>

          <div className="bottom-grid">
            <DetailTable
              rows={liveRows}
              activeRow={activeRow}
              onRowHover={setActiveRow}
            />
            <UsagePanel onHover={setUsageHover} hovered={usageHover} items={liveUsage} />
            <SnapshotPanel />
          </div>
        </section>
        ) : null}
      </div>

      {departmentDialogOpen && (
        <DepartmentDialog
          departments={departmentOptions}
          defaultParentId={departmentDialogParentId}
          onSubmit={handleCreateDepartment}
          onClose={() => setDepartmentDialogOpen(false)}
        />
      )}

      {importOrganizationOpen && (
        <ImportOrganizationDialog
          onSubmit={handleImportOrganization}
          onImported={(result) => showAppNotice(`已导入 ${result.departmentsCreated} 个岗位、${result.devicesCreated} 个用户`)}
          onClose={() => setImportOrganizationOpen(false)}
        />
      )}

      {editDialog?.type === 'department-description' && (
        <DepartmentDescriptionDialog
          department={editDialog.node}
          onSubmit={handleEditSubmit}
          onClose={() => setEditDialog(null)}
        />
      )}

      {editDialog && editDialog.type !== 'department-description' && (
        <EditTextDialog
          title={editDialog.type === 'department-name' ? '修改部门名' : editDialog.type === 'computer-name' ? '修改计算机名' : '修改客户端名'}
          label={editDialog.type === 'department-name' ? '部门名称' : editDialog.type === 'computer-name' ? '计算机名' : '客户端名称'}
          initialValue={editDialog.type === 'department-name' ? editDialog.node.name : editDialog.type === 'computer-name' ? (editDialog.node.computerName || editDialog.node.name) : editDialog.node.name}
          onSubmit={handleEditSubmit}
          onClose={() => setEditDialog(null)}
        />
      )}

      {identityDialog && (
        <ExternalIdentityDialog
          node={identityDialog.node}
          onSubmit={handleExternalIdentitySubmit}
          onClose={() => setIdentityDialog(null)}
        />
      )}

      {moveDialog && (
        <MoveNodeDialog
          node={moveDialog.node}
          departments={departmentOptions}
          onSubmit={handleMoveSubmit}
          onClose={() => setMoveDialog(null)}
        />
      )}

      {deleteDepartmentNode && (
        <DeleteDepartmentDialog
          department={deleteDepartmentNode}
          onConfirm={handleConfirmDeleteDepartment}
          onClose={() => setDeleteDepartmentNode(null)}
        />
      )}

      {deleteEmployeeNode && (
        <DeleteEmployeeDialog
          employee={deleteEmployeeNode}
          onConfirm={handleConfirmDeleteEmployee}
          onClose={() => setDeleteEmployeeNode(null)}
        />
      )}

      {commandDialog && (
        <AgentCommandDialog
          device={commandDialog.node}
          type={commandDialog.type}
          onClose={() => setCommandDialog(null)}
        />
      )}

      {fileDialog && (
        <RemoteFileManagerDialog
          device={fileDialog.node}
          onClose={() => setFileDialog(null)}
        />
      )}
      {fileDistributionDialog && (
        <FileDistributionDialog
          initialDepartmentId={fileDistributionDialog.initialDepartmentId}
          initialEmployeeId={fileDistributionDialog.initialEmployeeId}
          onClose={() => setFileDistributionDialog(null)}
        />
      )}

      {appNotice && <div className="app-toast">{appNotice}</div>}

      <footer className="statusbar">
        <span className="statusbar-item">
          <User size={11} /> 客户端 {onlineTerminalCount}/{allTerminalNodes.length}
        </span>
        <span className="statusbar-spacer" />
        <span className="statusbar-item">
          <MousePointerClick size={11} /> 通知中心 {notificationTotal}
        </span>
        <span className="statusbar-item">
          <Network size={11} /> {connectionStatus}
        </span>
        <span className="statusbar-item">
          <Bell size={11} /> {statusbarTime}
        </span>
      </footer>
    </div>
  )
}















export default function App() {
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    let active = true
    readSession()
      .then((user) => { if (active) setSession(user) })
      .catch(() => { if (active) setSession(null) })
      .finally(() => { if (active) setAuthReady(true) })
    return () => { active = false }
  }, [])

  const handleLogin = async (credentials) => {
    const result = await authenticateAdmin(credentials)
    setSession({ ...result.user, passwordChangeRequired: Boolean(result.passwordChangeRequired) })
    return result.user
  }

  const handleLogout = async () => {
    try { await clearSession() } finally { setSession(null) }
  }

  if (!authReady) {
    return (
      <main className="auth-loading">
        <span className="auth-loading-mark">安</span>
        <strong>正在验证登录状态...</strong>
      </main>
    )
  }
  if (!session) return <LoginPage onLogin={handleLogin} />
  if (session.passwordChangeRequired) return <PasswordChangePage user={session} onComplete={handleLogout} />
  if (session.role === 'employee') return <EmployeePortal session={session} onLogout={handleLogout} />
  return <AdminApp session={session} onLogout={handleLogout} />
}
