import crypto from 'node:crypto'
import { db } from './database.js'

const recipientSelect = `SELECT r.*, COALESCE(u.display_name, d.name, '未知接收人') AS recipient_name,
    COALESCE(du.name, dd.name, '未分组') AS department_name
  FROM notification_recipients r
  LEFT JOIN users u ON u.id = r.employee_user_id
  LEFT JOIN departments du ON du.id = u.department_id
  LEFT JOIN devices d ON d.id = r.device_id
  LEFT JOIN departments dd ON dd.id = d.department_id`

const mapRecipient = (row) => ({
  id: row.id,
  notificationId: row.notification_id,
  employeeUserId: row.employee_user_id || null,
  deviceId: row.device_id || null,
  recipientName: row.recipient_name,
  departmentName: row.department_name,
  status: row.status,
  commandId: row.command_id || null,
  deliveredAt: row.delivered_at || null,
  readAt: row.read_at || null,
  deletedAt: row.deleted_at || null,
  createdAt: row.created_at,
})

const mapNotification = (row, recipients = []) => ({
  id: row.id,
  title: row.title,
  content: row.content,
  priority: row.priority,
  createdBy: row.created_by || null,
  senderName: row.sender_name,
  revokedAt: row.revoked_at || null,
  revokedBy: row.revoked_by || null,
  adminDeletedAt: row.admin_deleted_at || null,
  createdAt: row.created_at,
  recipients,
  recipientCount: recipients.length,
  deliveredCount: recipients.filter((item) => ['delivered', 'read'].includes(item.status)).length,
  readCount: recipients.filter((item) => item.status === 'read' || item.readAt).length,
  failedCount: recipients.filter((item) => item.status === 'failed').length,
  deletedCount: recipients.filter((item) => Boolean(item.deletedAt)).length,
})

export function createNotification({ title, content, priority = 'normal', createdBy, senderName, recipients }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO notifications
      (id, tenant_id, title, content, priority, created_by, sender_name, created_at)
      VALUES (?, 'company', ?, ?, ?, ?, ?, ?)`)
      .run(id, title, content, priority, createdBy || null, senderName, timestamp)
    const insertRecipient = db.prepare(`INSERT INTO notification_recipients
      (id, notification_id, employee_user_id, device_id, status, created_at)
      VALUES (?, ?, ?, ?, 'waiting', ?)`)
    recipients.forEach((recipient) => insertRecipient.run(crypto.randomUUID(), id, recipient.employeeUserId || null, recipient.deviceId || null, timestamp))
    db.exec('COMMIT')
    return getNotificationById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function getNotificationById(id) {
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id)
  if (!row) return null
  const recipients = db.prepare(`${recipientSelect} WHERE r.notification_id = ? ORDER BY r.created_at, recipient_name`).all(id).map(mapRecipient)
  return mapNotification(row, recipients)
}
export function listNotifications({ limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  const rows = db.prepare('SELECT * FROM notifications WHERE admin_deleted_at IS NULL ORDER BY created_at DESC LIMIT ?').all(safeLimit)
  return rows.map((row) => getNotificationById(row.id)).filter((notification) => notification && notification.recipientCount > 0)
}

export function listEmployeeNotifications(employeeUserId, { limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  const rows = db.prepare(`SELECT n.*, r.id AS recipient_id, r.status AS recipient_status, r.command_id,
      r.delivered_at, r.read_at, r.deleted_at, r.device_id
    FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id
    WHERE r.employee_user_id = ? AND r.deleted_at IS NULL AND n.revoked_at IS NULL
    ORDER BY n.created_at DESC LIMIT ?`).all(employeeUserId, safeLimit)
  return rows.map((row) => ({
    id: row.id,
    recipientId: row.recipient_id,
    title: row.title,
    content: row.content,
    priority: row.priority,
    senderName: row.sender_name,
    createdAt: row.created_at,
    status: row.read_at ? 'read' : row.recipient_status,
    commandId: row.command_id || null,
    deliveredAt: row.delivered_at || null,
    readAt: row.read_at || null,
    deviceId: row.device_id || null,
  }))
}

export function setNotificationRecipientCommand(recipientId, commandId, status = 'delivered') {
  db.prepare(`UPDATE notification_recipients
    SET command_id = ?, status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN ? ELSE delivered_at END
    WHERE id = ?`).run(commandId, status, status, new Date().toISOString(), recipientId)
}

export function completeNotificationCommand(commandId, status) {
  const nextStatus = status === 'succeeded' ? 'delivered' : 'failed'
  db.prepare(`UPDATE notification_recipients SET status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END
    WHERE command_id = ?`).run(nextStatus, nextStatus, new Date().toISOString(), commandId)
}

export function markEmployeeNotificationRead(notificationId, employeeUserId) {
  const timestamp = new Date().toISOString()
  const result = db.prepare(`UPDATE notification_recipients SET status = 'read', read_at = COALESCE(read_at, ?)
    WHERE notification_id = ? AND employee_user_id = ? AND deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM notifications n WHERE n.id = notification_id AND n.revoked_at IS NULL
    )`).run(timestamp, notificationId, employeeUserId)
  return result.changes > 0
}

export function countEmployeeUnreadNotifications(employeeUserId) {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM notification_recipients r
    JOIN notifications n ON n.id = r.notification_id
    WHERE r.employee_user_id = ? AND r.read_at IS NULL AND r.deleted_at IS NULL AND n.revoked_at IS NULL`).get(employeeUserId)
  return Number(row?.count || 0)
}

export function revokeNotification(id, revokedBy = null) {
  const existing = getNotificationById(id)
  if (!existing) return null
  if (existing.revokedAt) return existing
  db.prepare('UPDATE notifications SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL')
    .run(new Date().toISOString(), revokedBy || null, id)
  return getNotificationById(id)
}

export function deleteNotificationForAdmin(id) {
  const existing = getNotificationById(id)
  if (!existing) return null
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE notifications SET admin_deleted_at = ? WHERE id = ?').run(timestamp, id)
    db.prepare('UPDATE notification_recipients SET deleted_at = COALESCE(deleted_at, ?) WHERE notification_id = ?').run(timestamp, id)
    db.exec('COMMIT')
    return existing
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function deleteEmployeeNotification(notificationId, employeeUserId) {
  const timestamp = new Date().toISOString()
  const result = db.prepare(`UPDATE notification_recipients SET deleted_at = ?
    WHERE notification_id = ? AND employee_user_id = ? AND deleted_at IS NULL`).run(timestamp, notificationId, employeeUserId)
  return result.changes > 0
}
