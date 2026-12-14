const minutes = (hour, minute = 0) => hour * 60 + minute

const timeBlock = (start, end, tone, label) => ({ start, end, tone, label })

export const BASE_DATE = '2026-11-30'

// 时间轴可视范围（截图中的 0-19 点）
export const AXIS_START = 0
export const AXIS_END = minutes(24, 0)

export const OFFICE_APPS = new Set(['wps', 'vscode', 'orca', 'txt', 'explorer'])

export const brand = {
  product: '安企神软件',
  company: '深圳市恪尽职守科技有限公司',
  console: '控制台: 2610',
  server: '服务器: 2610@8.137.96.77',
}

export const primaryNav = [
  { id: 'home', label: '首页' },
  { id: 'terminal', label: '终端信息' },
  { id: 'security', label: '安全策略' },
  { id: 'endpoint', label: '终端安全' },
  { id: 'apps', label: '应用管理' },
  { id: 'patch', label: '补丁管理' },
  { id: 'local-audit', label: '本地审计' },
  { id: 'network-audit', label: '网络审计' },
  { id: 'behavior', label: '行为分析' },
  { id: 'documents', label: '文档安全' },
  { id: 'toolbox', label: '工具箱' },
  { id: 'system', label: '系统管理' },
]

export const subnavGroups = [
  {
    label: '管理',
    items: ['基本信息', '策略集管理', '策略使用', '客户端安装包', '待审批事务', '角色管理', '工位管理'],
  },
  {
    label: '数据',
    items: ['时间画像', 'Anything', '今日一览', '终端画像', '文档监测'],
  },
  {
    label: '快捷入口',
    items: ['远程文件', '远程协助'],
  },
]

export const orgTree = [
  {
    id: 'company',
    name: '深圳市恪尽职守科技有限公司',
    count: '4/14',
    kind: 'company',
    children: [
      { id: 'office', name: '办公室', count: '0/0', kind: 'department', children: [] },
      { id: 'finance', name: '财务', count: '0/0', kind: 'department', children: [] },
      {
        id: 'tech',
        name: '技术',
        count: '1/1',
        kind: 'department',
        children: [
          { id: 'huangxin', name: '黄鑫', ip: '192.168.3.149', online: true, kind: 'employee' },
        ],
      },
      {
        id: 'support',
        name: '客服',
        count: '0/2',
        kind: 'department',
        children: [
          { id: 'laptop-nel', name: 'LAPTOP-NEL82CUR', ip: '192.168.1.8', online: false, kind: 'device' },
          { id: 'wangzhiyuan', name: '王致远', ip: '192.168.1.111', online: false, kind: 'employee' },
        ],
      },
      {
        id: 'hr',
        name: '人事',
        count: '0/1',
        kind: 'department',
        children: [
          { id: 'huangying', name: '黄颖', ip: '192.168.10.6', online: false, kind: 'employee' },
        ],
      },
      {
        id: 'operations',
        name: '运营',
        count: '1/1',
        kind: 'department',
        children: [
          { id: 'xiaoma', name: '小马', ip: '198.18.0.1', online: true, kind: 'employee' },
        ],
      },
      {
        id: 'ungrouped',
        name: '未分组',
        count: '2/9',
        kind: 'department',
        children: [
          { id: 'hujin', name: '胡瑾', ip: '192.168.1.8', online: true, kind: 'employee' },
          { id: 'yangjinyu', name: '杨瑾玉', ip: '10.8.133.205', online: false, kind: 'employee' },
          { id: 'debbie', name: 'Debbiecheng的MacBook Air', ip: '192.168.31.64', online: false, kind: 'device' },
          { id: 'hamu', name: '哈木凌', ip: '192.168.55.241', online: false, kind: 'employee' },
          { id: 'dongzhi', name: '董志明', ip: '192.168.3.112', online: false, kind: 'employee' },
          { id: 'huangyuanyuan', name: '黄源源的MacBook Air', ip: '192.168.3.121', online: false, kind: 'device' },
          { id: 'liwenli', name: '李文理', ip: '10.243.141.64', online: false, kind: 'employee' },
          { id: 'luojingyu', name: '罗静瑜', ip: '192.168.133.7', online: false, kind: 'employee' },
          { id: 'wanwan', name: '婉婉', ip: '192.168.31.138', online: false, kind: 'employee' },
        ],
      },
    ],
  },
]

