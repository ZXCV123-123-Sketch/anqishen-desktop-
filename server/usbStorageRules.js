import crypto from 'node:crypto'
import { db } from './database.js'

const mapRule = (row) => ({
  id: row.id,
  name: row.name,
  vendorId: row.vendor_id || '',
  productId: row.product_id || '',
  serialNumber: row.serial_number || '',
  capacity: row.capacity || '',
  action: row.action,
  enabled: Boolean(row.enabled),
  note: row.note || '',
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export function listUsbStorageRules() {
  const items = db.prepare('SELECT * FROM usb_storage_rules ORDER BY updated_at DESC').all().map(mapRule)
  return { items, stats: { total: items.length, allowed: items.filter((item) => item.action === 'allow').length, blocked: items.filter((item) => item.action === 'block').length, enabled: items.filter((item) => item.enabled).length } }
}

export function getUsbStorageRuleById(id) {
  const row = db.prepare('SELECT * FROM usb_storage_rules WHERE id = ?').get(id)
  return row ? mapRule(row) : null
}

export function createUsbStorageRule({ name, vendorId = '', productId = '', serialNumber = '', capacity = '', action = 'allow', enabled = true, note = '', createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.prepare(`INSERT INTO usb_storage_rules (id, tenant_id, name, vendor_id, product_id, serial_number, capacity, action, enabled, note, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, name, vendorId || null, productId || null, serialNumber || null, capacity || null, action, enabled ? 1 : 0, note, createdBy, timestamp, timestamp)
  return getUsbStorageRuleById(id)
}

export function updateUsbStorageRule(id, payload) {
  const existing = getUsbStorageRuleById(id)
  if (!existing) return null
  const next = { ...existing, ...payload }
  db.prepare(`UPDATE usb_storage_rules SET name = ?, vendor_id = ?, product_id = ?, serial_number = ?, capacity = ?, action = ?, enabled = ?, note = ?, updated_at = ? WHERE id = ?`)
    .run(next.name, next.vendorId || null, next.productId || null, next.serialNumber || null, next.capacity || null, next.action, next.enabled ? 1 : 0, next.note || '', new Date().toISOString(), id)
  return getUsbStorageRuleById(id)
}

export function deleteUsbStorageRule(id) {
  const existing = getUsbStorageRuleById(id)
  if (!existing) return null
  db.prepare('DELETE FROM usb_storage_rules WHERE id = ?').run(id)
  return existing
}