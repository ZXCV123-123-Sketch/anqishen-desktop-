const mock = {
  company: '深圳市恪尽职守科技有限公司',
  employee: { name: '罗威', account: '001', department: '技术', computer: '饼干', ip: '192.168.137.1', online: true },
  devices: [
    { name: '饼干', owner: '罗威', department: '技术', os: 'Windows 11', ip: '192.168.137.1', online: true, version: '0.1.34-go' },
    { name: 'MacBook Air', owner: '小马', department: '运营', os: 'macOS', ip: '198.18.0.1', online: true, version: '0.1.34-go' },
    { name: '研发笔记本', owner: '黄鑫', department: '技术', os: 'Windows 11', ip: '192.168.3.149', online: false, version: '0.1.29-go' },
  ],
  alerts: [
    { id: 'a1', time: '2026-12-09 11:20:18', employee: '罗威', department: '技术', device: '饼干', keyword: '某某项目', field: '文件名', source: '文件审计 · 修改', risk: 'high', score: 92, status: 'pending', reason: '文件名命中公司项目关键字，且操作类型为修改，建议人工复核。' },
    { id: 'a2', time: '2026-12-09 10:52:03', employee: '小马', department: '运营', device: 'MacBook Air', keyword: '客户A', field: '域名', source: '网站访问 · 上传', risk: 'medium', score: 68, status: 'pending', reason: '域名命中客户关键字，涉及上传行为，存在数据外发风险。' },
    { id: 'a3', time: '2026-12-09 09:35:44', employee: '黄鑫', department: '技术', device: '研发笔记本', keyword: '内部资料', field: '文件名', source: 'U盘操作 · 复制', risk: 'low', score: 41, status: 'dismissed', reason: '文件名包含内部资料关键字，但目标为只读U盘，风险较低。' },
  ],
  rules: [
    { keyword: '某某项目', category: '项目相关', weight: 90, enabled: true },
    { keyword: '客户A', category: '客户相关', weight: 80, enabled: true },
    { keyword: '内部资料', category: '公司相关', weight: 70, enabled: true },
  ],
  model: {
    headline: '本周工作节奏总体稳定，存在下午活跃度下降',
    summary: '2026年12月2日至12月8日，技术部罗威的工作日终端活跃度整体稳定，上午主要使用开发工具和浏览器，下午有两次明显空闲。12月5日没有心跳记录，可能是终端或采集异常。建议管理员结合具体任务核实下午的空闲原因。',
    observations: [
      { title: '上午工作投入较高', detail: '09:00-12:00期间活跃时长稳定，主要使用开发工具、浏览器和即时通讯。', severity: 'info' },
      { title: '下午存在空闲', detail: '14:00-19:00期间出现两次超过30分钟的空闲，建议核实是否属于会议或外出。', severity: 'medium' },
    ],
    anomalies: [{ title: '12月5日无心跳', detail: '当天缺少终端心跳记录，可能是设备未开机或 Agent 异常。', severity: 'high' }],
    recommendations: [{ title: '核实下午空闲原因', detail: '建议结合工作安排确认是否属于会议、外出或休息，不建议直接作为绩效结论。', severity: 'info' }],
  },
  portrait: {
    stats: [['活跃时长', '5小时12分'], ['空闲时长', '1小时48分'], ['首次活动', '09:03'], ['最后活动', '18:42']],
    bars: [
      { label: '09:00-10:00', value: 86, text: '开发工具 / 浏览器' },
      { label: '10:00-11:00', value: 92, text: '开发工具' },
      { label: '11:00-12:00', value: 74, text: '即时通讯 / 浏览器' },
      { label: '14:00-15:00', value: 61, text: '文档处理' },
      { label: '15:00-16:00', value: 38, text: '空闲 32 分钟' },
      { label: '16:00-17:00', value: 78, text: '浏览器 / 开发工具' },
      { label: '17:00-18:00', value: 69, text: '文档处理' },
      { label: '18:00-19:00', value: 55, text: '即时通讯' },
    ],
  },
}

