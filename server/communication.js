import crypto from 'node:crypto'
import { db } from './database.js'

const RECALL_WINDOW_MS = 3 * 60 * 1000
const deletedColumnForAudience = (audience) => audience === 'employee' ? 'employee_deleted_at' : 'admin_deleted_at'

const mapMessage = (row) => ({
  id: row.id,
  employeeUserId: row.employee_user_id,
  employeeName: row.employee_name || null,
  departmentName: row.department_name || null,
  conversationAdminId: row.conversation_admin_id || null,
  conversationAdminName: row.conversation_admin_name || null,
  senderType: row.sender_type,
  senderUserId: row.sender_user_id || null,
  senderName: row.sender_name,
  content: row.recalled_at ? '' : row.content,
  attachment: !row.recalled_at && row.attachment_name ? { name: row.attachment_name, size: row.attachment_size, mimeType: row.attachment_mime || 'application/octet-stream' } : null,
  employeeReadAt: row.employee_read_at || null,
  adminReadAt: row.admin_read_at || null,
  recalledAt: row.recalled_at || null,
  recalledBy: row.recalled_by || null,
  forwardedFromId: row.forwarded_from_id || null,
  createdAt: row.created_at,
})

export function createCommunicationMessage({ employeeUserId, conversationAdminId, senderType, senderUserId, senderName, content, attachment = null, forwardedFromId = null }) {
  const id = crypto.randomUUID()
  const createdAt = new Date().toISOString()
  const employeeReadAt = senderType === 'employee' ? createdAt : null
  const adminReadAt = senderType === 'admin' ? createdAt : null
  db.prepare(`INSERT INTO communication_messages
    (id, employee_user_id, conversation_admin_id, sender_type, sender_user_id, sender_name, content, created_at,
      attachment_name, attachment_path, attachment_size, attachment_mime, employee_read_at, admin_read_at, forwarded_from_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, employeeUserId, conversationAdminId || null, senderType, senderUserId || null, senderName, content || '', createdAt,
      attachment?.name || null, attachment?.path || null, attachment?.size || null, attachment?.mimeType || null,
      employeeReadAt, adminReadAt, forwardedFromId || null)
  return getCommunicationMessageById(id)
}

export function getCommunicationMessageById(id) {
  const row = db.prepare(`SELECT m.*, u.display_name AS employee_name, d.name AS department_name,
      ca.display_name AS conversation_admin_name
    FROM communication_messages m
    JOIN users u ON u.id = m.employee_user_id
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN users ca ON ca.id = m.conversation_admin_id
    WHERE m.id = ?`).get(id)
  return row ? mapMessage(row) : null
}

export function getCommunicationMessageRecordById(id) {
  return db.prepare('SELECT * FROM communication_messages WHERE id = ?').get(id) || null
}

export function listCommunicationMessages(employeeUserId, { conversationAdminId = null, limit = 120, audience = 'admin' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 120, 1), 300)
  const deletedColumn = deletedColumnForAudience(audience)
  const params = [employeeUserId]
  let adminClause = ''
  if (conversationAdminId) {
    adminClause = 'AND m.conversation_admin_id = ?'
    params.push(conversationAdminId)
  }
  params.push(safeLimit)
  const rows = db.prepare(`SELECT m.*, u.display_name AS employee_name, d.name AS department_name,
      ca.display_name AS conversation_admin_name
    FROM communication_messages m
    JOIN users u ON u.id = m.employee_user_id
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN users ca ON ca.id = m.conversation_admin_id
    WHERE m.employee_user_id = ? AND m.${deletedColumn} IS NULL ${adminClause}
    ORDER BY m.created_at DESC
    LIMIT ?`).all(...params)
  return rows.reverse().map(mapMessage)
}

export function listCommunicationConversationsForEmployee(employeeUserId) {
  const rows = db.prepare(`SELECT m.conversation_admin_id, admin.display_name AS admin_name,
      MAX(m.created_at) AS updated_at,
      SUM(CASE WHEN m.sender_type = 'admin' AND m.employee_read_at IS NULL AND m.recalled_at IS NULL THEN 1 ELSE 0 END) AS unread_count,
      (SELECT CASE WHEN m2.recalled_at IS NOT NULL THEN '消息已撤回' ELSE m2.content END FROM communication_messages m2
        WHERE m2.employee_user_id = m.employee_user_id AND m2.conversation_admin_id = m.conversation_admin_id
          AND m2.employee_deleted_at IS NULL
        ORDER BY m2.created_at DESC LIMIT 1) AS last_content,
      (SELECT m2.attachment_name FROM communication_messages m2
        WHERE m2.employee_user_id = m.employee_user_id AND m2.conversation_admin_id = m.conversation_admin_id
          AND m2.employee_deleted_at IS NULL AND m2.recalled_at IS NULL
        ORDER BY m2.created_at DESC LIMIT 1) AS last_attachment_name,
      (SELECT m2.sender_type FROM communication_messages m2
        WHERE m2.employee_user_id = m.employee_user_id AND m2.conversation_admin_id = m.conversation_admin_id
          AND m2.employee_deleted_at IS NULL
        ORDER BY m2.created_at DESC LIMIT 1) AS last_sender_type,
      (SELECT m2.recalled_at FROM communication_messages m2
        WHERE m2.employee_user_id = m.employee_user_id AND m2.conversation_admin_id = m.conversation_admin_id
          AND m2.employee_deleted_at IS NULL
        ORDER BY m2.created_at DESC LIMIT 1) AS last_recalled_at
    FROM communication_messages m
    JOIN users admin ON admin.id = m.conversation_admin_id
    WHERE m.employee_user_id = ? AND m.conversation_admin_id IS NOT NULL AND m.employee_deleted_at IS NULL
    GROUP BY m.conversation_admin_id, admin.display_name, m.employee_user_id
    ORDER BY updated_at DESC`).all(employeeUserId)
  return rows.map((row) => ({
    adminUserId: row.conversation_admin_id,
    adminName: row.admin_name || '管理员',
    unreadCount: Number(row.unread_count || 0),
    lastMessage: row.last_recalled_at ? '消息已撤回' : row.last_attachment_name ? `[附件] ${row.last_attachment_name}` : (row.last_content || ''),
    lastSenderType: row.last_sender_type,
    updatedAt: row.updated_at,
  }))
}

export function markCommunicationMessagesRead(employeeUserId, conversationAdminId, readerType) {
  const timestamp = new Date().toISOString()
  if (readerType === 'employee') {
    db.prepare(`UPDATE communication_messages SET employee_read_at = ?
      WHERE employee_user_id = ? AND conversation_admin_id = ? AND sender_type = 'admin'
        AND employee_read_at IS NULL AND recalled_at IS NULL AND employee_deleted_at IS NULL`)
      .run(timestamp, employeeUserId, conversationAdminId)
  } else {
    db.prepare(`UPDATE communication_messages SET admin_read_at = ?
      WHERE employee_user_id = ? AND conversation_admin_id = ? AND sender_type = 'employee'
        AND admin_read_at IS NULL AND recalled_at IS NULL AND admin_deleted_at IS NULL`)
      .run(timestamp, employeeUserId, conversationAdminId)
  }
  return timestamp
}

export function deleteCommunicationMessages({ employeeUserId, conversationAdminId, messageIds = [], audience = 'admin' }) {
  const ids = [...new Set(messageIds.map(String).filter(Boolean))]
  if (!ids.length) return { deletedIds: [] }
  const deletedColumn = deletedColumnForAudience(audience)
  const placeholders = ids.map(() => '?').join(', ')
  const timestamp = new Date().toISOString()
  const allowed = db.prepare(`SELECT id FROM communication_messages
    WHERE employee_user_id = ? AND conversation_admin_id = ? AND id IN (${placeholders})`).all(employeeUserId, conversationAdminId, ...ids)
  const allowedIds = allowed.map((row) => row.id)
  if (!allowedIds.length) return { deletedIds: [] }
  const allowedPlaceholders = allowedIds.map(() => '?').join(', ')
  db.prepare(`UPDATE communication_messages SET ${deletedColumn} = ?
    WHERE employee_user_id = ? AND conversation_admin_id = ? AND id IN (${allowedPlaceholders})`)
    .run(timestamp, employeeUserId, conversationAdminId, ...allowedIds)
  return { deletedIds: allowedIds, deletedAt: timestamp }
}

export function recallCommunicationMessage({ id, employeeUserId, conversationAdminId, senderType, senderUserId }) {
  const row = getCommunicationMessageRecordById(id)
  if (!row || row.employee_user_id !== employeeUserId || row.conversation_admin_id !== conversationAdminId) {
    return { error: { status: 404, code: 'CHAT_MESSAGE_NOT_FOUND', message: '消息不存在或已被删除' } }
  }
  if (row.sender_type !== senderType || row.sender_user_id !== senderUserId) {
    return { error: { status: 403, code: 'CHAT_RECALL_DENIED', message: '只能撤回自己发送的消息' } }
  }
  if (row.recalled_at) {
    return { error: { status: 409, code: 'CHAT_MESSAGE_ALREADY_RECALLED', message: '该消息已经撤回' } }
  }
  const createdAt = new Date(row.created_at).getTime()
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > RECALL_WINDOW_MS) {
    return { error: { status: 409, code: 'CHAT_RECALL_WINDOW_EXPIRED', message: '消息发送超过 3 分钟，已经无法撤回' } }
  }
  const recalledAt = new Date().toISOString()
  db.prepare('UPDATE communication_messages SET recalled_at = ?, recalled_by = ? WHERE id = ?')
    .run(recalledAt, senderUserId, id)
  return { message: getCommunicationMessageById(id) }
}

export function listCommunicationLogs({ employeeUserIds = [], q = '', direction = 'all', limit = 200, offset = 0 } = {}) {
  const ids = [...new Set(employeeUserIds.map(String).filter(Boolean))]
  if (!ids.length) return { items: [], total: 0 }
  const placeholders = ids.map(() => '?').join(', ')
  const clauses = [`m.employee_user_id IN (${placeholders})`]
  const values = [...ids]
  if (direction === 'admin' || direction === 'employee') {
    clauses.push('m.sender_type = ?')
    values.push(direction)
  }
  const keyword = String(q || '').trim()
  if (keyword) {
    clauses.push('(m.content LIKE ? OR m.sender_name LIKE ? OR u.display_name LIKE ? OR m.attachment_name LIKE ?)')
    const pattern = `%${keyword}%`
    values.push(pattern, pattern, pattern, pattern)
  }
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500)
  const safeOffset = Math.max(Number(offset) || 0, 0)
  const where = clauses.join(' AND ')
  const totalRow = db.prepare(`SELECT COUNT(*) AS total
    FROM communication_messages m
    JOIN users u ON u.id = m.employee_user_id
    WHERE ${where}`).get(...values)
  const rows = db.prepare(`SELECT m.*, u.display_name AS employee_name, d.name AS department_name,
      ca.display_name AS conversation_admin_name
    FROM communication_messages m
    JOIN users u ON u.id = m.employee_user_id
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN users ca ON ca.id = m.conversation_admin_id
    WHERE ${where}
    ORDER BY m.created_at DESC
    LIMIT ? OFFSET ?`).all(...values, safeLimit, safeOffset)
  return { items: rows.map(mapMessage), total: Number(totalRow?.total || 0), limit: safeLimit, offset: safeOffset }
}