export const employeeIndex = {}
const collectEmployees = (nodes) => {
  nodes.forEach((node) => {
    if (node.kind === 'employee' || node.kind === 'device') employeeIndex[node.id] = node
    if (node.children) collectEmployees(node.children)
  })
}
collectEmployees(orgTree)

export const apps = {
  wechat: { name: '微信', color: '#4a98eb', soft: '#d8ecff' },
  txt: { name: '文本编辑', color: '#9c7a00', soft: '#f2e8bf' },
  server: { name: '交换文档.txt', color: '#dfa11a', soft: '#fff0c9' },
  chrome: { name: 'Google Chrome', color: '#49c9d5', soft: '#d7f5f8' },
  orca: { name: 'Orca', color: '#f2733e', soft: '#ffe0d2' },
  todesk: { name: 'ToDesk', color: '#8b4428', soft: '#efd9cf' },
  terminal: { name: '终端', color: '#6e3d19', soft: '#e6d8cc' },
  vscode: { name: 'VS Code', color: '#1d7ec4', soft: '#d8eafa' },
  wps: { name: 'WPS Office', color: '#6d9417', soft: '#e4edc9' },
  explorer: { name: '文件资源管理器', color: '#d4a017', soft: '#f7ecc7' },
  remote: { name: 'uu远程', color: '#8cc63f', soft: '#e4f1d5' },
  dash: { name: 'dash verge', color: '#51418f', soft: '#e2ddf2' },
  ccswitch: { name: 'cc switch', color: '#9c2a79', soft: '#f1d8e8' },
  gxtcm: { name: 'gxtcm', color: '#ebb59b', soft: '#f8e6dc' },
}

export const appUsage = [
  { appId: 'orca', percent: 30, duration: '1小时50分' },
  { appId: 'wechat', percent: 29, duration: '1小时49分' },
  { appId: 'chrome', percent: 19, duration: '1小时9分' },
  { appId: 'remote', percent: 7, duration: '25分58秒' },
  { appId: 'dash', percent: 5, duration: '18分54秒' },
  { appId: 'todesk', percent: 5, duration: '17分33秒' },
  { appId: 'txt', percent: 3, duration: '12分31秒' },
  { appId: 'ccswitch', percent: 2, duration: '7分28秒' },
  { appId: 'wps', percent: 0, duration: '1分21秒' },
  { appId: 'terminal', percent: 0, duration: '1分13秒' },
  { appId: 'gxtcm', percent: 0, duration: '14秒' },
]

