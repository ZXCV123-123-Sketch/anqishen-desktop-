import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let adminCookie = ''
let employeeCookie = ''
let employeeId = null
let departmentId = null
let workflowId = null
const requestIds = []
const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : cookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(adminLogin.status === 200, '管理员登录失败')
  adminCookie = adminLogin.cookie
  const approvers = await api('/api/approval-workflow-approvers')
  const adminApprover = approvers.body.data.find((item) => item.username === 'admin')
  assert(adminApprover, '缺少管理员审批人')
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `审批部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const username = `approval${suffix}`
  const password = 'ApprovalTest123!'
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: `审批员工-${suffix}`, employeeNo: `AR-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id
  const workflow = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: `审批中心测试流程-${suffix}`, category: 'software', enabled: true, steps: [{ name: '管理员初审', approverType: 'specified_admin', approverId: adminApprover.id, slaHours: 24 }, { name: '超级管理员复核', approverType: 'super_admin', slaHours: 24 }] }) })
  assert(workflow.status === 201, '创建测试审批流程失败')
  workflowId = workflow.body.data.id

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  employeeCookie = employeeLogin.cookie
  const workflows = await api('/api/portal/approval-workflows', {}, employeeCookie)
  assert(workflows.body.data.items.some((item) => item.id === workflowId), '员工端没有可用的审批流程')

  const created = await api('/api/portal/approval-requests', { method: 'POST', body: JSON.stringify({ workflowTemplateId: workflowId, title: `安装软件申请-${suffix}`, reason: '工作需要安装设计软件' }) }, employeeCookie)
  assert(created.status === 201 && created.body.data.status === 'pending', '员工提交审批失败')
  const requestId = created.body.data.id
  requestIds.push(requestId)
  assert(created.body.data.currentStep.name === '管理员初审' && created.body.data.stepCount === 2, '审批流程节点初始化不正确')

  let pending = await api('/api/approval-requests?scope=pending')
  assert(pending.body.data.items.some((item) => item.id === requestId), '管理员待审批列表没有新申请')
  const firstApprove = await api(`/api/approval-requests/${requestId}/decision`, { method: 'POST', body: JSON.stringify({ decision: 'approve', note: '初审通过' }) })
  assert(firstApprove.status === 200 && firstApprove.body.data.status === 'pending' && firstApprove.body.data.currentStep.name === '超级管理员复核', '第一级审批后没有进入下一节点')
  pending = await api('/api/approval-requests?scope=pending')
  assert(pending.body.data.items.some((item) => item.id === requestId), '第二级审批没有出现在待审批列表')
  const secondApprove = await api(`/api/approval-requests/${requestId}/decision`, { method: 'POST', body: JSON.stringify({ decision: 'approve', note: '复核通过' }) })
  assert(secondApprove.status === 200 && secondApprove.body.data.status === 'approved', '最后一级审批后状态不是已通过')
  const employeeRequests = await api('/api/portal/approval-requests', {}, employeeCookie)
  assert(employeeRequests.body.data.items.find((item) => item.id === requestId)?.status === 'approved', '员工端没有看到审批通过状态')

  const rejectedCreated = await api('/api/portal/approval-requests', { method: 'POST', body: JSON.stringify({ workflowTemplateId: workflowId, title: `驳回测试-${suffix}`, reason: '测试驳回流程' }) }, employeeCookie)
  const rejectedId = rejectedCreated.body.data.id
  requestIds.push(rejectedId)
  const rejected = await api(`/api/approval-requests/${rejectedId}/decision`, { method: 'POST', body: JSON.stringify({ decision: 'reject', note: '资料不完整' }) })
  assert(rejected.status === 200 && rejected.body.data.status === 'rejected' && rejected.body.data.steps[1].status === 'cancelled', '驳回流程状态不正确')

  const cancelledCreated = await api('/api/portal/approval-requests', { method: 'POST', body: JSON.stringify({ workflowTemplateId: workflowId, title: `取消测试-${suffix}`, reason: '测试员工取消申请' }) }, employeeCookie)
  const cancelledId = cancelledCreated.body.data.id
  requestIds.push(cancelledId)
  const cancelled = await api(`/api/portal/approval-requests/${cancelledId}/cancel`, { method: 'POST', body: '{}' }, employeeCookie)
  assert(cancelled.status === 200 && cancelled.body.data.status === 'cancelled', '员工取消审批失败')

  console.log(JSON.stringify({ workflowAvailable: true, submitted: true, firstStepApproved: true, secondStepApproved: true, employeeStatusVisible: true, rejected: true, cancelled: true }, null, 2))
} finally {
  for (const id of requestIds) db.prepare('DELETE FROM approval_requests WHERE id = ?').run(id)
  if (workflowId) await api(`/api/approval-workflow-templates/${workflowId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}