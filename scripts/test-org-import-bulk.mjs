import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const port = 8795
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqs-org-import-'))
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, API_PORT: String(port), DB_PATH: path.join(tempDir, 'test.db'), ADMIN_PASSWORD: 'admin123' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let ready = false
for (let index = 0; index < 50; index += 1) {
  await sleep(120)
  try {
    if ((await fetch(`${base}/api/health`)).ok) { ready = true; break }
  } catch {}
}
if (!ready) throw new Error('API not ready')

let cookie = ''
const request = async (url, options = {}) => {
  const response = await fetch(`${base}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
  })
  const setCookie = response.headers.getSetCookie?.()[0]
  if (setCookie) cookie = setCookie.split(';')[0]
  return { status: response.status, body: await response.json().catch(() => null) }
}
const findNode = (nodes, id) => {
  for (const node of nodes) {
    if (node.id === id) return node
    const nested = findNode(node.children || [], id)
    if (nested) return nested
  }
  return null
}

const out = {}
try {
  await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
  const rows = [
    { departmentPath: '导入研发中心/前端组', clientName: '导入员工甲', ip: '10.50.1.10', computerName: 'IMPORT-A', os: 'Windows 11' },
    { departmentPath: '导入研发中心/后端组', clientName: '导入员工乙', ip: '10.50.1.11', computerName: 'IMPORT-B', os: 'macOS' },
    { departmentPath: '导入财务部' },
  ]
  const imported = await request('/api/organizations/import', { method: 'POST', body: JSON.stringify({ rows }) })
  out.importStatus = imported.status
  out.importSummary = imported.body?.data
  const treeAfterImport = (await request('/api/organizations/tree')).body.data
  const research = treeAfterImport[0].children.find((node) => node.name === '导入研发中心')
  const frontend = research?.children?.find((node) => node.name === '前端组')
  const backend = research?.children?.find((node) => node.name === '后端组')
  out.departmentHierarchy = Boolean(research && frontend && backend)
  out.importedDevices = [frontend?.children?.[0]?.name, backend?.children?.[0]?.name]

  const duplicateImport = await request('/api/organizations/import', { method: 'POST', body: JSON.stringify({ rows }) })
  out.repeatSummary = duplicateImport.body?.data

  const target = await request('/api/departments', { method: 'POST', body: JSON.stringify({ name: '批量目标岗位', parentId: 'company' }) })
  const firstId = frontend?.children?.[0]?.id
  const secondId = backend?.children?.[0]?.id
  const moved = await request('/api/devices/bulk-move', { method: 'POST', body: JSON.stringify({ ids: [firstId, secondId], departmentId: target.body.data.id }) })
  out.bulkMoveStatus = moved.status
  out.bulkMovedCount = moved.body?.data?.updatedCount
  const treeAfterMove = (await request('/api/organizations/tree')).body.data
  out.movedToTarget = treeAfterMove[0].children.find((node) => node.id === target.body.data.id)?.children?.length

  const deleted = await request('/api/devices/bulk-delete', { method: 'POST', body: JSON.stringify({ ids: [firstId, secondId] }) })
  out.bulkDeleteStatus = deleted.status
  out.bulkDeletedCount = deleted.body?.data?.deletedCount
  const treeAfterDelete = (await request('/api/organizations/tree')).body.data
  out.devicesDeleted = !findNode(treeAfterDelete, firstId) && !findNode(treeAfterDelete, secondId)

  const invalidImport = await request('/api/organizations/import', { method: 'POST', body: JSON.stringify({ rows: [{ clientName: '缺少部门' }] }) })
  out.invalidImportStatus = invalidImport.status
  console.log(JSON.stringify(out, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  fs.rmSync(tempDir, { recursive: true, force: true })
}