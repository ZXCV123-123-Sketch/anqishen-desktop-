import crypto from 'node:crypto'
import { db, listDepartments } from './database.js'

const parseArray = (value) => { try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] } }
const mapResource = (row) => {
  const departmentIds = parseArray(row.department_ids)
  const employeeIds = parseArray(row.employee_ids)
  return {
    id: row.id,
    name: row.name,
    resourceType: row.resource_type,
    address: row.address,
    enabled: Boolean(row.enabled),
    note: row.note || '',
    allEmployees: Boolean(row.all_employees),
    departmentIds,
    employeeIds,
    audienceLabel: row.all_employees ? '全部员工' : departmentIds.length || employeeIds.length ? `${departmentIds.length} 个部门 / ${employeeIds.length} 名员工` : '未设置',
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listInternalConnections() {
  const items = db.prepare('SELECT * FROM internal_connection_resources ORDER BY updated_at DESC').all().map(mapResource)
  return {
    items,
    stats: {
      total: items.length,
      web: items.filter((item) => item.resourceType === 'web').length,
      share: items.filter((item) => item.resourceType === 'share').length,
      remote: items.filter((item) => item.resourceType === 'remote').length,
      enabled: items.filter((item) => item.enabled).length,
    },
  }
}

export function getInternalConnectionById(id) {
  const row = db.prepare('SELECT * FROM internal_connection_resources WHERE id = ?').get(id)
  return row ? mapResource(row) : null
}

export function createInternalConnection({ name, resourceType = 'web', address = '', enabled = true, note = '', allEmployees = true, departmentIds = [], employeeIds = [], createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO internal_connection_resources (id, tenant_id, name, resource_type, address, enabled, note, all_employees, department_ids, employee_ids, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, resourceType, address, enabled ? 1 : 0, note, allEmployees ? 1 : 0, JSON.stringify(departmentIds), JSON.stringify(employeeIds), createdBy, timestamp, timestamp)
  return getInternalConnectionById(id)
}

export function updateInternalConnection(id, payload) {
  const existing = getInternalConnectionById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE internal_connection_resources SET name = ?, resource_type = ?, address = ?, enabled = ?, note = ?, all_employees = ?, department_ids = ?, employee_ids = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, next.resourceType, next.address, next.enabled ? 1 : 0, next.note || '', next.allEmployees ? 1 : 0, JSON.stringify(next.departmentIds || []), JSON.stringify(next.employeeIds || []), new Date().toISOString(), id)
  return getInternalConnectionById(id)
}

export function deleteInternalConnection(id) {
  const existing = getInternalConnectionById(id)
  if (!existing) return null
  db.prepare('DELETE FROM internal_connection_resources WHERE id = ?').run(id)
  return existing
}

export function listEmployeeInternalConnections(employeeUserId, departmentId) {
  const departments = listDepartments()
  const byId = new Map(departments.map((department) => [department.id, department]))
  const departmentIds = new Set()
  let current = departmentId
  while (current) {
    departmentIds.add(current)
    current = byId.get(current)?.parentId || null
  }
  return db.prepare('SELECT * FROM internal_connection_resources WHERE enabled = 1 ORDER BY updated_at DESC').all().map(mapResource).filter((item) => item.allEmployees || item.employeeIds.includes(employeeUserId) || item.departmentIds.some((id) => departmentIds.has(id)))
}