const parseResponse = async (response) => {
  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  if (!response.ok) {
    const message = payload?.error?.message || `请求失败（HTTP ${response.status}）`
    const error = new Error(message)
    error.status = response.status
    error.code = payload?.error?.code
    throw error
  }
  return payload
}

const request = async (path, options = {}) => {
  const response = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  return parseResponse(response)
}

export async function fetchOrganizationTree(signal) {
  const payload = await request('/api/organizations/tree', { signal })
  return payload.data
}

export async function fetchPublicSystemConfig() {
  const payload = await request('/api/public/system-config')
  return payload.data
}

export async function fetchSystemConfig() {
  const payload = await request('/api/system-config')
  return payload.data
}

export async function updateSystemConfig(payload) {
  const result = await request('/api/system-config', { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function cleanupSystemData(scope = 'all') {
  const result = await request('/api/system-config/cleanup', { method: 'POST', body: JSON.stringify({ scope }) })
  return result.data
}

export async function fetchSystemUpgrade() {
  const payload = await request('/api/system-upgrade')
  return payload.data
}

export async function batchUpgradeAgents(deviceIds) {
  const result = await request('/api/system-upgrade/agents', { method: 'POST', body: JSON.stringify({ deviceIds }) })
  return { ...result.data, meta: result.meta }
}

export async function fetchSystemLicense() {
  const payload = await request('/api/system-license')
  return payload.data
}

export async function updateSystemLicense(payload) {
  const result = await request('/api/system-license', { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function fetchLanInstallation() {
  const payload = await request('/api/lan-installation')
  return payload.data
}

export async function createLanInstallation(payload) {
  const result = await request('/api/lan-installation', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function fetchApplicationLogs({ q = '', status = 'all', category = 'all', departmentId = '', employeeUserId = '', from = '', to = '', limit = 100, offset = 0 } = {}) {
  const query = new URLSearchParams({ q, status, category, departmentId, employeeUserId, from, to, limit: String(limit), offset: String(offset) })
  const payload = await request(`/api/application-logs?${query.toString()}`)
  return payload.data
}

export async function fetchDeviceDetail(id, signal) {
  const payload = await request(`/api/devices/${encodeURIComponent(id)}`, { signal })
  return payload.data
}

export async function fetchDepartmentClients(id, signal) {
  const payload = await request(`/api/departments/${encodeURIComponent(id)}/clients`, { signal })
  return payload.data
}

export async function searchDevices(query, signal) {
  const payload = await request(`/api/devices?q=${encodeURIComponent(query)}`, { signal })
  return payload.data
}

export async function createDepartment(payload) {
  const result = await request('/api/departments', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function createTerminal(payload) {
  const result = await request('/api/devices', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function updateTerminal(id, payload) {
  const result = await request(`/api/devices/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function createAgentEnrollment({ departmentId, expiresInMinutes = 60 }) {
  const result = await request('/api/agent-enrollments', {
    method: 'POST',
    body: JSON.stringify({ departmentId, expiresInMinutes }),
  })
  return result.data
}

export async function fetchDeviceActivity(id, date, signal) {
  const payload = await request(`/api/devices/${encodeURIComponent(id)}/activity?date=${encodeURIComponent(date)}`, { signal })
  return payload.data
}

export async function fetchAttritionRisk(deviceIds, days = 7) {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/attrition-risk?days=${encodeURIComponent(days)}${query}`)
  return payload.data
}

export async function fetchOvertimeAnalysis(deviceIds, days = 7, schedule = {}) {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const morningStart = schedule.morningStart || '09:00'
  const morningEnd = schedule.morningEnd || '12:00'
  const afternoonStart = schedule.afternoonStart || '14:00'
  const afternoonEnd = schedule.afternoonEnd || '19:00'
  const payload = await request(`/api/behavior/overtime?days=${encodeURIComponent(days)}&morningStart=${encodeURIComponent(morningStart)}&morningEnd=${encodeURIComponent(morningEnd)}&afternoonStart=${encodeURIComponent(afternoonStart)}&afternoonEnd=${encodeURIComponent(afternoonEnd)}${query}`)
  return payload.data
}

export async function fetchUnshutdownAnalysis(deviceIds, days = 7, nightStart = '22:00', nightEnd = '06:00') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/unshutdown?days=${encodeURIComponent(days)}&nightStart=${encodeURIComponent(nightStart)}&nightEnd=${encodeURIComponent(nightEnd)}${query}`)
  return payload.data
}

export async function fetchTerminalUsageAnalysis(deviceIds, days = 7) {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/terminal-usage?days=${encodeURIComponent(days)}${query}`)
  return payload.data
}

export async function fetchBehaviorWebsiteReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/website-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorImReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/im-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorEmailReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/email-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorSearchReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/search-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorPrintReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/print-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorFileReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/file-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorUsbFileReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/usb-file-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchBehaviorAiReport(deviceIds, days = 7, q = '') {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/ai-report?days=${encodeURIComponent(days)}&q=${encodeURIComponent(q)}${query}`)
  return payload.data
}

export async function fetchOfficeApplicationStandard(deviceIds, days = 7) {
  const query = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''
  const payload = await request(`/api/behavior/office-standard?days=${encodeURIComponent(days)}${query}`)
  return payload.data
}

export async function saveOfficeApplicationStandard(payload) {
  const result = await request('/api/behavior/office-standard', { method: 'PUT', body: JSON.stringify(payload) })
  return result.data
}

export async function fetchCustomApplicationRules() {
  const payload = await request('/api/custom-applications')
  return payload.data
}

export async function fetchCustomUrlRules() {
  const payload = await request('/api/custom-urls')
  return payload.data
}

export async function fetchKnownSites(q = '') {
  const payload = await request(`/api/custom-urls/known-sites?q=${encodeURIComponent(q)}`)
  return payload.data
}

export async function analyzeCustomUrl(payload) {
  const result = await request('/api/custom-urls/analyze', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function createCustomUrlRule(payload) {
  const result = await request('/api/custom-urls', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function updateCustomUrlRule(id, payload) {
  const result = await request(`/api/custom-urls/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function deleteCustomUrlRule(id) {
  const result = await request(`/api/custom-urls/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}

export async function fetchKnownApplications(q = '') {
  const payload = await request(`/api/custom-applications/known-apps?q=${encodeURIComponent(q)}`)
  return payload.data
}

export async function analyzeCustomApplication(payload) {
  const result = await request('/api/custom-applications/analyze', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function createCustomApplicationRule(payload) {
  const result = await request('/api/custom-applications', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function updateCustomApplicationRule(id, payload) {
  const result = await request(`/api/custom-applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function deleteCustomApplicationRule(id) {
  const result = await request(`/api/custom-applications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}

export async function createDeviceCommand(id, type, payload = {}) {
  const result = await request(`/api/devices/${encodeURIComponent(id)}/commands`, {
    method: 'POST',
    body: JSON.stringify({ type, payload }),
  })
  return result.data
}

export async function fetchDeviceCommands(id, limit = 20) {
  const payload = await request(`/api/devices/${encodeURIComponent(id)}/commands?limit=${encodeURIComponent(limit)}`)
  return payload.data.commands
}

export async function deleteEmployee(id) {
  const result = await request(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}

export async function updateDepartment(id, payload) {
  const result = await request(`/api/departments/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function deleteDepartment(id) {
  const result = await request(`/api/departments/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}

export async function importOrganization(rows) {
  const result = await request('/api/organizations/import', { method: 'POST', body: JSON.stringify({ rows }) })
  return result.data
}

export async function bulkMoveTerminals(ids, departmentId) {
  const result = await request('/api/devices/bulk-move', { method: 'POST', body: JSON.stringify({ ids, departmentId }) })
  return result.data
}

export async function bulkDeleteTerminals(ids) {
  const result = await request('/api/devices/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) })
  return result.data
}

export async function fetchAdminUsers() {
  const payload = await request('/api/admin/users')
  return payload.data
}

export async function createAdminUser(payload) {
  const result = await request('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}

export async function updateAdminUser(id, payload) {
  const result = await request(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return result.data
}

export async function resetAdminPassword(id, password) {
  const result = await request(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) })
  return result.data
}

export async function deleteAdminUser(id) {
  const result = await request(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}

export async function fetchAdminRoles() {
  const payload = await request('/api/admin/roles')
  return payload.data
}

export async function updateRolePermissions(code, permissions) {
  const result = await request(`/api/admin/roles/${encodeURIComponent(code)}`, { method: 'PATCH', body: JSON.stringify({ permissions }) })
  return result.data
}

export async function fetchAuditLogs(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  const payload = await request(`/api/audit/logs?${query.toString()}`)
  return payload.data
}

export async function fetchAdminEmployees() { const payload = await request('/api/admin/employees'); return payload.data }
export async function createEmployeeAccount(payload) { const result = await request('/api/admin/employees', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateEmployeeAccount(id, payload) { const result = await request(`/api/admin/employees/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function resetEmployeePassword(id, password) { const result = await request(`/api/admin/employees/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }); return result.data }
export async function deleteEmployeeAccount(id) { const result = await request(`/api/admin/employees/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchPasswordResetEmployees() {
  const payload = await request('/api/password-reset/employees')
  return payload.data.employees
}
export async function resetEmployeePasswordFromToolbox(id, password) {
  const result = await request(`/api/password-reset/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ password }) })
  return result.data
}
export async function fetchPasswordResetLogs() {
  const payload = await request('/api/password-reset/logs')
  return payload.data
}
export async function fetchInformationCollections() {
  const payload = await request('/api/information-collections')
  return payload.data.items || []
}
export async function createInformationCollection(payload) {
  const result = await request('/api/information-collections', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function deleteInformationCollection(id) {
  const result = await request(`/api/information-collections/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function fetchPortalInformationCollections() {
  const payload = await request('/api/portal/information-collections')
  return payload.data
}
export async function submitPortalInformationCollection(id, payload = {}) {
  const result = await request(`/api/portal/information-collections/${encodeURIComponent(id)}/submit`, { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function fetchQuestionnaires() {
  const payload = await request('/api/questionnaires')
  return payload.data.items || []
}
export async function createQuestionnaire(payload) {
  const result = await request('/api/questionnaires', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function deleteQuestionnaire(id) {
  const result = await request(`/api/questionnaires/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function fetchPortalQuestionnaires() {
  const payload = await request('/api/portal/questionnaires')
  return payload.data
}
export async function submitPortalQuestionnaire(id, payload = {}) {
  const result = await request(`/api/portal/questionnaires/${encodeURIComponent(id)}/submit`, { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function fetchTodoTasks() {
  const payload = await request('/api/todo-tasks')
  return payload.data.items || []
}
export async function createTodoTask(payload) {
  const result = await request('/api/todo-tasks', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function deleteTodoTask(id) {
  const result = await request(`/api/todo-tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function fetchPortalTodoTasks() {
  const payload = await request('/api/portal/todo-tasks')
  return payload.data
}
export async function completePortalTodoTask(id, payload = {}) {
  const result = await request(`/api/portal/todo-tasks/${encodeURIComponent(id)}/complete`, { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function deletePortalTodoTask(id) {
  const result = await request(`/api/portal/todo-tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function fetchUsbStorageRules() { const payload = await request('/api/usb-storage-rules'); return payload.data }
export async function createUsbStorageRule(payload) { const result = await request('/api/usb-storage-rules', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateUsbStorageRule(id, payload) { const result = await request(`/api/usb-storage-rules/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteUsbStorageRule(id) { const result = await request(`/api/usb-storage-rules/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchWebsiteLibraryRules() { const payload = await request('/api/website-library-rules'); return payload.data }
export async function createWebsiteLibraryRule(payload) { const result = await request('/api/website-library-rules', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateWebsiteLibraryRule(id, payload) { const result = await request(`/api/website-library-rules/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteWebsiteLibraryRule(id) { const result = await request(`/api/website-library-rules/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchInternalConnections() { const payload = await request('/api/internal-connections'); return payload.data }
export async function createInternalConnection(payload) { const result = await request('/api/internal-connections', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateInternalConnection(id, payload) { const result = await request(`/api/internal-connections/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteInternalConnection(id) { const result = await request(`/api/internal-connections/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchPortalInternalConnections() { const payload = await request('/api/portal/internal-connections'); return payload.data }
export async function fetchApprovalWorkflowTemplates() { const payload = await request('/api/approval-workflow-templates'); return payload.data }
export async function fetchApprovalWorkflowApprovers() { const payload = await request('/api/approval-workflow-approvers'); return payload.data }
export async function createApprovalWorkflowTemplate(payload) { const result = await request('/api/approval-workflow-templates', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateApprovalWorkflowTemplate(id, payload) { const result = await request(`/api/approval-workflow-templates/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteApprovalWorkflowTemplate(id) { const result = await request(`/api/approval-workflow-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }export async function fetchWatermarkTemplates() { const payload = await request('/api/watermark-templates'); return payload.data }
export async function createWatermarkTemplate(payload) { const result = await request('/api/watermark-templates', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateWatermarkTemplate(id, payload) { const result = await request(`/api/watermark-templates/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteWatermarkTemplate(id) { const result = await request(`/api/watermark-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }export async function fetchConditionTemplates() { const payload = await request('/api/condition-templates'); return payload.data }
export async function createConditionTemplate(payload) { const result = await request('/api/condition-templates', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateConditionTemplate(id, payload) { const result = await request(`/api/condition-templates/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteConditionTemplate(id) { const result = await request(`/api/condition-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }export async function fetchFaceTemplates() { const payload = await request('/api/face-templates'); return payload.data }
export async function createFaceTemplate(payload) { const result = await request('/api/face-templates', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateFaceTemplate(id, payload) { const result = await request(`/api/face-templates/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteFaceTemplate(id) { const result = await request(`/api/face-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }export async function fetchApprovalRequests(scope = 'pending') { const payload = await request(`/api/approval-requests?scope=${encodeURIComponent(scope)}`); return payload.data }
export async function decideApprovalRequest(id, decision, note = '') { const result = await request(`/api/approval-requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) }); return result.data }
export async function fetchPortalApprovalWorkflows() { const payload = await request('/api/portal/approval-workflows'); return payload.data }
export async function fetchPortalApprovalRequests() { const payload = await request('/api/portal/approval-requests'); return payload.data }
export async function createPortalApprovalRequest(payload) { const result = await request('/api/portal/approval-requests', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function cancelPortalApprovalRequest(id) { const result = await request(`/api/portal/approval-requests/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' }); return result.data }
export async function fetchNotifications(limit = 100) {
  const payload = await request(`/api/notifications?limit=${encodeURIComponent(limit)}`)
  return payload.data
}
export async function createNotification(payload) {
  const result = await request('/api/notifications', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function deleteNotification(id) {
  const result = await request(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function revokeNotification(id) {
  const result = await request(`/api/notifications/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: '{}' })
  return result.data
}
export async function fetchPortalNotifications(limit = 100) {
  const payload = await request(`/api/portal/notifications?limit=${encodeURIComponent(limit)}`)
  return payload.data
}
export async function markPortalNotificationRead(id) {
  const result = await request(`/api/portal/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' })
  return result.data
}
export async function deletePortalNotification(id) {
  const result = await request(`/api/portal/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.data
}
export async function uploadAdminChatAttachment(targetId, payload) {
  const result = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/attachments`, { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function uploadPortalChatAttachment(payload) {
  const result = await request('/api/portal/communication/attachments', { method: 'POST', body: JSON.stringify(payload) })
  return result.data
}
export async function fetchCommunicationMessages(targetId, limit = 120) {
  const payload = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/messages?limit=${encodeURIComponent(limit)}`)
  return payload.data
}
export async function fetchCommunicationForwardTargets() {
  const payload = await request('/api/admin/communication/forward-targets')
  return payload.data.employees
}
export async function deleteAdminCommunicationMessages(targetId, messageIds) {
  const payload = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/messages/delete`, { method: 'POST', body: JSON.stringify({ messageIds }) })
  return payload.data
}
export async function recallAdminCommunicationMessage(targetId, messageId) {
  const payload = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/messages/${encodeURIComponent(messageId)}/recall`, { method: 'POST' })
  return payload.data
}
export async function forwardAdminCommunicationMessages(targetId, messageIds, employeeIds) {
  const payload = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/messages/forward`, { method: 'POST', body: JSON.stringify({ messageIds, employeeIds }) })
  return payload.data
}
export async function translateAdminCommunicationMessage(targetId, messageId, targetLanguage) {
  const payload = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/messages/${encodeURIComponent(messageId)}/translate`, { method: 'POST', body: JSON.stringify({ targetLanguage }) })
  return payload.data
}
export async function fetchCommunicationLogs({ q = '', direction = 'all', scope = 'all', targetId = '', limit = 200, offset = 0 } = {}) {
  const payload = await request(`/api/admin/communication-logs?q=${encodeURIComponent(q)}&direction=${encodeURIComponent(direction)}&scope=${encodeURIComponent(scope)}&targetId=${encodeURIComponent(targetId)}&limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`)
  return payload.data
}
export async function fetchPortalCommunicationConversations() {
  const payload = await request('/api/portal/communication/conversations')
  return payload.data.conversations
}
export async function markPortalConversationRead(adminUserId) {
  const result = await request(`/api/portal/communication/${encodeURIComponent(adminUserId)}/read`, { method: 'PATCH' })
  return result.data
}
export async function markAdminCommunicationRead(targetId) {
  const result = await request(`/api/admin/communication/${encodeURIComponent(targetId)}/read`, { method: 'PATCH' })
  return result.data
}
export async function fetchPortalCommunicationMessages(adminUserId, limit = 120) {
  const payload = await request(`/api/portal/communication/messages?adminUserId=${encodeURIComponent(adminUserId)}&limit=${encodeURIComponent(limit)}`)
  return payload.data.messages
}
export async function deletePortalCommunicationMessages(adminUserId, messageIds) {
  const payload = await request(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/delete`, { method: 'POST', body: JSON.stringify({ messageIds }) })
  return payload.data
}
export async function recallPortalCommunicationMessage(adminUserId, messageId) {
  const payload = await request(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/${encodeURIComponent(messageId)}/recall`, { method: 'POST' })
  return payload.data
}
export async function forwardPortalCommunicationMessages(adminUserId, messageIds, adminUserIds) {
  const payload = await request(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/forward`, { method: 'POST', body: JSON.stringify({ messageIds, adminUserIds }) })
  return payload.data
}
export async function translatePortalCommunicationMessage(adminUserId, messageId, targetLanguage) {
  const payload = await request(`/api/portal/communication/${encodeURIComponent(adminUserId)}/messages/${encodeURIComponent(messageId)}/translate`, { method: 'POST', body: JSON.stringify({ targetLanguage }) })
  return payload.data
}
export async function fetchPortalOverview() { const payload = await request('/api/portal/overview'); return payload.data }
export async function createEmployeeDeviceEnrollment() {
  const result = await request('/api/portal/device-enrollment', { method: 'POST' })
  return result.data
}

export async function sendPresenceHeartbeat(deviceId) { const result = await request('/api/presence/heartbeat', { method: 'POST', body: JSON.stringify({ deviceId }) }); return result.data }
export async function clearPresence(deviceId) { const result = await request('/api/presence/offline', { method: 'POST', body: JSON.stringify({ deviceId }) }); return result.data }
export async function setEmployeeCurrentDevice(deviceId) { const result = await request('/api/portal/current-device', { method: 'POST', body: JSON.stringify({ deviceId }) }); return result.data.device }

export async function lockAdminUser(id, locked) { const result = await request(`/api/admin/users/${encodeURIComponent(id)}/lock`, { method: 'PATCH', body: JSON.stringify({ locked }) }); return result.data }
export async function fetchSecurityPolicy() { const payload = await request('/api/admin/security-policy'); return payload.data }
export async function updateSecurityPolicy(payload) { const result = await request('/api/admin/security-policy', { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function changeOwnPassword(oldPassword, newPassword) { const result = await request('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ oldPassword, newPassword }) }); return result.data }
export async function fetchPolicies() { const payload = await request('/api/policies'); return payload.data }
export async function createPolicy(payload) { const result = await request('/api/policies', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updatePolicy(id, payload) { const result = await request(`/api/policies/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function duplicatePolicy(id) { const result = await request(`/api/policies/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: '{}' }); return result.data }
export async function deletePolicy(id) { const result = await request(`/api/policies/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchPolicyEvents(limit = 100) { const payload = await request(`/api/policy-events?limit=${encodeURIComponent(limit)}`); return payload.data }
export async function fetchNetworkAccessEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/access?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function fetchNetworkSearchEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/search?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function fetchWebsiteVisitEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/websites?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function fetchEmailAuditEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/email?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function fetchFileTransferEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/transfers?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function fetchAiToolAuditEvents(limit = 300, q = '', deviceIds = null, tool = '') { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const toolQuery = tool ? `&tool=${encodeURIComponent(tool)}` : ''; const payload = await request(`/api/network-audit/ai-tools?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}${toolQuery}`); return payload.data }
export async function fetchImToolAuditEvents(limit = 300, q = '', deviceIds = null, tool = '') { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const toolQuery = tool ? `&tool=${encodeURIComponent(tool)}` : ''; const payload = await request(`/api/network-audit/im-tools?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}${toolQuery}`); return payload.data }
export async function fetchAiFileAuditEvents(limit = 300, q = '', deviceIds = null) { const deviceQuery = Array.isArray(deviceIds) ? `&deviceIds=${encodeURIComponent(deviceIds.join(','))}` : ''; const payload = await request(`/api/network-audit/ai-files?limit=${encodeURIComponent(limit)}&q=${encodeURIComponent(q)}${deviceQuery}`); return payload.data }
export async function deleteNetworkAccessEvents(ids) { const result = await request('/api/network-audit/access', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteWebsiteVisitEvents(ids) { const result = await request('/api/network-audit/websites', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteEmailAuditEvents(ids) { const result = await request('/api/network-audit/email', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteFileTransferEvents(ids) { const result = await request('/api/network-audit/transfers', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteAiToolAuditEvents(ids) { const result = await request('/api/network-audit/ai-tools', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteImToolAuditEvents(ids) { const result = await request('/api/network-audit/im-tools', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }
export async function deleteAiFileAuditEvents(ids) { const result = await request('/api/network-audit/ai-files', { method: 'DELETE', body: JSON.stringify({ ids }) }); return result.data }

export async function fetchAgentManagement() { const payload = await request('/api/agent-management'); return payload.data }
export async function revokeAgentEnrollmentToken(id, reason = '管理员手动吊销') { const result = await request(`/api/agent-management/enrollments/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) }); return result.data }
export async function revokeManagedAgent(id, reason = '管理员手动吊销 Agent') { const result = await request(`/api/agent-management/devices/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) }); return result.data }
export async function upgradeManagedAgent(id) { const result = await request(`/api/agent-management/devices/${encodeURIComponent(id)}/upgrade`, { method: 'POST', body: '{}' }); return { command: result.data, meta: result.meta } }
export async function rotateManagedAgentToken(id) { const result = await request(`/api/agent-management/devices/${encodeURIComponent(id)}/rotate-token`, { method: 'POST', body: '{}' }); return { command: result.data, meta: result.meta } }
export async function createFileDistribution(payload) { const result = await request('/api/file-distributions', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function fetchFileDistributions() { const payload = await request('/api/file-distributions'); return payload.data }
export async function deleteFileDistribution(id) { const result = await request(`/api/file-distributions/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function deleteReceivedFile(id) { const result = await request(`/api/portal/files/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }


export async function fetchModelAnalysisStatus() { const payload = await request('/api/model-analysis/status'); return payload.data }
export async function fetchModelAnalysisHistory(limit = 100) { const payload = await request('/api/model-analysis/history?limit=' + encodeURIComponent(limit)); return payload.data }
export async function analyzeWithModel(payload) { const result = await request('/api/model-analysis/analyze', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function fetchModelAnalysisModels() { const payload = await request('/api/model-analysis/models'); return payload.data }
export async function fetchModelAnalysisConfig() { const payload = await request('/api/model-analysis/config'); return payload.data }
export async function updateModelAnalysisProvider(payload) { const result = await request('/api/model-analysis/config', { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function updateModelAnalysisModel(model) { const result = await request('/api/model-analysis/config', { method: 'PATCH', body: JSON.stringify({ model }) }); return result.data }

export async function fetchScreenRecordingConfig() { const payload = await request('/api/screen-recordings/config'); return payload.data }
export async function updateScreenRecordingConfig(payload) { const result = await request('/api/screen-recordings/config', { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function fetchScreenRecordingStorage() { const payload = await request('/api/screen-recordings/storage'); return payload.data }
export async function cleanupScreenRecordings() { const result = await request('/api/screen-recordings/cleanup', { method: 'POST', body: '{}' }); return result.data }
export async function fetchScreenRecordingRecords(limit = 100) { const payload = await request('/api/screen-recordings?limit=' + encodeURIComponent(limit)); return payload.data }
export async function fetchScreenRecordingFrames(id) { const payload = await request('/api/screen-recordings/' + encodeURIComponent(id) + '/frames'); return payload.data }
export async function startManualScreenRecording(payload) { const result = await request('/api/screen-recordings/manual', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function stopScreenRecording(id) { const result = await request('/api/screen-recordings/' + encodeURIComponent(id) + '/stop', { method: 'POST', body: '{}' }); return result.data }
export async function deleteScreenRecording(id) { const result = await request('/api/screen-recordings/' + encodeURIComponent(id), { method: 'DELETE' }); return result.data }
export async function stopAllScreenRecordings() { const result = await request('/api/screen-recordings/stop-all', { method: 'POST', body: '{}' }); return result.data }
export async function fetchSecurityKeywordRules() { const payload = await request('/api/security-keywords'); return payload.data }
export async function createSecurityKeywordRule(payload) { const result = await request('/api/security-keywords', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function updateSecurityKeywordRule(id, payload) { const result = await request(`/api/security-keywords/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function deleteSecurityKeywordRule(id) { const result = await request(`/api/security-keywords/${encodeURIComponent(id)}`, { method: 'DELETE' }); return result.data }
export async function fetchSecurityAlerts(params = {}) { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') query.set(key, String(value)) }); const payload = await request(`/api/security-alerts?${query.toString()}`); return payload.data }
export async function fetchSecurityAlertDetail(id) { const payload = await request(`/api/security-alerts/${encodeURIComponent(id)}`); return payload.data }
export async function reviewSecurityAlert(id, payload) { const result = await request(`/api/security-alerts/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function scanSecurityAlerts(payload = {}) { const result = await request('/api/security-alerts/scan', { method: 'POST', body: JSON.stringify(payload) }); return result.data }
export async function fetchSecurityAlertSummary() { const payload = await request('/api/security-alerts/summary'); return payload.data }

export async function fetchSecurityAlertConfig() { const payload = await request('/api/security-alerts/config'); return payload.data }
export async function updateSecurityAlertConfig(payload) { const result = await request('/api/security-alerts/config', { method: 'PATCH', body: JSON.stringify(payload) }); return result.data }
export async function fetchSecurityAlertSource(id) { const payload = await request(`/api/security-alerts/${encodeURIComponent(id)}/source`); return payload.data }

export async function fetchPortalEarnings(deviceId = '') { const payload = await request('/api/portal/earnings' + (deviceId ? '?deviceId=' + encodeURIComponent(deviceId) : '')); return payload.data }
