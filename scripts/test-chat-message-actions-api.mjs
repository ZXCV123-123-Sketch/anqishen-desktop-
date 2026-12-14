import { WebSocket } from 'ws'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
let adminCookie = ''
let employeeACookie = ''
let departmentId = null
let employeeAId = null
let employeeBId = null
let adminUserId = null
const sockets = []
const api = async (url, options = {}, cookie = adminCookie) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  return { status: response.status, body: await response.json().catch(() => null), cookie: setCookie ? setCookie.split(';')[0] : cookie }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const createChatSocket = (url, cookie) => {
  const ws = new WebSocket(url, { headers: { Cookie: cookie } })
  const queue = []
  const waiters = []
  let closedError = null
  ws.on('message', (raw) => {
    let payload = null
    try { payload = JSON.parse(raw.toString()) } catch {}
    if (!payload) return
    const waiterIndex = waiters.findIndex((waiter) => waiter.predicate(payload))
    if (waiterIndex >= 0) {
      const [waiter] = waiters.splice(waiterIndex, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(payload)
    } else {
      queue.push(payload)
    }
  })
  ws.on('error', (error) => { closedError = error })
  const waitFor = (predicate, timeout = 5000) => {
    const index = queue.findIndex(predicate)
    if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0])
    if (closedError) return Promise.reject(closedError)
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject }
      waiter.timer = setTimeout(() => {
        const current = waiters.indexOf(waiter)
        if (current >= 0) waiters.splice(current, 1)
        reject(new Error('等待 WebSocket 消息超时'))
      }, timeout)
      waiters.push(waiter)
    })
  }
  sockets.push(ws)
  return { ws, waitFor }
}
const openSocket = async (url, cookie, type) => {
  const socket = createChatSocket(url, cookie)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${type} WebSocket 连接超时`)), 5000)
    socket.ws.once('open', () => { clearTimeout(timer); resolve() })
    socket.ws.once('error', (error) => { clearTimeout(timer); reject(error) })
  })
  await socket.waitFor((payload) => payload.type === 'chat-ready', 5000)
  return socket
}
const sendAdminMessage = async (socket, content) => {
  socket.ws.send(JSON.stringify({ type: 'chat-send', content }))
  return socket.waitFor((payload) => payload.type === 'chat-message' && payload.message?.content === content, 5000).then((payload) => payload.message)
}

try {
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) }, '')
  assert(adminLogin.status === 200, '管理员登录失败')
  adminCookie = adminLogin.cookie
  adminUserId = adminLogin.body.data.user.id
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `聊天操作部门-${suffix}`, parentId: 'company' }) })
  assert(department.status === 201, '创建测试部门失败')
  departmentId = department.body.data.id
  const employeePassword = 'ChatAction123!'
  const employeeA = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `chatA${suffix}`, displayName: `聊天员工A-${suffix}`, employeeNo: `CA-${suffix}`, departmentId, password: employeePassword }) })
  const employeeB = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `chatB${suffix}`, displayName: `聊天员工B-${suffix}`, employeeNo: `CB-${suffix}`, departmentId, password: employeePassword }) })
  assert(employeeA.status === 201 && employeeB.status === 201, '创建测试员工失败')
  employeeAId = employeeA.body.data.id
  employeeBId = employeeB.body.data.id
  const employeeLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: `chatA${suffix}`, password: employeePassword }) }, '')
  assert(employeeLogin.status === 200, '员工 A 登录失败')
  employeeACookie = employeeLogin.cookie

  const adminSocket = await openSocket(`ws://127.0.0.1:8787/admin-chat-ws?employeeId=${encodeURIComponent(employeeAId)}`, adminCookie, '管理员')
  const employeeSocket = await openSocket('ws://127.0.0.1:8787/portal-chat-ws', employeeACookie, '员工')

  const recallText = `三分钟内撤回-${suffix}`
  const recallMessage = await sendAdminMessage(adminSocket, recallText)
  await employeeSocket.waitFor((payload) => payload.type === 'chat-message' && payload.message?.id === recallMessage.id, 5000)
  const recalled = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages/${encodeURIComponent(recallMessage.id)}/recall`, { method: 'POST' })
  assert(recalled.status === 200 && recalled.body.data.recalledAt, '三分钟内消息撤回失败')
  await employeeSocket.waitFor((payload) => payload.type === 'chat-message-updated' && payload.message?.id === recallMessage.id && payload.message.recalledAt, 5000)
  const employeeRecallAdmin = await api(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/${encodeURIComponent(recallMessage.id)}/recall`, { method: 'POST' }, employeeACookie)
  assert(employeeRecallAdmin.status === 403, '员工可以撤回管理员发送的消息')

  const deleteText = `端侧独立删除-${suffix}`
  const deleteMessage = await sendAdminMessage(adminSocket, deleteText)
  const adminDelete = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages/delete`, { method: 'POST', body: JSON.stringify({ messageIds: [deleteMessage.id] }) })
  assert(adminDelete.status === 200 && adminDelete.body.data.count === 1, '管理端删除消息失败')
  const adminAfterDelete = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages`)
  assert(!adminAfterDelete.body.data.messages.some((message) => message.id === deleteMessage.id), '管理端删除后仍能看到消息')
  const employeeAfterAdminDelete = await api(`/api/portal/communication/messages?adminUserId=${encodeURIComponent(adminUserId)}`, {}, employeeACookie)
  assert(employeeAfterAdminDelete.body.data.messages.some((message) => message.id === deleteMessage.id), '管理端删除错误影响了员工端')
  const employeeDelete = await api(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/delete`, { method: 'POST', body: JSON.stringify({ messageIds: [deleteMessage.id] }) }, employeeACookie)
  assert(employeeDelete.status === 200, '员工端删除消息失败')
  const employeeAfterOwnDelete = await api(`/api/portal/communication/messages?adminUserId=${encodeURIComponent(adminUserId)}`, {}, employeeACookie)
  assert(!employeeAfterOwnDelete.body.data.messages.some((message) => message.id === deleteMessage.id), '员工端删除后仍能看到消息')

  const forwardTextOne = `批量转发一-${suffix}`
  const forwardTextTwo = `批量转发二-${suffix}`
  const forwardOne = await sendAdminMessage(adminSocket, forwardTextOne)
  const forwardTwo = await sendAdminMessage(adminSocket, forwardTextTwo)
  const forwarded = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages/forward`, { method: 'POST', body: JSON.stringify({ messageIds: [forwardOne.id, forwardTwo.id], employeeIds: [employeeBId] }) })
  assert(forwarded.status === 201 && forwarded.body.data.count === 2, '批量转发消息失败')
  const employeeBMessages = await api(`/api/admin/communication/${encodeURIComponent(employeeBId)}/messages`)
  const forwardedContents = employeeBMessages.body.data.messages.map((message) => message.content)
  assert(forwardedContents.includes(forwardTextOne) && forwardedContents.includes(forwardTextTwo), '转发目标没有收到消息')
  assert(employeeBMessages.body.data.messages.filter((message) => [forwardTextOne, forwardTextTwo].includes(message.content)).every((message) => message.forwardedFromId), '转发消息没有记录来源')

  const translation = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages/${encodeURIComponent(forwardOne.id)}/translate`, { method: 'POST', body: JSON.stringify({ targetLanguage: 'en' }) })
  assert(translation.status === 200 && translation.body.data.translatedText, '消息翻译接口失败')

  const expiredText = `超过三分钟不可撤回-${suffix}`
  const expiredMessage = await sendAdminMessage(adminSocket, expiredText)
  db.prepare('UPDATE communication_messages SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 4 * 60 * 1000).toISOString(), expiredMessage.id)
  const expiredRecall = await api(`/api/admin/communication/${encodeURIComponent(employeeAId)}/messages/${encodeURIComponent(expiredMessage.id)}/recall`, { method: 'POST' })
  assert(expiredRecall.status === 409 && expiredRecall.body?.error?.code === 'CHAT_RECALL_WINDOW_EXPIRED', '超过三分钟仍可撤回消息')

  console.log(JSON.stringify({
    recallWithinThreeMinutes: true,
    recallBroadcast: true,
    nonSenderRecallDenied: true,
    adminDeleteDoesNotAffectEmployee: true,
    employeeDeleteIndependent: true,
    batchForward: true,
    forwardedSourceTracked: true,
    translationEndpoint: true,
    recallWindowEnforced: true,
  }, null, 2))
} finally {
  sockets.forEach((socket) => { try { socket.close() } catch {} })
  await wait(100)
  if (employeeAId) await api(`/api/admin/employees/${employeeAId}`, { method: 'DELETE' }).catch(() => {})
  if (employeeBId) await api(`/api/admin/employees/${employeeBId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}