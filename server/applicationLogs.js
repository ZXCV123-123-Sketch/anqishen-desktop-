import { listAllApprovalRequests } from './approvalRequests.js'

export function queryApplicationLogs({ query = {}, canView = () => true } = {}) {
  const all = listAllApprovalRequests().filter(canView)
  const statuses = new Set(['pending', 'approved', 'rejected', 'cancelled'])
  const categories = new Set(['remote', 'device', 'software', 'network', 'data', 'other'])
  const status = statuses.has(query.status) ? query.status : 'all'
  const category = categories.has(query.category) ? query.category : 'all'
  const departmentId = String(query.departmentId || '')
  const employeeUserId = String(query.employeeUserId || '')
  const keyword = String(query.q || '').trim().toLowerCase()
  const from = query.from ? new Date(`${query.from}T00:00:00`).getTime() : null
  const to = query.to ? new Date(`${query.to}T23:59:59.999`).getTime() : null
  const items = all.filter((item) => {
    if (status !== 'all' && item.status !== status) return false
    if (category !== 'all' && item.category !== category) return false
    if (departmentId && item.departmentId !== departmentId) return false
    if (employeeUserId && item.requesterUserId !== employeeUserId) return false
    const createdAt = new Date(item.createdAt).getTime()
    if (Number.isFinite(from) && createdAt < from) return false
    if (Number.isFinite(to) && createdAt > to) return false
    if (keyword && ![item.title, item.reason, item.requesterName, item.departmentName, item.workflowName].filter(Boolean).join(' ').toLowerCase().includes(keyword)) return false
    return true
  })
  const rawLimit = Number(query.limit ?? 100)
  const rawOffset = Number(query.offset ?? 0)
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 100, 1), 300)
  const offset = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0)
  const categoryStats = items.reduce((result, item) => { result[item.category] = (result[item.category] || 0) + 1; return result }, {})
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    limit,
    offset,
    stats: {
      total: all.length,
      pending: all.filter((item) => item.status === 'pending').length,
      approved: all.filter((item) => item.status === 'approved').length,
      rejected: all.filter((item) => item.status === 'rejected').length,
      cancelled: all.filter((item) => item.status === 'cancelled').length,
    },
    categoryStats,
    departments: [...new Map(all.filter((item) => item.departmentId).map((item) => [item.departmentId, { id: item.departmentId, name: item.departmentName }])).values()],
    employees: [...new Map(all.map((item) => [item.requesterUserId, { id: item.requesterUserId, name: item.requesterName, departmentName: item.departmentName }])).values()],
  }
}