const state = {
  tab: 'home',
  salary: { monthly: 10000, baseToday: 96.84, baseMonth: 1031.43, baseTotal: 1031.43, online: true, workMode: 'work', at: Date.now() },
  alerts: mock.alerts.map((item) => ({ ...item })),
  rules: mock.rules.map((item) => ({ ...item })),
}

const money = (value) => '¥' + Number(value || 0).toFixed(2)
const riskLabel = (risk) => ({ high: '高风险', medium: '中风险', low: '低风险' }[risk] || risk)
const statusLabel = (status) => ({ pending: '待复核', confirmed: '已确认', dismissed: '误报', escalated: '已升级' }[status] || status)

function renderNav() {
  document.querySelectorAll('#demo-nav button').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.tab === state.tab)
    button.onclick = () => { state.tab = button.dataset.tab; render() }
  })
}

function renderHome() {
  const online = mock.devices.filter((item) => item.online).length
  return `
    <section class="page-head"><div><small>管理首页</small><h1>${mock.company}</h1><p>演示环境使用虚构设备和统计数据，不连接真实 Agent。</p></div><span class="pill">演示模式</span></section>
    <section class="stats-grid">
      <article><small>终端总数</small><strong>${mock.devices.length}</strong><span>台</span></article>
      <article><small>当前在线</small><strong>${online}</strong><span>台</span></article>
      <article><small>今日告警</small><strong>${state.alerts.length}</strong><span>条</span></article>
      <article><small>高风险告警</small><strong>${state.alerts.filter((item) => item.risk === 'high').length}</strong><span>条</span></article>
    </section>
    <section class="card"><header><div><strong>终端列表</strong><small>模拟设备与 Agent 版本</small></div></header><div class="table">${mock.devices.map((device) => `<div class="table-row"><span>${device.name}</span><span>${device.owner}</span><span>${device.department}</span><span>${device.os}</span><span>${device.ip}</span><em class="${device.online ? 'ok' : 'off'}">${device.online ? '在线' : '离线'}</em><span>${device.version}</span></div>`).join('')}</div></section>
  `
}

function renderEmployee() {
  return `
    <section class="page-head"><div><small>员工自助中心</small><h1>${mock.employee.name}，你好</h1><p>这里只展示与你本人绑定的设备和采集信息，不展示其他员工数据。</p></div><span class="pill">模拟登录</span></section>
    <div class="employee-layout">
      <aside class="card profile-card"><div class="avatar">${mock.employee.name.slice(0, 1)}</div><strong>${mock.employee.name}</strong><small>@${mock.employee.account}</small><em>账号正常</em><div class="profile-list"><span>所属部门<b>${mock.employee.department}</b></span><span>员工编号<b>${mock.employee.account}</b></span><span>当前电脑<b>${mock.employee.computer}</b></span><span>在线状态<b class="ok">在线</b></span></div></aside>
      <section class="employee-main">
        <section class="stats-grid three"><article><small>识别电脑</small><strong>1</strong><span>台</span></article><article><small>当前在线</small><strong>1</strong><span>台</span></article><article><small>当前使用设备</small><strong>在线</strong><span></span></article></section>
        <section class="card"><header><div><strong>我的电脑</strong><small>已自动识别并上报当前电脑</small></div></header><div class="device-card"><span class="device-icon">Win</span><div><strong>${mock.employee.computer}</strong><small>${mock.employee.ip} · ${mock.employee.department}</small></div><em class="ok">在线</em></div></section>
        <section class="card privacy-card"><header><div><strong>采集与隐私</strong><small>模拟采集范围说明</small></div></header><div class="tag-grid"><span>应用名称</span><span>前台窗口标题</span><span>使用时长</span><span>活跃/空闲状态</span><span>硬件资产信息</span></div><p class="muted">演示环境不采集任何真实数据，也不连接真实 Agent。</p></section>
      </section>
    </div>
  `
}

