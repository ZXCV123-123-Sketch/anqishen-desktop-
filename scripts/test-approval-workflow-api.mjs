const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
const templateIds = []
let temporaryAdminId = null
const api = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  assert(login.status === 200, '管理员登录失败')
  const approvers = await api('/api/approval-workflow-approvers')
  assert(approvers.status === 200 && approvers.body.data.length > 0, '审批人列表为空')
  const adminApprover = approvers.body.data.find((item) => item.username === 'admin')
  assert(adminApprover, '审批人列表缺少超级管理员')

  const temporaryAdmin = await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ username: `approver${suffix}`, displayName: `临时审批人-${suffix}`, role: 'admin', password: 'Approver123!', allDepartments: true, allMenus: true }) })
  assert(temporaryAdmin.status === 201, `创建临时审批人失败 ${temporaryAdmin.status}`)
  temporaryAdminId = temporaryAdmin.body.data.id
  let approverList = await api('/api/approval-workflow-approvers')
  assert(approverList.body.data.some((item) => item.id === temporaryAdminId), '可用管理员没有出现在审批人列表')

  const lockedTemplate = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({
    name: `锁定审批人流程-${suffix}`,
    category: 'device',
    enabled: false,
    steps: [{ id: 'locked-step', name: '临时管理员审批', approverType: 'specified_admin', approverId: temporaryAdminId, slaHours: 24 }],
  }) })
  assert(lockedTemplate.status === 201, '创建锁定审批人测试流程失败')
  templateIds.push(lockedTemplate.body.data.id)

  const lock = await api(`/api/admin/users/${temporaryAdminId}/lock`, { method: 'PATCH', body: JSON.stringify({ locked: true }) })
  assert(lock.status === 200, '锁定临时审批人失败')
  approverList = await api('/api/approval-workflow-approvers')
  assert(!approverList.body.data.some((item) => item.id === temporaryAdminId), '已锁定管理员仍出现在审批人列表')
  const listAfterLock = await api('/api/approval-workflow-templates')
  const decorated = listAfterLock.body.data.items.find((item) => item.id === lockedTemplate.body.data.id)
  assert(decorated?.hasUnavailableApprover === true && decorated.steps[0].approverAvailable === false, '流程未标记失效审批人')
  const enableInvalid = await api(`/api/approval-workflow-templates/${lockedTemplate.body.data.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: true }) })
  assert(enableInvalid.status === 400, '审批人失效的流程仍可被启用')
  const invalidLockedApprover = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '锁定审批人流程', category: 'remote', steps: [{ name: '锁定管理员', approverType: 'specified_admin', approverId: temporaryAdminId, slaHours: 24 }] }) })
  assert(invalidLockedApprover.status === 400, '锁定管理员仍可被选为审批人')

  const missingSteps = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '错误流程', category: 'remote', steps: [] }) })
  assert(missingSteps.status === 400, '空审批节点未被拒绝')
  const missingApprover = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '错误指定审批人', category: 'remote', steps: [{ name: '管理员审批', approverType: 'specified_admin', approverId: '', slaHours: 24 }] }) })
  assert(missingApprover.status === 400, '指定管理员节点未选择审批人时未被拒绝')
  const invalidType = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '错误审批类型', category: 'remote', steps: [{ name: '错误节点', approverType: 'invalid_type', slaHours: 24 }] }) })
  assert(invalidType.status === 400, '错误审批人类型未被拒绝')
  const invalidSla = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '错误时限', category: 'remote', steps: [{ name: '错误节点', approverType: 'department_head', slaHours: 0 }] }) })
  assert(invalidSla.status === 400, '错误处理时限未被拒绝')
  const tooManySteps = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({ name: '节点过多', category: 'remote', steps: Array.from({ length: 9 }, (_, index) => ({ name: `节点${index + 1}`, approverType: 'department_head', slaHours: 24 })) }) })
  assert(tooManySteps.status === 400, '超过 8 个审批节点未被拒绝')

  const created = await api('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify({
    name: `远程协助审批-${suffix}`,
    category: 'remote',
    description: 'API测试审批流程',
    enabled: true,
    steps: [
      { id: 'duplicate-step-id', name: '部门负责人审批', approverType: 'department_head', slaHours: 12 },
      { id: 'duplicate-step-id', name: '超级管理员复核', approverType: 'specified_admin', approverId: adminApprover.id, slaHours: 24 },
    ],
  }) })
  assert(created.status === 201, `创建审批流程失败 ${created.status} ${JSON.stringify(created.body)}`)
  const templateId = created.body.data.id
  templateIds.push(templateId)
  assert(created.body.data.stepCount === 2, '审批节点数量不正确')
  assert(created.body.data.steps[0].id !== created.body.data.steps[1].id, '重复节点 ID 没有被重新生成')
  assert(created.body.data.steps[1].approverName === adminApprover.displayName, '指定管理员名称没有保存')

  const list = await api('/api/approval-workflow-templates')
  const listed = list.body.data.items.find((item) => item.id === templateId)
  assert(listed && list.body.data.stats.totalSteps >= 2, '审批流程列表或统计不正确')

  const updated = await api(`/api/approval-workflow-templates/${templateId}`, { method: 'PATCH', body: JSON.stringify({
    name: `远程协助停用流程-${suffix}`,
    enabled: false,
    steps: [
      { name: '超级管理员复核', approverType: 'specified_admin', approverId: adminApprover.id, slaHours: 24 },
      { name: '部门负责人终审', approverType: 'department_head', slaHours: 12 },
    ],
  }) })
  assert(updated.status === 200 && !updated.body.data.enabled, '审批流程状态更新失败')
  assert(updated.body.data.steps[0].name === '超级管理员复核', '审批节点顺序更新失败')

  const removed = await api(`/api/approval-workflow-templates/${templateId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除审批流程失败')
  templateIds.splice(templateIds.indexOf(templateId), 1)
  console.log(JSON.stringify({ approvers: true, inactiveApproverBlocked: true, unavailableApproverMarked: true, validation: true, duplicateStepIdsFixed: true, created: true, orderedSteps: true, listed: true, updated: true, deleted: true }, null, 2))
} finally {
  for (const id of templateIds) await api(`/api/approval-workflow-templates/${id}`, { method: 'DELETE' }).catch(() => {})
  if (temporaryAdminId) await api(`/api/admin/users/${temporaryAdminId}`, { method: 'DELETE' }).catch(() => {})
}