export const windowRows = [
  { title: '微信', appId: 'wechat', kind: '窗口', start: '08:59:31', seconds: 71 },
  { title: '交换文档.txt', appId: 'server', kind: '窗口', start: '09:00:43', seconds: 20 },
  { title: '服务器和相关账号信息', appId: 'server', kind: '窗口', start: '09:01:04', seconds: 10 },
  { title: '交换文档.txt', appId: 'server', kind: '窗口', start: '09:01:14', seconds: 39 },
  { title: '服务器和相关账号信息', appId: 'server', kind: '窗口', start: '09:01:53', seconds: 30 },
  { title: '微信', appId: 'wechat', kind: '窗口', start: '09:02:24', seconds: 62 },
  { title: '安全锁定 - Google Chrome - xin', appId: 'chrome', kind: '窗口', start: '09:03:27', seconds: 41 },
  { title: '微信', appId: 'wechat', kind: '窗口', start: '09:04:08', seconds: 65 },
  { title: 'Orca', appId: 'orca', kind: '窗口', start: '09:05:34', seconds: 20 },
  { title: 'Login - 登录 - Google Chrome - xin', appId: 'chrome', kind: '网页', start: '09:05:55', seconds: 19 },
  { title: 'ToDesk', appId: 'todesk', kind: '窗口', start: '09:06:14', seconds: 27 },
  { title: '图片和视频', appId: 'explorer', kind: '窗口', start: '09:06:41', seconds: 6 },
  { title: 'ToDesk', appId: 'todesk', kind: '窗口', start: '09:06:47', seconds: 33 },
  { title: 'Mac-V5Q5Y9', appId: 'terminal', kind: '窗口', start: '09:07:21', seconds: 236 },
  { title: 'dongxin — zsh — 80×24', appId: 'terminal', kind: '窗口', start: '09:11:17', seconds: 10 },
  { title: '微信', appId: 'wechat', kind: '窗口', start: '09:11:28', seconds: 6 },
  { title: 'ToDesk', appId: 'todesk', kind: '窗口', start: '09:11:35', seconds: 98 },
  { title: 'Mac-V5Q5Y9', appId: 'terminal', kind: '窗口', start: '09:13:34', seconds: 140 },
  { title: '无法获取窗口元素', appId: 'explorer', kind: '窗口', start: '09:16:34', seconds: 14 },
  { title: 'index.js - anqishen-console - Visual Studio Code', appId: 'vscode', kind: '窗口', start: '09:17:20', seconds: 538 },
  { title: '项目周报.docx - WPS Office', appId: 'wps', kind: '窗口', start: '09:26:39', seconds: 451 },
  { title: '企业微信管理后台', appId: 'chrome', kind: '网页', start: '09:34:11', seconds: 393 },
  { title: '终端安全策略配置', appId: 'chrome', kind: '网页', start: '09:41:06', seconds: 617 },
  { title: 'Orca', appId: 'orca', kind: '程序', start: '09:51:32', seconds: 802 },
  { title: 'ToDesk', appId: 'todesk', kind: '程序', start: '10:05:13', seconds: 1120 },
]

const exactProgramSegments = (() => {
  let seed = 712367
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const appIds = ['wechat', 'chrome', 'orca', 'todesk', 'terminal', 'vscode', 'wps', 'chrome', 'explorer', 'remote']
  const windows = [
    [minutes(8, 59), minutes(11, 31)],
    [minutes(13, 58), minutes(18, 37)],
  ]
  const segments = []
  windows.forEach(([start, end]) => {
    let cursor = start
    while (cursor < end - 2) {
      const length = 2 + Math.floor(random() * 16)
      const segmentEnd = Math.min(cursor + length, end)
      if (random() > 0.12) {
        segments.push({
          start: cursor,
          end: segmentEnd,
          appId: appIds[Math.floor(random() * appIds.length)],
        })
      }
      cursor = segmentEnd + (random() > 0.72 ? 1 + Math.floor(random() * 3) : 0)
    }
  })
  return segments
})()

// 状态墙：离线大段 + 在线/离开细碎交替（贴合截图形态）
const huangxinStatus = (() => {
  const blocks = [timeBlock(0, minutes(8, 47), 'offline', '离线')]
  let cursor = minutes(8, 47)
  let seed = 48271
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const morning = minutes(13, 58)   // 午休开始（离线）
  const afternoon = minutes(14, 12) // 午休结束
  const dayEnd = minutes(19, 0)

  const fill = (from, to) => {
    let c = from
    while (c < to - 1) {
      // 在线块较长，离开块较短，交替出现
      const online = rand() > 0.42
      const len = online
        ? 3 + Math.floor(rand() * 9)
        : 1 + Math.floor(rand() * 3)
      const end = Math.min(c + len, to)
      blocks.push(timeBlock(c, end, online ? 'online' : 'away', online ? '在线' : '离开'))
      c = end + (rand() > 0.8 ? 1 : 0)
    }
  }

  fill(cursor, morning)
  blocks.push(timeBlock(morning, afternoon, 'offline', '离线'))
  fill(afternoon, minutes(17, 4))
  blocks.push(timeBlock(minutes(17, 4), dayEnd, 'online', '在线'))
  blocks.push(timeBlock(dayEnd, 24 * 60, 'offline', '离线'))
  return blocks
})()

