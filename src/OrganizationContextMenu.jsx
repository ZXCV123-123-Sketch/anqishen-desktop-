import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'

const platformMenu = (state) => ({
  label: '显示指定平台客户端',
  checked: state.platformFilters.length > 0,
  children: [
    { label: '全部平台', checkbox: true, keepOpen: true, checked: state.platformFilters.length === 0, action: 'platform-all' },
    { label: 'Windows', checkbox: true, keepOpen: true, checked: state.platformFilters.includes('windows'), action: 'platform-windows' },
    { label: '信创', checkbox: true, keepOpen: true, checked: state.platformFilters.includes('xinchuang'), action: 'platform-xinchuang' },
    { label: 'macOS', checkbox: true, keepOpen: true, checked: state.platformFilters.includes('mac'), action: 'platform-mac' },
    { label: 'Android', checkbox: true, keepOpen: true, checked: state.platformFilters.includes('android'), action: 'platform-android' },
    { label: 'Linux', checkbox: true, keepOpen: true, checked: state.platformFilters.includes('linux'), action: 'platform-linux' },
  ],
})

const accountMenu = (state) => [
  { label: '查看员工账号', action: 'view-account' },
  { label: '管理员工账号', action: 'manage-account' },
  { separator: true },
  ...employeeMenu(state),
]

const employeeMenu = (state) => [
  { label: '查看防护策略', shortcut: 'P', action: 'view-policy' },
  { label: '实时沟通', action: 'realtime-chat' },
  { label: '通知消息', action: 'notify' },
  { label: '远程文件管理', action: 'remote-file' },
  { label: '文件分发', action: 'distribute-file' },
  { label: '远程协助', shortcut: 'H', action: 'remote-assist' },
  { label: '打开 SSH', action: 'ssh' },
  {
    label: '其他操作',
    children: [
      { label: '关机', action: 'shutdown-client' },
      { label: '重启', action: 'restart-client' },
      { label: '提醒', action: 'remind-client' },
      { label: '尝试开机', action: 'wake-client' },
      { label: '锁定计算机', action: 'lock-computer' },
      { label: '解锁计算机', action: 'unlock-computer' },
      { label: '卸载客户端', action: 'uninstall-client' },
      { label: '临时管理密码', action: 'temporary-password' },
      { label: '下发管理密码', action: 'issue-password' },
      { label: '提取日志', action: 'extract-logs' },
      { label: '上机码', action: 'access-code' },
      { label: '开放上机', action: 'open-access' },
      { label: '立即下机', action: 'close-access' },
      { label: '批量操作', action: 'batch-operation' },
    ],
  },
  { separator: true },
  { label: '修改客户端名', shortcut: 'E', action: 'rename-client' },
  { label: '修改计算机名', action: 'rename-computer' },
  { label: '绑定外部身份', action: 'bind-identity' },
  { label: '移动到', shortcut: 'M', action: 'move-node' },
  { label: '删除客户端', shortcut: 'D', action: 'delete-employee' },
  { separator: true },
  { label: '显示 IP 地址', checked: state.showIps, action: 'toggle-ip' },
  { label: '仅显示在线客户端', checked: state.onlineOnly, action: 'toggle-online' },
  platformMenu(state),
  { label: '折叠到顶层', action: 'collapse-all' },
  { label: '刷新', shortcut: 'R', action: 'refresh' },
]

const departmentMenu = (state) => [
  { label: '修改部门/岗位介绍', action: 'edit-department-description' },
  { label: '修改部门名', shortcut: 'E', action: 'rename-department' },
  { label: '移动到', shortcut: 'M', action: 'move-node' },
  { label: '新建部门', shortcut: 'N', action: 'new-department' },
  { label: '文件分发', action: 'distribute-file' },
  { label: '删除部门', shortcut: 'D', action: 'delete-department' },
  { label: '导出客户端信息', action: 'export-clients' },
  { separator: true },
  { label: '显示 IP 地址', checked: state.showIps, action: 'toggle-ip' },
  { label: '仅显示在线客户端', checked: state.onlineOnly, action: 'toggle-online' },
  platformMenu(state),
  { label: '折叠到顶层', action: 'collapse-all' },
  { label: '刷新', shortcut: 'R', action: 'refresh' },
]

