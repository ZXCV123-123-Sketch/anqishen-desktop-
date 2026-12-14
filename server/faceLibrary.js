import crypto from 'node:crypto'
import { db } from './database.js'

const mapFace = (row) => ({
  id: row.id,
  employeeId: row.employee_user_id || null,
  employeeName: row.display_name || row.employee_name || '已删除员工',
  username: row.username || '',
  employeeNo: row.employee_no || '',
  departmentId: row.department_id || null,
  departmentName: row.department_name || '未分组',
  name: row.name,
  mimeType: row.mime_type,
  imageSize: Number(row.image_size || 0),
  note: row.note || '',
  enabled: Boolean(row.enabled),
  imageUrl: `/api/face-templates/${row.id}/image`,
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})
const faceSelect = `SELECT f.*, u.display_name, u.username, u.employee_no, u.department_id, d.name AS department_name
  FROM face_library_templates f
  LEFT JOIN users u ON u.id = f.employee_user_id
  LEFT JOIN departments d ON d.id = u.department_id`

export function listFaceLibraryTemplates() {
  const items = db.prepare(`${faceSelect} ORDER BY f.updated_at DESC`).all().map(mapFace)
  return {
    items,
    stats: {
      total: items.length,
      enabled: items.filter((item) => item.enabled).length,
      employees: new Set(items.map((item) => item.employeeId).filter(Boolean)).size,
      disabled: items.filter((item) => !item.enabled).length,
    },
  }
}

export function getFaceLibraryTemplateById(id) {
  const row = db.prepare(`${faceSelect} WHERE f.id = ?`).get(id)
  return row ? mapFace(row) : null
}

export function getFaceLibraryImageRecord(id) {
  return db.prepare('SELECT * FROM face_library_templates WHERE id = ?').get(id) || null
}

export function createFaceLibraryTemplate({ employeeUserId, employeeName, name, storedPath, mimeType, imageSize, note = '', enabled = true, createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO face_library_templates (id, tenant_id, employee_user_id, employee_name, name, stored_path, mime_type, image_size, note, enabled, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, employeeUserId || null, employeeName, name, storedPath, mimeType, imageSize, note, enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getFaceLibraryTemplateById(id)
}

export function updateFaceLibraryTemplate(id, payload) {
  const existing = getFaceLibraryTemplateById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE face_library_templates SET employee_user_id = ?, employee_name = ?, name = ?, stored_path = ?, mime_type = ?, image_size = ?, note = ?, enabled = ?, updated_at = ? WHERE id = ?`)
    .run(next.employeeId || null, next.employeeName, next.name, next.storedPath, next.mimeType, next.imageSize, next.note || '', next.enabled ? 1 : 0, new Date().toISOString(), id)
  return getFaceLibraryTemplateById(id)
}

export function deleteFaceLibraryTemplate(id) {
  const existing = getFaceLibraryTemplateById(id)
  if (!existing) return null
  const row = getFaceLibraryImageRecord(id)
  db.prepare('DELETE FROM face_library_templates WHERE id = ?').run(id)
  return { ...existing, storedPath: row?.stored_path || existing.storedPath }
}