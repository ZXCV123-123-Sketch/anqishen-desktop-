import crypto from 'node:crypto'
import { db } from './database.js'

const recipientSelect = `SELECT r.*, u.display_name, u.username, u.employee_no, u.active AS employee_active,
    d.name AS department_name FROM todo_task_recipients r
  LEFT JOIN users u ON u.id = r.employee_user_id
  LEFT JOIN departments d ON d.id = u.department_id`

const listAttachments = (recipientId) => db.prepare(`SELECT id, original_name, mime_type, file_size, created_at
  FROM todo_task_attachments WHERE recipient_id = ? ORDER BY created_at, original_name`).all(recipientId).map((row) => ({
  id: row.id,
  name: row.original_name,
  mimeType: row.mime_type || 'application/octet-stream',
  size: Number(row.file_size || 0),
  createdAt: row.created_at,
}))

const mapRecipient = (row) => ({
  id: row.id,
  taskId: row.task_id,
  employeeUserId: row.employee_user_id,
  employeeName: row.display_name || '已删除员工',
  username: row.username || '',
  employeeNo: row.employee_no || '',
  departmentName: row.department_name || '未分组',
  active: Boolean(row.employee_active),
  status: row.status,
  completionNote: row.completion_note || '',
  completedAt: row.completed_at || null,
  deletedAt: row.deleted_at || null,
  attachments: listAttachments(row.id),
  createdAt: row.created_at,
})

const mapTask = (row, recipients = []) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  priority: row.priority,
  dueAt: row.due_at || null,
  status: row.status,
  createdBy: row.created_by || null,
  senderName: row.sender_name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  recipients,
  recipientCount: recipients.length,
  completedCount: recipients.filter((recipient) => recipient.status === 'completed').length,
  pendingCount: recipients.filter((recipient) => recipient.status !== 'completed').length,
})

export function getTodoTaskById(id) {
  const row = db.prepare('SELECT * FROM todo_tasks WHERE id = ?').get(id)
  if (!row) return null
  const recipients = db.prepare(`${recipientSelect} WHERE r.task_id = ? ORDER BY r.created_at, u.display_name`).all(id).map(mapRecipient)
  return mapTask(row, recipients)
}

export function listTodoTasks({ limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  return db.prepare('SELECT * FROM todo_tasks WHERE admin_deleted_at IS NULL ORDER BY created_at DESC LIMIT ?').all(safeLimit).map((row) => getTodoTaskById(row.id)).filter((task) => task && task.recipientCount > 0)
}

export function createTodoTask({ title, description = '', priority = 'normal', dueAt = null, createdBy = null, senderName, employeeUserIds = [] }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  const uniqueEmployeeIds = [...new Set(employeeUserIds.map(String).filter(Boolean))]
  if (!uniqueEmployeeIds.length) throw new Error('请至少选择一名员工')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO todo_tasks (id, tenant_id, title, description, priority, due_at, status, created_by, sender_name, created_at, updated_at)
      VALUES (?, 'company', ?, ?, ?, ?, 'active', ?, ?, ?, ?)`).run(id, title, description, priority, dueAt || null, createdBy || null, senderName, timestamp, timestamp)
    const insertRecipient = db.prepare(`INSERT INTO todo_task_recipients (id, task_id, employee_user_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
    uniqueEmployeeIds.forEach((employeeUserId) => insertRecipient.run(crypto.randomUUID(), id, employeeUserId, timestamp))
    db.exec('COMMIT')
    return getTodoTaskById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function listEmployeeTodoTasks(employeeUserId, { limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  const rows = db.prepare(`SELECT t.*, r.id AS recipient_id, r.status AS recipient_status, r.completion_note, r.completed_at, r.created_at AS recipient_created_at
    FROM todo_task_recipients r JOIN todo_tasks t ON t.id = r.task_id
    WHERE r.employee_user_id = ? AND r.deleted_at IS NULL AND t.admin_deleted_at IS NULL ORDER BY t.created_at DESC LIMIT ?`).all(employeeUserId, safeLimit)
  return rows.map((row) => ({
    ...mapTask(row, []),
    recipient: { id: row.recipient_id, status: row.recipient_status, completionNote: row.completion_note || '', completedAt: row.completed_at || null, attachments: listAttachments(row.recipient_id), createdAt: row.recipient_created_at },
  }))
}

export function countPendingTodoTasks(employeeUserId) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM todo_task_recipients r JOIN todo_tasks t ON t.id = r.task_id
    WHERE r.employee_user_id = ? AND r.status = 'pending' AND r.deleted_at IS NULL AND t.status = 'active' AND t.admin_deleted_at IS NULL AND (t.due_at IS NULL OR t.due_at > ?)`).get(employeeUserId, new Date().toISOString())?.count || 0)
}

export function completeTodoTask({ taskId, employeeUserId, completionNote = '', attachments = [] }) {
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = db.prepare(`UPDATE todo_task_recipients SET status = 'completed', completion_note = ?, completed_at = ?
      WHERE task_id = ? AND employee_user_id = ? AND status = 'pending' AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM todo_tasks WHERE id = ? AND status = 'active' AND admin_deleted_at IS NULL AND (due_at IS NULL OR due_at > ?))`)
      .run(String(completionNote || '').trim().slice(0, 1000), timestamp, taskId, employeeUserId, taskId, timestamp)
    if (!result.changes) { db.exec('ROLLBACK'); return null }
    const recipient = db.prepare('SELECT id FROM todo_task_recipients WHERE task_id = ? AND employee_user_id = ?').get(taskId, employeeUserId)
    const insertAttachment = db.prepare(`INSERT INTO todo_task_attachments (id, recipient_id, original_name, stored_path, mime_type, file_size, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    attachments.forEach((attachment) => insertAttachment.run(attachment.id || crypto.randomUUID(), recipient.id, attachment.name, attachment.path, attachment.mimeType || 'application/octet-stream', Number(attachment.size || 0), timestamp))
    db.exec('COMMIT')
    return listEmployeeTodoTasks(employeeUserId, { limit: 300 }).find((item) => item.id === taskId) || null
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function getTodoTaskAttachment(id) {
  return db.prepare(`SELECT a.*, r.task_id, r.employee_user_id FROM todo_task_attachments a JOIN todo_task_recipients r ON r.id = a.recipient_id WHERE a.id = ?`).get(id) || null
}

export function deleteTodoTask(id) {
  const existing = getTodoTaskById(id)
  if (!existing) return null
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE todo_tasks SET admin_deleted_at = ?, updated_at = ? WHERE id = ?').run(timestamp, timestamp, id)
    db.prepare('UPDATE todo_task_recipients SET deleted_at = COALESCE(deleted_at, ?) WHERE task_id = ?').run(timestamp, id)
    db.exec('COMMIT')
    return existing
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function deleteEmployeeTodoTask(taskId, employeeUserId) {
  const timestamp = new Date().toISOString()
  const result = db.prepare('UPDATE todo_task_recipients SET deleted_at = ? WHERE task_id = ? AND employee_user_id = ? AND deleted_at IS NULL').run(timestamp, taskId, employeeUserId)
  return result.changes > 0
}