const companyMenu = (state) => [
  { label: '新建部门', shortcut: 'N', action: 'new-department' },
  { label: '导入组织架构', action: 'import-organization' },
  { label: '导出部门信息', action: 'export-departments' },
  { label: '导出客户端信息', action: 'export-clients' },
  { separator: true },
  { label: '显示 IP 地址', checked: state.showIps, action: 'toggle-ip' },
  { label: '仅显示在线客户端', checked: state.onlineOnly, action: 'toggle-online' },
  platformMenu(state),
  { label: '折叠到顶层', action: 'collapse-all' },
  { label: '刷新', shortcut: 'R', action: 'refresh' },
]

function MenuItems({ items, onAction, onClose, openSubmenu, setOpenSubmenu }) {
  return items.map((item, index) => {
    if (item.separator) return <div className="org-menu-separator" key={`separator-${index}`} />
    const hasChildren = Array.isArray(item.children) && item.children.length > 0
    return (
      <div
        className="org-menu-item-wrap"
        key={`${item.label}-${index}`}
        onMouseEnter={() => setOpenSubmenu(hasChildren ? item.label : null)}
      >
        <button
          type="button"
          className={`org-menu-item${item.checked ? ' is-checked' : ''}`}
          onClick={() => {
            if (hasChildren) {
              setOpenSubmenu(openSubmenu === item.label ? null : item.label)
              return
            }
            onAction(item.action)
            onClose()
          }}
        >
          <span className={`org-menu-check${item.checkbox ? ' is-checkbox' : ''}${item.checked ? ' is-on' : ''}`}>{item.checked ? <Check size={12} /> : null}</span>
          <span className="org-menu-label">{item.label}</span>
          {item.shortcut && <span className="org-menu-shortcut">{item.shortcut}</span>}
          {hasChildren && <ChevronRight size={13} className="org-menu-arrow" />}
        </button>
        {hasChildren && openSubmenu === item.label && (
          <div className="org-menu-submenu">
            {item.children.map((child, childIndex) => (
              <button
                type="button"
                className={`org-menu-item${child.checked ? ' is-checked' : ''}`}
                key={`${child.label}-${childIndex}`}
                onClick={() => {
                  onAction(child.action)
                  if (!child.keepOpen) onClose()
                }}
              >
                <span className={`org-menu-check${child.checkbox ? ' is-checkbox' : ''}${child.checked ? ' is-on' : ''}`}>{child.checked ? <Check size={12} /> : null}</span>
                <span className="org-menu-label">{child.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  })
}

export default function OrganizationContextMenu({ menu, state, onAction, onClose }) {
  const ref = useRef(null)
  const [position, setPosition] = useState({ left: menu.x, top: menu.y })
  const [openSubmenu, setOpenSubmenu] = useState(null)
  const items = menu.node.kind === 'company' ? companyMenu(state) : menu.node.kind === 'department' ? departmentMenu(state) : menu.node.kind === 'account' ? accountMenu(state) : employeeMenu(state)

  useEffect(() => {
    const handlePointer = (event) => {
      if (!ref.current?.contains(event.target)) onClose()
    }
    const handleKey = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    const left = Math.min(menu.x, window.innerWidth - rect.width - 8)
    const top = Math.min(menu.y, window.innerHeight - rect.height - 8)
    setPosition({ left: Math.max(6, left), top: Math.max(6, top) })
  }, [menu.x, menu.y])

  return (
    <div className="org-context-menu" ref={ref} style={position} role="menu">
      <MenuItems
        items={items}
        onAction={onAction}
        onClose={onClose}
        openSubmenu={openSubmenu}
        setOpenSubmenu={setOpenSubmenu}
      />
    </div>
  )
}
