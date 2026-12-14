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
    { name: '', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误内容', content: '', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误类型', content: '测试', watermarkType: 'invalid', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误排版', content: '测试', watermarkType: 'screen', layout: 'invalid', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误颜色', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: 'red', opacity: 18, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误透明度', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 101, fontSize: 22, rotation: -28, density: 3 },
    { name: '错误字号', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 5, rotation: -28, density: 3 },
    { name: '错误角度', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: 181, density: 3 },
    { name: '错误密度', content: '测试', watermarkType: 'screen', layout: 'diagonal', color: '#6b8eb5', opacity: 18, fontSize: 22, rotation: -28, density: 11 },
  ]
  for (const payload of invalidCases) {
    const response = await api('/api/watermark-templates', { method: 'POST', body: JSON.stringify(payload) })
    assert(response.status === 400, `错误参数未被拒绝: ${payload.name}`)
  }

  const created = await api('/api/watermark-templates', { method: 'POST', body: JSON.stringify({ name: `API水印模板-${suffix}`, watermarkType: 'all', content: '${companyName} · ${employeeName} · ${employeeNo}', layout: 'diagonal', color: '#4f7fa8', opacity: 21, fontSize: 26, rotation: -32, density: 4, enabled: true }) })
  assert(created.status === 201, `创建水印模板失败 ${created.status} ${JSON.stringify(created.body)}`)
  templateId = created.body.data.id
  assert(created.body.data.watermarkType === 'all' && created.body.data.opacity === 21 && created.body.data.fontSize === 26, '水印模板字段没有正确保存')
  const list = await api('/api/watermark-templates')
  const listed = list.body.data.items.find((item) => item.id === templateId)
  assert(listed && list.body.data.stats.total >= 1 && list.body.data.stats.screen >= 1, '水印模板列表或统计不正确')

  const updated = await api(`/api/watermark-templates/${templateId}`, { method: 'PATCH', body: JSON.stringify({ name: `API文档水印-${suffix}`, watermarkType: 'document', layout: 'center', color: '#a23b32', opacity: 35, fontSize: 32, rotation: 0, density: 1, enabled: false }) })
  assert(updated.status === 200, '更新水印模板失败')
  assert(updated.body.data.watermarkType === 'document' && updated.body.data.layout === 'center' && !updated.body.data.enabled, '水印模板更新字段不正确')
  const enabled = await api(`/api/watermark-templates/${templateId}`, { method: 'PATCH', body: JSON.stringify({ enabled: true }) })
  assert(enabled.status === 200 && enabled.body.data.enabled, '启用或停用水印模板失败')

  const removed = await api(`/api/watermark-templates/${templateId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除水印模板失败')
  templateId = null
  console.log(JSON.stringify({ validation: true, created: true, listed: true, stats: true, updated: true, toggled: true, deleted: true }, null, 2))
} finally {
  if (templateId) await api(`/api/watermark-templates/${templateId}`, { method: 'DELETE' }).catch(() => {})
}