function salaryLive() {
  const elapsed = Math.max(0, (Date.now() - state.salary.at) / 1000)
  const increment = state.salary.online && state.salary.workMode === 'work' ? elapsed * (state.salary.monthly / 21.75 / 8 / 3600) : 0
  return {
    today: state.salary.baseToday + increment,
    month: state.salary.baseMonth + increment,
    total: state.salary.baseTotal + increment,
    minute: state.salary.monthly / 21.75 / 8 / 60,
    hour: state.salary.monthly / 21.75 / 8,
  }
}

function renderSalary() {
  const live = salaryLive()
  const status = !state.salary.online ? '当前离线，暂停累计' : state.salary.workMode === 'weekend' ? '周六日不计入，暂停累计' : state.salary.workMode === 'offwork' ? '非工作时段，暂停累计' : '实时累计中 · 每分钟自动增加'
  return `
    <section class="page-head"><div><small>员工薪资卡片</small><h1>累计已赚 ${money(live.total)}</h1><p>模拟固定月薪、工作日和工作时段，演示实时累加。</p></div><span class="pill">模拟数据</span></section>
    <div class="salary-layout">
      <section class="salary-card"><small>累计已赚</small><strong id="salary-total">${money(live.total)}</strong><span id="salary-status">${status}</span><em>今日 <b id="salary-today">${money(live.today)}</b> · 本月 <b id="salary-month">${money(live.month)}</b> · 固定月薪 ¥10,000</em><em>每分钟 ¥${live.minute.toFixed(2)} · 每小时 ¥${live.hour.toFixed(2)}</em><i>仅周一至周五 09:00-12:00、14:00-19:00 计入；加班和周六日不计入</i></section>
      <section class="card control-card"><header><div><strong>模拟控制</strong><small>切换状态观察金额是否累加</small></div></header><div class="control-list"><label><span>员工在线</span><input id="salary-online" type="checkbox" ${state.salary.online ? 'checked' : ''} /></label><label><span>当前状态</span><select id="salary-workmode"><option value="work" ${state.salary.workMode === 'work' ? 'selected' : ''}>工作时段</option><option value="offwork" ${state.salary.workMode === 'offwork' ? 'selected' : ''}>非工作时段</option><option value="weekend" ${state.salary.workMode === 'weekend' ? 'selected' : ''}>周六日</option></select></label></div></section>
    </div>
  `
}

function renderAlerts() {
  return `
    <section class="page-head"><div><small>行为分析 · 安全事件告警</small><h1>审计元数据告警</h1><p>只分析审计元数据，不展示键盘原文、聊天原文或屏幕内容。</p></div><button class="primary" id="demo-scan">模拟扫描最近24小时</button></section>
    <section class="alert-stats"><article><small>告警总数</small><strong>${state.alerts.length}</strong></article><article><small>待复核</small><strong>${state.alerts.filter((item) => item.status === 'pending').length}</strong></article><article><small>高风险</small><strong>${state.alerts.filter((item) => item.risk === 'high').length}</strong></article><article><small>已确认</small><strong>${state.alerts.filter((item) => item.status === 'confirmed').length}</strong></article></section>
    <section class="card"><header><div><strong>告警记录</strong><small>模拟关键字命中、模型评分和人工复核</small></div></header><div class="alert-table">${state.alerts.map((alert) => `<div class="alert-row"><span>${alert.time}</span><span>${alert.employee}</span><span>${alert.department}</span><span>${alert.device}</span><span><b>${alert.keyword}</b><small>${alert.field}</small></span><span>${alert.source}</span><span class="risk ${alert.risk}">${riskLabel(alert.risk)} · ${alert.score}</span><span class="status ${alert.status}">${statusLabel(alert.status)}</span><button data-review="${alert.id}">复核</button></div>`).join('')}</div></section>
    <section class="card"><header><div><strong>关键词规则</strong><small>模拟管理员配置</small></div></header><div class="rule-list">${state.rules.map((rule) => `<div class="rule-row"><strong>${rule.keyword}</strong><span>${rule.category}</span><span>风险权重 ${rule.weight}</span><em class="ok">已启用</em></div>`).join('')}</div></section>
  `
}

