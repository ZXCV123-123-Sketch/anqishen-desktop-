import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let adminCookie = ''
let employeeCookie = ''
let departmentId = null
let employeeId = null
let questionnaireId = null
let todoId = null
let collectionId = null
const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, { ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : cookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
try {
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(login.status === 200, '管理员登录失败')
  adminCookie = login.cookie
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `截止测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const username = `deadline${suffix}`
  const password = 'Deadline123!'
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username, displayName: `截止测试员工-${suffix}`, employeeNo: `DL-${suffix}`, departmentId, password }) })
  employeeId = employee.body.data.id

  const past = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  const candidates = [
    ['/api/questionnaires', { title: `过期问卷-${suffix}`, questions: [{ title: '是否完成？', type: 'single', required: true, options: ['是', '否'] }], employeeIds: [employeeId], dueAt: past }],
    ['/api/todo-tasks', { title: `过期待办-${suffix}`, employeeIds: [employeeId], dueAt: past }],
    ['/api/information-collections', { title: `过期收集-${suffix}`, fields: ['basic'], employeeIds: [employeeId], dueAt: past }],
  ]
  for (const [endpoint, payload] of candidates) {
    const response = await api(endpoint, { method: 'POST', body: JSON.stringify(payload) })
    assert(response.status === 400, `${endpoint} 仍然允许创建过去截止时间的任务`)
  }

  const questionnaire = await api('/api/questionnaires', { method: 'POST', body: JSON.stringify({ title: `截止问卷-${suffix}`, questions: [{ title: '是否完成？', type: 'single', required: true, options: ['是', '否'] }], employeeIds: [employeeId], dueAt: future }) })
  const todo = await api('/api/todo-tasks', { method: 'POST', body: JSON.stringify({ title: `截止待办-${suffix}`, employeeIds: [employeeId], dueAt: future }) })
  const collection = await api('/api/information-collections', { method: 'POST', body: JSON.stringify({ title: `截止收集-${suffix}`, fields: ['basic'], employeeIds: [employeeId], dueAt: future }) })
  assert(questionnaire.status === 201 && todo.status === 201 && collection.status === 201, '创建截止时间测试任务失败')
  questionnaireId = questionnaire.body.data.id
  todoId = todo.body.data.id
  collectionId = collection.body.data.id
  db.prepare('UPDATE questionnaires SET due_at = ? WHERE id = ?').run(past, questionnaireId)
  db.prepare('UPDATE todo_tasks SET due_at = ? WHERE id = ?').run(past, todoId)
  db.prepare('UPDATE information_collections SET due_at = ? WHERE id = ?').run(past, collectionId)

  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '')
  employeeCookie = employeeLogin.cookie
  const expiredQuestionnaire = await api(`/api/portal/questionnaires/${questionnaireId}/submit`, { method: 'POST', body: JSON.stringify({ answers: {} }) }, employeeCookie)
  const expiredTodo = await api(`/api/portal/todo-tasks/${todoId}/complete`, { method: 'POST', body: JSON.stringify({ note: '过期提交' }) }, employeeCookie)
  const expiredCollection = await api(`/api/portal/information-collections/${collectionId}/submit`, { method: 'POST', body: JSON.stringify({ note: '过期提交' }) }, employeeCookie)
  assert(expiredQuestionnaire.status === 409 && expiredQuestionnaire.body?.error?.code === 'QUESTIONNAIRE_EXPIRED', '过期问卷仍可提交')
  assert(expiredTodo.status === 409 && expiredTodo.body?.error?.code === 'TODO_TASK_EXPIRED', '过期待办仍可完成')
  assert(expiredCollection.status === 409 && expiredCollection.body?.error?.code === 'INFORMATION_COLLECTION_EXPIRED', '过期信息收集仍可提交')

  const deleteQuestionnaire = await api(`/api/questionnaires/${questionnaireId}`, { method: 'DELETE' })
  const deleteTodo = await api(`/api/todo-tasks/${todoId}`, { method: 'DELETE' })
  const deleteCollection = await api(`/api/information-collections/${collectionId}`, { method: 'DELETE' })
  assert(deleteQuestionnaire.status === 200 && deleteTodo.status === 200 && deleteCollection.status === 200, '软删除接口调用失败')
  assert(Boolean(db.prepare('SELECT admin_deleted_at FROM questionnaires WHERE id = ?').get(questionnaireId)?.admin_deleted_at), '问卷没有软删除')
  assert(Boolean(db.prepare('SELECT admin_deleted_at FROM todo_tasks WHERE id = ?').get(todoId)?.admin_deleted_at), '待办没有软删除')
  assert(Boolean(db.prepare('SELECT admin_deleted_at FROM information_collections WHERE id = ?').get(collectionId)?.admin_deleted_at), '信息收集没有软删除')
  const portalQuestionnaires = await api('/api/portal/questionnaires', {}, employeeCookie)
  const portalTodos = await api('/api/portal/todo-tasks', {}, employeeCookie)
  const portalCollections = await api('/api/portal/information-collections', {}, employeeCookie)
  assert(!portalQuestionnaires.body.data.items.some((item) => item.id === questionnaireId), '软删除后员工端仍能看到问卷')
  assert(!portalTodos.body.data.items.some((item) => item.id === todoId), '软删除后员工端仍能看到待办')
  assert(!portalCollections.body.data.items.some((item) => item.id === collectionId), '软删除后员工端仍能看到信息收集')

  console.log(JSON.stringify({ pastCreationRejected: true, questionnaireExpired: true, todoExpired: true, collectionExpired: true, questionnaireSoftDelete: true, todoSoftDelete: true, collectionSoftDelete: true, employeeHidden: true }, null, 2))
} finally {
  if (questionnaireId) db.prepare('DELETE FROM questionnaires WHERE id = ?').run(questionnaireId)
  if (todoId) db.prepare('DELETE FROM todo_tasks WHERE id = ?').run(todoId)
  if (collectionId) db.prepare('DELETE FROM information_collections WHERE id = ?').run(collectionId)
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}