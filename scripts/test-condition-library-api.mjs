const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let cookie = ''
let templateId = null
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
  const invalidCases = [
    { name: '', matchMode: 'all', conditions: [{ field: 'deviceOs', operator: 'equals', value: 'Windows' }] },
    { name: '无条件', matchMode: 'all', conditions: [] },
    { name: '错误字段', matchMode: 'all', conditions: [{ field: 'invalidField', operator: 'equals', value: 'x' }] },
    { name: '错误运算符', matchMode: 'all', conditions: [{ field: 'deviceOs', operator: 'invalidOperator', value: 'x' }] },
    { name: '空值', matchMode: 'all', conditions: [{ field: 'deviceOs', operator: 'equals', value: '' }] },
    { name: '条件过多', matchMode: 'all', conditions: Array.from({ length: 21 }, (_, index) => ({ field: 'deviceOs', operator: 'equals', value: `v${index}` })) },
  ]
  for (const payload of invalidCases) {
    const response = await api('/api/condition-templates', { method: 'POST', body: JSON.stringify(payload) })
    assert(response.status === 400, `错误条件模板未被拒绝: ${payload.name}`)
  }

  const created = await api('/api/condition-templates', { method: 'POST', body: JSON.stringify({ name: `非工作时间设计软件-${suffix}`, category: 'application', description: 'API测试条件模板', matchMode: 'any', enabled: true, conditions: [{ id: 'duplicate-id', field: 'appName', operator: 'contains', value: 'Photoshop' }, { id: 'duplicate-id', field: 'timeRange', operator: 'between', value: '19:00-23:59' }] }) })
  assert(created.status === 201, `创建条件模板失败 ${created.status} ${JSON.stringify(created.body)}`)
  templateId = created.body.data.id
  assert(created.body.data.conditionCount === 2 && created.body.data.matchMode === 'any', '条件模板字段没有正确保存')
  assert(created.body.data.conditions[0].id !== created.body.data.conditions[1].id, '重复条件 ID 没有被重新生成')
  assert(created.body.data.conditions[1].value === '19:00-23:59', '条件值没有正确保存')

  const list = await api('/api/condition-templates')
  assert(list.body.data.items.some((item) => item.id === templateId), '条件模板列表缺少新记录')
  assert(list.body.data.stats.total >= 1 && list.body.data.stats.anyMatch >= 1, '条件库统计不正确')

  const updated = await api(`/api/condition-templates/${templateId}`, { method: 'PATCH', body: JSON.stringify({ name: `下班后设计软件-${suffix}`, category: 'time', matchMode: 'all', enabled: false, conditions: [{ field: 'timeRange', operator: 'between', value: '18:00-23:59' }, { field: 'appName', operator: 'starts_with', value: 'Adobe' }] }) })
  assert(updated.status === 200 && updated.body.data.matchMode === 'all' && !updated.body.data.enabled, '条件模板更新失败')
  assert(updated.body.data.conditions[0].field === 'timeRange', '条件顺序更新失败')

  const removed = await api(`/api/condition-templates/${templateId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除条件模板失败')
  templateId = null
  console.log(JSON.stringify({ validation: true, created: true, duplicateConditionIdsFixed: true, listed: true, stats: true, updated: true, deleted: true }, null, 2))
} finally {
  if (templateId) await api(`/api/condition-templates/${templateId}`, { method: 'DELETE' }).catch(() => {})
}