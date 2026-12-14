import crypto from 'node:crypto'
import { db } from './database.js'

const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value || '')
  } catch {
    return fallback
  }
}

const recipientSelect = `SELECT r.*, u.display_name, u.username, u.employee_no, u.active AS employee_active,
    d.name AS department_name
  FROM information_collection_recipients r
  LEFT JOIN users u ON u.id = r.employee_user_id
  LEFT JOIN departments d ON d.id = u.department_id`

const mapRecipient = (row) => ({
  id: row.id,
  collectionId: row.collection_id,
  employeeUserId: row.employee_user_id,
  employeeName: row.display_name || '已删除员工',
  username: row.username || '',
  employeeNo: row.employee_no || '',
  departmentName: row.department_name || '未分组',
  active: Boolean(row.employee_active),
  status: row.status,
  deviceId: row.device_id || null,
  submittedData: row.submitted_data ? parseJson(row.submitted_data, {}) : null,
  employeeNote: row.employee_note || '',
  submittedAt: row.submitted_at || null,
  createdAt: row.created_at,
})

const mapCollection = (row, recipients = []) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  fields: parseJson(row.fields, []),
  dueAt: row.due_at || null,
  status: row.status,
  createdBy: row.created_by || null,
  senderName: row.sender_name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  recipients,
  recipientCount: recipients.length,
  submittedCount: recipients.filter((recipient) => recipient.status === 'submitted').length,
  pendingCount: recipients.filter((recipient) => recipient.status !== 'submitted').length,
})

export function getInformationCollectionById(id) {
  const row = db.prepare('SELECT * FROM information_collections WHERE id = ?').get(id)
  if (!row) return null
  const recipients = db.prepare(`${recipientSelect} WHERE r.collection_id = ? ORDER BY r.created_at, u.display_name`).all(id).map(mapRecipient)
  return mapCollection(row, recipients)
}

export function listInformationCollections({ limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  return db.prepare('SELECT * FROM information_collections WHERE admin_deleted_at IS NULL ORDER BY created_at DESC LIMIT ?').all(safeLimit)
    .map((row) => getInformationCollectionById(row.id))
    .filter((collection) => collection && collection.recipientCount > 0)
}

export function createInformationCollection({ title, description = '', fields = [], dueAt = null, createdBy = null, senderName, employeeUserIds = [] }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  const uniqueEmployeeIds = [...new Set(employeeUserIds.map(String).filter(Boolean))]
  if (!uniqueEmployeeIds.length) throw new Error('请至少选择一名员工')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO information_collections
      (id, tenant_id, title, description, fields, due_at, status, created_by, sender_name, created_at, updated_at)
      VALUES (?, 'company', ?, ?, ?, ?, 'active', ?, ?, ?, ?)`)
      .run(id, title, description, JSON.stringify(fields), dueAt || null, createdBy || null, senderName, timestamp, timestamp)
    const insertRecipient = db.prepare(`INSERT INTO information_collection_recipients
      (id, collection_id, employee_user_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
    uniqueEmployeeIds.forEach((employeeUserId) => insertRecipient.run(crypto.randomUUID(), id, employeeUserId, timestamp))
    db.exec('COMMIT')
    return getInformationCollectionById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function listEmployeeInformationCollections(employeeUserId, { limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  const rows = db.prepare(`SELECT c.*, r.id AS recipient_id, r.status AS recipient_status, r.device_id,
      r.submitted_data, r.employee_note, r.submitted_at, r.created_at AS recipient_created_at
    FROM information_collection_recipients r
    JOIN information_collections c ON c.id = r.collection_id
    WHERE r.employee_user_id = ? AND r.deleted_at IS NULL AND c.admin_deleted_at IS NULL
    ORDER BY c.created_at DESC LIMIT ?`).all(employeeUserId, safeLimit)
  return rows.map((row) => ({
    ...mapCollection(row, []),
    recipient: {
      id: row.recipient_id,
      status: row.recipient_status,
      deviceId: row.device_id || null,
      submittedData: row.submitted_data ? parseJson(row.submitted_data, {}) : null,
      employeeNote: row.employee_note || '',
      submittedAt: row.submitted_at || null,
      createdAt: row.recipient_created_at,
    },
  }))
}

export function countPendingInformationCollections(employeeUserId) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM information_collection_recipients r
    JOIN information_collections c ON c.id = r.collection_id
    WHERE r.employee_user_id = ? AND r.status = 'pending' AND r.deleted_at IS NULL AND c.status = 'active' AND c.admin_deleted_at IS NULL AND (c.due_at IS NULL OR c.due_at > ?)`).get(employeeUserId, new Date().toISOString())?.count || 0)
}

export function submitInformationCollection({ collectionId, employeeUserId, deviceId = null, submittedData = {}, employeeNote = '' }) {
  const timestamp = new Date().toISOString()
  const result = db.prepare(`UPDATE information_collection_recipients
    SET status = 'submitted', device_id = ?, submitted_data = ?, employee_note = ?, submitted_at = ?
    WHERE collection_id = ? AND employee_user_id = ? AND status = 'pending' AND deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM information_collections WHERE id = ? AND status = 'active' AND admin_deleted_at IS NULL AND (due_at IS NULL OR due_at > ?)
    )`).run(deviceId || null, JSON.stringify(submittedData), String(employeeNote || '').trim().slice(0, 1000), timestamp, collectionId, employeeUserId, collectionId, timestamp)
  if (!result.changes) return null
  return listEmployeeInformationCollections(employeeUserId, { limit: 300 }).find((item) => item.id === collectionId) || null
}

export function deleteInformationCollection(id) {
  const existing = getInformationCollectionById(id)
  if (!existing) return null
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE information_collections SET admin_deleted_at = ?, updated_at = ? WHERE id = ?').run(timestamp, timestamp, id)
    db.prepare('UPDATE information_collection_recipients SET deleted_at = COALESCE(deleted_at, ?) WHERE collection_id = ?').run(timestamp, id)
    db.exec('COMMIT')
    return existing
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}