function renderModel() {
  const result = mock.model
  return `
    <section class="page-head"><div><small>行为分析 · 模型分析</small><h1>模型分析结果</h1><p>模拟模型基于审计元数据生成的分析摘要，不作为绩效或处罚依据。</p></div><span class="pill">模拟结果</span></section>
    <section class="card result-card"><header><div><strong>${result.headline}</strong><small>2026年12月2日 至 2026年12月8日 · 技术部 · 模拟数据</small></div></section><p class="summary">${result.summary}</p>
      <div class="result-columns"><article><h3>关键发现</h3>${result.observations.map((item) => `<p><b>${item.title}</b><span>${item.detail}</span></p>`).join('')}</article><article><h3>异常与变化</h3>${result.anomalies.map((item) => `<p><b>${item.title}</b><span>${item.detail}</span></p>`).join('')}</article><article><h3>管理建议</h3>${result.recommendations.map((item) => `<p><b>${item.title}</b><span>${item.detail}</span></p>`).join('')}</article></div>
    </section>
  `
}

function renderPortrait() {
  return `
    <section class="page-head"><div><small>行为分析 · 时间画像</small><h1>罗威 · 今日时间画像</h1><p>模拟活跃、空闲、应用使用和工作时段分布。</p></div><span class="pill">模拟数据</span></section>
    <section class="stats-grid four">${mock.portrait.stats.map(([label, value]) => `<article><small>${label}</small><strong>${value}</strong></article>`).join('')}</section>
    <section class="card"><header><div><strong>工作时段活跃分布</strong><small>09:00-12:00、14:00-19:00</small></div></header><div class="portrait-list">${mock.portrait.bars.map((bar) => `<div class="portrait-row"><span>${bar.label}</span><div><i style="width:${bar.value}%"></i></div><b>${bar.value}%</b><em>${bar.text}</em></div>`).join('')}</div></section>
  `
}

function renderSalaryLive() {
  if (state.tab !== 'salary') return
  const live = salaryLive()
  const status = !state.salary.online ? '当前离线，暂停累计' : state.salary.workMode === 'weekend' ? '周六日不计入，暂停累计' : state.salary.workMode === 'offwork' ? '非工作时段，暂停累计' : '实时累计中 · 每分钟自动增加'
  const total = document.getElementById('salary-total')
  const today = document.getElementById('salary-today')
  const month = document.getElementById('salary-month')
  const statusNode = document.getElementById('salary-status')
  if (total) total.textContent = money(live.total)
  if (today) today.textContent = money(live.today)
  if (month) month.textContent = money(live.month)
  if (statusNode) statusNode.textContent = status
}

function render() {
  renderNav()
  const main = document.getElementById('demo-main')
  main.innerHTML = state.tab === 'home' ? renderHome() : state.tab === 'employee' ? renderEmployee() : state.tab === 'salary' ? renderSalary() : state.tab === 'alerts' ? renderAlerts() : state.tab === 'model' ? renderModel() : renderPortrait()
  bindDemoEvents()
}

function bindDemoEvents() {
  const scan = document.getElementById('demo-scan')
  if (scan) scan.onclick = () => { alert('演示环境：已模拟扫描最近24小时，发现 0 条新告警。'); }
  document.querySelectorAll('[data-review]').forEach((button) => {
    button.onclick = () => {
      const alert = state.alerts.find((item) => item.id === button.dataset.review)
      if (alert) { alert.status = 'confirmed'; render() }
    }
  })
  const online = document.getElementById('salary-online')
  const mode = document.getElementById('salary-workmode')
  if (online) online.onchange = () => { state.salary.online = online.checked; state.salary.at = Date.now(); render() }
  if (mode) mode.onchange = () => { state.salary.workMode = mode.value; state.salary.at = Date.now(); render() }
}

setInterval(renderSalaryLive, 1000)
render()
