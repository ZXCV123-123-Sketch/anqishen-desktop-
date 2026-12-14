import {
  Activity,
  AlertTriangle,
  AppWindow,
  Archive,
  BarChart3,
  Bot,
  ClipboardCheck,
  Cpu,
  Database,
  FileText,
  Folder,
  Globe2,
  HardDrive,
  List,
  Lock,
  MessageCircle,
  Monitor,
  Network,
  Palette,
  ScreenShare,
  Send,
  Settings,
  ShieldCheck,
  Usb,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react'
import { secondaryDescriptions } from './navigationData'
import { getVisibleModuleGroups } from './menuAccess'

const iconMap = {
  users: Users,
  chart: BarChart3,
  send: Send,
  window: AppWindow,
  cpu: Cpu,
  database: Database,
  folder: Folder,
  network: Network,
  usb: Usb,
  shield: ShieldCheck,
  globe: Globe2,
  document: FileText,
  lock: Lock,
  settings: Settings,
  hardware: HardDrive,
  clipboard: ClipboardCheck,
  alert: AlertTriangle,
  apps: AppWindow,
  patch: Wrench,
  audit: List,
  screen: ScreenShare,
  message: MessageCircle,
  bot: Bot,
  standard: Archive,
  toolbox: Database,
  system: Settings,
  palette: Palette,
}

const groupColors = ['#2875d6', '#4a87cf', '#c38a34', '#4f9c8c', '#668ab9', '#b06b61', '#5b8fd5']
const itemIconPool = [AppWindow, Settings, ShieldCheck, List, Globe2, FileText, ClipboardCheck, Database, Monitor, HardDrive, Users, Lock, Wrench, Folder, Cpu, Send, Bot, Palette]
const itemIconMap = {
  '基本信息': UserRound,
  '策略集管理': ClipboardCheck,
  '策略使用': ShieldCheck,
  '客户端安装包': FileText,
  '待审批事务': ClipboardCheck,
  '角色管理': Users,
  '工位管理': Monitor,
  '时间画像': Activity,
  'Anything': Bot,
  '今日一览': BarChart3,
  '终端画像': UserRound,
  '文档监测': FileText,
  '远程文件': Folder,
  '远程协助': Send,
  '窗口列表': AppWindow,
  '进程列表': Cpu,
  '服务列表': Settings,
  '启动项': Send,
  '计划任务': ClipboardCheck,
  '账户列表': Users,
  '注册表': Database,
  '软件列表': AppWindow,
  '设备列表': Monitor,
  '共享列表': Folder,
  '磁盘信息': HardDrive,
  '实时流量': Activity,
  '通信列表': Network,
}

export default function ModuleNav({ activePrimary, activeItem, session, onChange }) {
  const groups = getVisibleModuleGroups(activePrimary, session)

  return (
    <div className={`module-nav module-nav-${activePrimary}`} aria-label="二级功能菜单">
      <div className="module-nav-scroll">
        {groups.map((group, groupIndex) => {
          const color = groupColors[groupIndex % groupColors.length]
          return (
            <section className="module-group" key={group.label}>
              <div className="module-items">
                {group.items.map((item, itemIndex) => {
                  const active = activeItem === item
                  const itemHash = [...item].reduce((total, char) => total + char.charCodeAt(0), 0)
                  const ItemIcon = itemIconMap[item] || itemIconPool[(groupIndex * 5 + itemIndex * 3 + itemHash + activePrimary.length) % itemIconPool.length]
                  return (
                    <button
                      type="button"
                      key={item}
                      className={`module-item${active ? ' is-active' : ''}`}
                      style={{ '--module-color': color }}
                      title={secondaryDescriptions[item] || `打开${item}`}
                      onClick={() => onChange(item, group)}
                    >
                      <span className="module-item-icon"><ItemIcon size={20} strokeWidth={1.8} /></span>
                      <span>{item}</span>
                    </button>
                  )
                })}
              </div>
              <div className="module-group-label">{group.label}</div>
            </section>
          )
        })}
      </div>
      <div className="module-nav-edge" aria-hidden="true" />
    </div>
  )
}