const exactProfile = {
  statusSegments: huangxinStatus,
  programSegments: exactProgramSegments,
  summaries: {
    status: '累计时长：17小时39分',
    program: '累计时长：6小时13分',
    office: '累计时长：0秒',
    web: '累计时长：0秒',
  },
  tableRows: windowRows,
}

const hashValue = (text) => [...text].reduce((sum, char) => sum + char.charCodeAt(0), 0)

const generatedProgramSegments = (seed, windows) => {
  let value = seed
  const random = () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
  const appIds = ['wechat', 'chrome', 'orca', 'todesk', 'terminal', 'vscode', 'wps', 'chrome', 'explorer', 'remote']
  const segments = []
  windows.forEach(([start, end]) => {
    let cursor = start
    while (cursor < end - 2) {
      const length = 2 + Math.floor(random() * 16)
      const segmentEnd = Math.min(cursor + length, end)
      if (random() > 0.1) {
        segments.push({ start: cursor, end: segmentEnd, appId: appIds[Math.floor(random() * appIds.length)] })
      }
      cursor = segmentEnd + (random() > 0.74 ? 1 + Math.floor(random() * 2) : 0)
    }
  })
  return segments
}

const generatedProfile = (employee) => {
  const seed = hashValue(employee.name) + 991
  const workStart = minutes(8, 35 + (seed % 34))
  const lunchStart = minutes(12, 4 + (seed % 26))
  const afternoonStart = minutes(13, 20 + (seed % 40))
  const workEnd = minutes(18, 8 + (seed % 42))
  const segments = [
    timeBlock(0, workStart, 'offline', '离线'),
    timeBlock(workStart, workStart + 150, 'online', '在线'),
    timeBlock(workStart + 150, workStart + 166, 'away', '离开'),
    timeBlock(workStart + 166, lunchStart, 'online', '在线'),
    timeBlock(lunchStart, afternoonStart, 'offline', '离线'),
    timeBlock(afternoonStart, afternoonStart + 164, 'online', '在线'),
    timeBlock(afternoonStart + 164, afternoonStart + 178, 'away', '离开'),
    timeBlock(afternoonStart + 178, workEnd, 'online', '在线'),
    timeBlock(workEnd, 24 * 60, 'offline', '离线'),
  ]
  return {
    statusSegments: segments,
    programSegments: generatedProgramSegments(seed, [
      [workStart + 12, lunchStart - 8],
      [afternoonStart + 16, workEnd - 8],
    ]),
    summaries: {
      status: '累计时长：7小时52分',
      program: '累计时长：4小时16分',
      office: '累计时长：0秒',
      web: '累计时长：0秒',
    },
    tableRows: windowRows,
  }
}

export const getProfile = (employee) => {
  if (employee.id === 'huangxin') return exactProfile
  return generatedProfile(employee)
}

export const minuteToClock = (minute) => {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(minute)))
  const hour = Math.floor(safe / 60)
  const rest = safe % 60
  return `${String(hour).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export const formatSeconds = (seconds) => {
  if (seconds < 60) return `${seconds}秒`
  const mins = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (mins < 60) return rest ? `${mins}分${rest}秒` : `${mins}分`
  const hours = Math.floor(mins / 60)
  return `${hours}小时${mins % 60}分`
}

// 组织节点索引，供部门视图和顶部模块导航使用
export const nodeIndex = {}
export const parentIndex = {}

const collectNodeIndex = (nodes, parent = null) => {
  nodes.forEach((node) => {
    nodeIndex[node.id] = node
    parentIndex[node.id] = parent
    if (node.children) collectNodeIndex(node.children, node)
  })
}
collectNodeIndex(orgTree)

const collectLeafNodes = (node) => {
  if (node.kind === 'employee' || node.kind === 'device') return [node]
  return (node.children || []).flatMap(collectLeafNodes)
}

export const getDepartmentForNode = (nodeId) => {
  let current = nodeIndex[nodeId]
  while (current && current.kind !== 'department' && current.kind !== 'company') {
    current = parentIndex[current.id]
  }
  return current || orgTree[0]
}

export const getMembersForNode = (node) => {
  if (!node) return []
  if (node.kind === 'employee' || node.kind === 'device') return [node]
  return collectLeafNodes(node)
}


