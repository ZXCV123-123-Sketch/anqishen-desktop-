import fs from 'node:fs'
import { db } from '../server/database.js'

const base = 'http://127.0.0.1:8787'
const suffix = Date.now().toString().slice(-6)
const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII='
let cookie = ''
let departmentId = null
let employeeId = null
let faceId = null
let storedPath = null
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
  const department = await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: `人脸测试部门-${suffix}`, parentId: 'company' }) })
  departmentId = department.body.data.id
  const employee = await api('/api/admin/employees', { method: 'POST', body: JSON.stringify({ username: `face${suffix}`, displayName: `人脸员工-${suffix}`, employeeNo: `FACE-${suffix}`, departmentId, password: 'FaceTest123!' }) })
  employeeId = employee.body.data.id

  const invalidEmployee = await api('/api/face-templates', { method: 'POST', body: JSON.stringify({ employeeId: 'missing', name: '错误员工', imageDataUrl: pngDataUrl }) })
  assert(invalidEmployee.status === 400, '无效员工仍可创建人脸样本')
  const invalidImage = await api('/api/face-templates', { method: 'POST', body: JSON.stringify({ employeeId, name: '错误图片', imageDataUrl: 'data:text/plain;base64,SGVsbG8=' }) })
  assert(invalidImage.status === 400, '非图片文件仍可创建人脸样本')

  const created = await api('/api/face-templates', { method: 'POST', body: JSON.stringify({ employeeId, name: `正脸样本-${suffix}`, note: 'API测试人脸照片', enabled: true, imageDataUrl: pngDataUrl }) })
  assert(created.status === 201, `创建人脸样本失败 ${created.status} ${JSON.stringify(created.body)}`)
  faceId = created.body.data.id
  const row = db.prepare('SELECT stored_path FROM face_library_templates WHERE id = ?').get(faceId)
  storedPath = row?.stored_path
  assert(storedPath && fs.existsSync(storedPath), '人脸照片文件没有保存')
  assert(created.body.data.employeeName === `人脸员工-${suffix}` && created.body.data.imageSize > 0, '人脸样本字段不正确')

  const imageResponse = await fetch(`${base}/api/face-templates/${faceId}/image`, { headers: { Cookie: cookie } })
  assert(imageResponse.status === 200 && (imageResponse.headers.get('content-type') || '').includes('image/png'), '人脸照片读取失败')
  const list = await api('/api/face-templates')
  assert(list.body.data.items.some((item) => item.id === faceId) && list.body.data.stats.employees >= 1, '人脸库列表或统计不正确')

  const updated = await api(`/api/face-templates/${faceId}`, { method: 'PATCH', body: JSON.stringify({ name: `侧脸样本-${suffix}`, note: '仅更新资料', enabled: false }) })
  assert(updated.status === 200 && updated.body.data.name === `侧脸样本-${suffix}` && !updated.body.data.enabled, '人脸样本更新失败')
  const imageAfterUpdate = await fetch(`${base}/api/face-templates/${faceId}/image`, { headers: { Cookie: cookie } })
  assert(imageAfterUpdate.status === 200, '仅更新资料时原人脸照片丢失')

  const removed = await api(`/api/face-templates/${faceId}`, { method: 'DELETE' })
  assert(removed.status === 200, '删除人脸样本失败')
  assert(!db.prepare('SELECT id FROM face_library_templates WHERE id = ?').get(faceId), '人脸样本数据库记录未删除')
  assert(!fs.existsSync(storedPath), '人脸照片文件未删除')
  faceId = null
  console.log(JSON.stringify({ validation: true, created: true, imageStored: true, imageServed: true, listed: true, stats: true, metadataUpdated: true, imagePreserved: true, deleted: true, fileCleaned: true }, null, 2))
} finally {
  if (faceId) await api(`/api/face-templates/${faceId}`, { method: 'DELETE' }).catch(() => {})
  if (storedPath && fs.existsSync(storedPath)) { try { fs.unlinkSync(storedPath) } catch {} }
  if (employeeId) await api(`/api/admin/employees/${employeeId}`, { method: 'DELETE' }).catch(() => {})
  if (departmentId) await api(`/api/departments/${departmentId}`, { method: 'DELETE' }).catch(() => {})
}