import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { WebSocket, WebSocketServer } from 'ws'
import { aiToolInfoFromEvent } from '../src/aiToolAudit.js'
import { analyzeAttritionRisk, recentShanghaiDates } from './attritionRisk.js'
import { analyzeOvertime } from './overtime.js'
import { analyzeUnshutdown } from './unshutdown.js'
import { analyzeTerminalUsage } from './terminalUsage.js'
import { emailInfoFromTitle, isEmailComposeTitle } from '../src/emailAudit.js'
import { transferDirectionFromEvent } from '../src/fileTransfer.js'
import { imToolInfoFromEvent } from '../src/imToolAudit.js'
import { domainFromTitle, isLikelySearchTitle, searchInfoFromTitle } from '../src/networkSearch.js'
import {
  buildOrganizationTree,
  bulkDeleteDevices,
  bulkMoveDevices,
  consumeAgentEnrollment,
  countActiveSuperAdmins,
  changeUserPassword,
  claimNextAgentCommand,
  completeAgentCommand,
  createAgentCommand,
  createAdminUser,
  createAgentEnrollment,
  createDepartment,
  createDevice,
  createEmployeeUser,
  createFileDistribution,
  createSessionRecord,
  db,
  deleteAdminUser,
  deleteDepartmentAndReassign,
  deleteDevice,
  deleteEmployeeUser,
  deleteEmployeeFileDistribution,
  deleteFileDistributionRecord,
  databaseFile,
  deleteExpiredSessions,
  deleteSessionByHash,
  expireAgentCommands,
  findAgentDevice,
  findAgentEnrollmentByHash,
  findSessionByHash,
  findUserByUsername,
  getActivityData,
  getAgentCommandById,
  getAgentEnrollmentById,
  getAdminUserById,
  getDepartmentById,
  getDepartmentMembers,
  getDeviceById,
  getDevicePresence,
  getEmployeeUserById,
  getEmployeeFileDistribution,
  getFileDistributionById,
  getRoleByCode,
  getSecurityPolicy,
  getOfficeApplicationStandard,
  updateOfficeApplicationStandard,
  listCustomApplicationRules,
  getCustomApplicationRuleById,
  createCustomApplicationRule,
  updateCustomApplicationRule,
  deleteCustomApplicationRule,
  matchCustomApplicationRule,
  listKnownApplicationCandidates,
  listCustomUrlRules,
  getCustomUrlRuleById,
  createCustomUrlRule,
  updateCustomUrlRule,
  deleteCustomUrlRule,
  matchCustomUrlRule,
  listBrowserActivityCandidates,
  getRolePermissions,
  importOrganization,
  listAdminUsers,
  listAgentCommands,
  listAgentEnrollments,
  listManagedAgents,
  listManagedAgentCommands,
  listNetworkAccessEvents,
  listBrowserActivityEvents,
  listCommunicationActivityEvents,
  listAuditActivityEvents,
  activityDateKey,
  getNetworkAccessEventById,
  deleteNetworkAccessEvents,
  listDepartments,
  listDevices,
  listPoliciesWithUsage,
  getPolicyById,
  getPolicyTargetDeviceIds,
  getEffectivePoliciesForDevice,
  createPolicy,
  updatePolicy,
  deletePolicy,
  recordPolicySync,
  recordPolicyEvent,
  listPolicyEvents,
  listPrintPolicyEvents,
  listFileAuditPolicyEvents,
  listFileTransferEvents,
  getPolicyEventById,
  deletePolicyEvents,
  markPolicySyncCompleted,
  listRecentDevicesForEmployee,
  listEmployeeUsers,
  listEmployeeFileDistributions,
  listAdminFileDistributions,
  listRoles,
  moveDepartment,
  markFileDistributionDownloaded,
  PERMISSION_CATALOG,
  publicUser,
  queryAuditLogs,
  renameDepartment,
  recordActivityEvent,
  recordHeartbeatHistory,
  recordLoginAudit,
  recordOperation,
  revokeAgentDevice,
  revokeAgentEnrollment,
  rotateAgentToken,
  refreshAgentOnlineStatuses,
  registerAgentDevice,
  resetAdminUserPassword,
  resolveFileDistributionRecipients,
  deactivateDevicePresence,
  touchSession,
  updateAdminUser,
  updateAgentHeartbeat,
  updateEmployeeUser,
  updateFileDistributionDeviceDelivery,
  updateAgentInventory,
  updateDevice,
  updateDepartmentDescription,
  setAdminUserLock,
  updateRolePermissions,
  updateSecurityPolicy,
  validatePasswordComplexity,
  upsertDevicePresence,
} from './database.js'
import { createCommunicationMessage, deleteCommunicationMessages, getCommunicationMessageRecordById, listCommunicationConversationsForEmployee, listCommunicationLogs, listCommunicationMessages, markCommunicationMessagesRead, recallCommunicationMessage } from './communication.js'
import { completeNotificationCommand, countEmployeeUnreadNotifications, createNotification, deleteEmployeeNotification, deleteNotificationForAdmin, getNotificationById, listEmployeeNotifications, listNotifications, markEmployeeNotificationRead, revokeNotification, setNotificationRecipientCommand } from './notifications.js'
import { countPendingInformationCollections, createInformationCollection, deleteInformationCollection, getInformationCollectionById, listEmployeeInformationCollections, listInformationCollections, submitInformationCollection } from './informationCollections.js'
import { countPendingQuestionnaires, createQuestionnaire, deleteQuestionnaire, getQuestionnaireById, listEmployeeQuestionnaires, listQuestionnaires, submitQuestionnaire, summarizeQuestionnaireQuestions } from './questionnaires.js'
import { completeTodoTask, countPendingTodoTasks, createTodoTask, deleteEmployeeTodoTask, deleteTodoTask, getTodoTaskAttachment, getTodoTaskById, listEmployeeTodoTasks, listTodoTasks } from './todoTasks.js'
import { createUsbStorageRule, deleteUsbStorageRule, getUsbStorageRuleById, listUsbStorageRules, updateUsbStorageRule } from './usbStorageRules.js'
import { createWebsiteLibraryRule, deleteWebsiteLibraryRule, getWebsiteLibraryRuleById, listWebsiteLibraryRules, updateWebsiteLibraryRule } from './websiteLibrary.js'
import { createInternalConnection, deleteInternalConnection, getInternalConnectionById, listEmployeeInternalConnections, listInternalConnections, updateInternalConnection } from './internalConnections.js'
import { createApprovalWorkflowTemplate, deleteApprovalWorkflowTemplate, getApprovalWorkflowTemplateById, listApprovalWorkflowTemplates, updateApprovalWorkflowTemplate } from './approvalWorkflowLibrary.js'
import { createWatermarkTemplate, deleteWatermarkTemplate, getWatermarkTemplateById, listWatermarkTemplates, updateWatermarkTemplate } from './watermarkTemplates.js'
import { createConditionLibraryTemplate, deleteConditionLibraryTemplate, getConditionLibraryTemplateById, listConditionLibraryTemplates, updateConditionLibraryTemplate } from './conditionLibrary.js'
import { createFaceLibraryTemplate, deleteFaceLibraryTemplate, getFaceLibraryImageRecord, getFaceLibraryTemplateById, listFaceLibraryTemplates, updateFaceLibraryTemplate } from './faceLibrary.js'
import { cancelApprovalRequest, createApprovalRequest, decideApprovalRequest, getApprovalRequestById, listAllApprovalRequests, listApprovalRequestsForEmployee } from './approvalRequests.js'
import { sanitizeText } from './textSanitizer.js'
import { translateMessageText } from './translation.js'
import { cleanupSystemData, getPublicSystemConfig, getSystemConfig, getSystemMaintenanceStats, updateSystemConfig } from './systemConfig.js'
import { assertAgentLicenseAvailable, getSystemLicense, updateSystemLicense } from './license.js'
import { createLanInstallationScript, getLanServerAddresses, getLatestLanPackage, listLanPackages } from './lanInstallation.js'
import { queryApplicationLogs } from './applicationLogs.js'
import { getPortalEarnings } from './earnings.js'
import { listModelAnalysisHistory, runModelAnalysis } from './modelAnalysis.js'
import { getModelAnalysisStatus, getProviderConfig, listAvailableModels, saveProviderConfig, setModelAnalysisModel } from './modelSettings.js'
import { isWithinWorkHours } from './workHours.js'
import { cleanupScreenRecordings, deleteScreenRecording, getScreenRecordingConfig, getScreenRecordingStorageStats, getScreenRecordingFrameById, getScreenRecordingRecordById, listScreenRecordingFrames, listScreenRecordingRecords, recordScreenRecordingFrame, saveScreenRecordingConfig, startManualRecording, startManualRecordings, startScreenRecordingScheduler, stopAllRecordings, stopManualRecording } from './screenRecording.js'
import { createSecurityKeywordRule, deleteSecurityKeywordRule, getSecurityAlertById, getSecurityAlertConfig, getSecurityAlertSourceMetadata, getSecurityAlertSummary, listSecurityAlertReviews, listSecurityAlerts, listSecurityKeywordRules, reviewSecurityAlert, saveSecurityAlertConfig, scanSecurityAlerts, startSecurityAlertScheduler, updateSecurityKeywordRule } from './securityAlerts.js'
import {
  SESSION_TTL_MS,
  clearSessionCookie,
  createSessionCookie,
  createSessionToken,
  hashToken,
  parseCookies,
  verifyPassword,
} from './security.js'

const app = express()
const PORT = Number(process.env.API_PORT || 8787)
const HOST = process.env.API_HOST || '0.0.0.0'
const loginAttempts = new Map()
const isSecureRequest = (request) => Boolean(request.secure) || String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https'
const serverDirectory = path.dirname(fileURLToPath(import.meta.url))
for (const envFile of ['.env.local', '.env']) {
  const envPath = path.resolve(serverDirectory, '..', envFile)
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile(envPath) } catch {}
  }
}
const agentPackageDirectory = path.resolve(serverDirectory, '../agent-go/dist')
const fileDistributionDirectory = process.env.FILE_DISTRIBUTION_DIR || path.resolve(serverDirectory, 'data/file-distributions')
const chatAttachmentDirectory = process.env.CHAT_ATTACHMENT_DIR || path.resolve(serverDirectory, 'data/chat-attachments')
const todoAttachmentDirectory = process.env.TODO_ATTACHMENT_DIR || path.resolve(serverDirectory, 'data/todo-task-attachments')
const faceLibraryDirectory = process.env.FACE_LIBRARY_DIR || path.resolve(serverDirectory, 'data/face-library')
const agentFileUploadPath = process.env.AGENT_FILE_UPLOAD_PATH || 'C:\\Users\\Public'
const latestAgentPackage = () => {
  if (!fs.existsSync(agentPackageDirectory)) return null
  const filename = fs.readdirSync(agentPackageDirectory)
    .filter((name) => /^anqishen-agent-windows-amd64-.+\.zip$/.test(name))
    .sort()
    .at(-1)
  return filename ? path.join(agentPackageDirectory, filename) : null
}
let latestAgentPackageCache = null
const latestAgentPackageInfo = () => {
  const packagePath = latestAgentPackage()
  if (!packagePath) return null
  const stats = fs.statSync(packagePath)
  const cacheKey = `${packagePath}|${stats.size}|${stats.mtimeMs}`
  if (latestAgentPackageCache?.key === cacheKey) return latestAgentPackageCache.info
  const filename = path.basename(packagePath)
  const version = filename.match(/^anqishen-agent-windows-amd64-(.+)\.zip$/)?.[1] || null
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(packagePath)).digest('hex').toUpperCase()
  const info = { path: packagePath, filename, version, sha256, size: stats.size }
  latestAgentPackageCache = { key: cacheKey, info }
  return info
}
let consolePackageVersion = '0.2.0'
try {
  consolePackageVersion = JSON.parse(fs.readFileSync(path.join(serverDirectory, '../package.json'), 'utf8')).version || consolePackageVersion
} catch {}
const agentSockets = new Map()
const addAgentSocket = (deviceId, socket) => {
  if (!agentSockets.has(deviceId)) agentSockets.set(deviceId, new Set())
  agentSockets.get(deviceId).add(socket)
}
const removeAgentSocket = (deviceId, socket) => {
  const sockets = agentSockets.get(deviceId)
  if (!sockets) return
  sockets.delete(socket)
  if (!sockets.size) agentSockets.delete(deviceId)
}
const adminChatSockets = new Map()
const employeeChatSockets = new Map()
const addChatSocket = (map, employeeUserId, socket) => {
  if (!map.has(employeeUserId)) map.set(employeeUserId, new Set())
  map.get(employeeUserId).add(socket)
}
const removeChatSocket = (map, employeeUserId, socket) => {
  const sockets = map.get(employeeUserId)
  if (!sockets) return
  sockets.delete(socket)
  if (!sockets.size) map.delete(employeeUserId)
}
const sendChatEventToParticipants = (employeeUserId, message, eventType = 'chat-message') => {
  const payload = JSON.stringify({ type: eventType, message, employeeUserId })
  adminChatSockets.get(employeeUserId)?.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN && socket.chatUser?.id === message.conversationAdminId) socket.send(payload)
  })
  employeeChatSockets.get(employeeUserId)?.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(payload)
  })
}
const broadcastChatMessage = (employeeUserId, message) => sendChatEventToParticipants(employeeUserId, message, 'chat-message')
const broadcastChatMessageUpdate = (employeeUserId, message) => sendChatEventToParticipants(employeeUserId, message, 'chat-message-updated')
const broadcastChatMessagesDeleted = (employeeUserId, conversationAdminId, messageIds, audience) => {
  const payload = JSON.stringify({ type: 'chat-messages-deleted', employeeUserId, conversationAdminId, messageIds, audience })
  if (audience === 'employee') {
    employeeChatSockets.get(employeeUserId)?.forEach((socket) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(payload)
    })
    return
  }
  adminChatSockets.get(employeeUserId)?.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN && socket.chatUser?.id === conversationAdminId) socket.send(payload)
  })
}
const closeAgentSockets = (deviceId, code = 4001, reason = 'Agent revoked') => {
  const sockets = agentSockets.get(deviceId)
  if (!sockets) return
  sockets.forEach((socket) => socket.close(code, reason))
  agentSockets.delete(deviceId)
}
const notifyAgent = (deviceId, payload) => {
  const sockets = agentSockets.get(deviceId)
  if (!sockets?.size) return 0
  let delivered = 0
  const message = JSON.stringify(payload)
  sockets.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) { socket.send(message); delivered += 1 }
  })
  return delivered
}

const screenViewers = new Map()
const addScreenViewer = (deviceId, socket) => {
  if (!screenViewers.has(deviceId)) screenViewers.set(deviceId, new Set())
  screenViewers.get(deviceId).add(socket)
}
const removeScreenViewer = (deviceId, socket) => {
  const sockets = screenViewers.get(deviceId)
  if (!sockets) return 0
  sockets.delete(socket)
  if (!sockets.size) screenViewers.delete(deviceId)
  return sockets.size
}
const forwardScreenEvent = (deviceId, text) => {
  const sockets = screenViewers.get(deviceId)
  if (!sockets?.size) return 0
  let delivered = 0
  let event = null
  try { event = JSON.parse(text) } catch {}
  if (!event) return 0
  sockets.forEach((socket) => {
    if (socket.readyState !== WebSocket.OPEN || socket.streamPaused) return
    if (event.streamId && socket.streamId && event.streamId !== socket.streamId) return
    if (socket.bufferedAmount > 2 * 1024 * 1024) return
    socket.send(text)
    delivered += 1
  })
  return delivered
}

const REMOTE_INPUT_KEYS = new Set(['enter', 'return', 'backspace', 'tab', 'escape', 'esc', 'delete', 'del', 'up', 'down', 'left', 'right', 'home', 'end'])
const remoteCoordinate = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : null
}
const normalizeRemoteInput = (payload) => {
  if (!payload || typeof payload !== 'object') return { error: '远程输入格式不正确' }
  const kind = String(payload.kind || '').trim().toLowerCase()
  if (kind === 'click') {
    const x = remoteCoordinate(payload.x)
    const y = remoteCoordinate(payload.y)
    if (x === null || y === null) return { error: '鼠标坐标不正确' }
    return { input: { kind, x, y, button: payload.button === 'right' ? 'right' : 'left' } }
  }
  if (kind === 'key') {
    const key = String(payload.key || '').trim().toLowerCase()
    if (!REMOTE_INPUT_KEYS.has(key)) return { error: '不支持的远程按键' }
    return { input: { kind, key } }
  }
  if (kind === 'text') {
    const text = String(payload.text || '')
    if (!text.trim()) return { error: '发送文字不能为空' }
    if (text.length > 4000) return { error: '发送文字不能超过 4000 个字符' }
    return { input: { kind, text } }
  }
  return { error: '不支持的远程输入类型' }
}

const AGENT_COMMAND_TTL_MS = 2 * 60 * 1000
const LONG_RUNNING_AGENT_COMMAND_TTL_MS = 24 * 60 * 60 * 1000
const LONG_RUNNING_AGENT_COMMANDS = new Set(['file-list', 'file-download', 'file-upload', 'agent-upgrade', 'rotate-token', 'policy-sync'])
const agentCommandTtlMs = (type) => LONG_RUNNING_AGENT_COMMANDS.has(type) ? LONG_RUNNING_AGENT_COMMAND_TTL_MS : AGENT_COMMAND_TTL_MS
const AGENT_COMMAND_TYPES = new Set(['shutdown', 'restart', 'lock', 'unlock', 'notify', 'window-list', 'process-list', 'service-list', 'startup-list', 'scheduled-task-list', 'account-list', 'software-list', 'device-list', 'share-list', 'disk-list', 'traffic-list', 'communication-list', 'screen-capture', 'file-list', 'file-download', 'file-upload', 'agent-upgrade', 'rotate-token', 'policy-sync'])

app.disable('x-powered-by')
app.use(express.json({ limit: '32mb', strict: false }))
app.use((request, response, next) => {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) request.body = {}
  next()
})
const errorResponse = (response, status, code, message) => response.status(status).json({ error: { code, message } })
const configuredOrigins = new Set((process.env.ALLOWED_ORIGINS || '')
  .split(',').map((origin) => origin.trim()).filter(Boolean))
const defaultDevOrigins = new Set(['http://127.0.0.1:5173', 'http://localhost:5173'])

const requestOrigin = (request) => {
  const host = String(request.headers?.host || '').trim()
  if (!host) return ''
  const forwarded = String(request.headers?.['x-forwarded-proto'] || '').split(',')[0].trim()
  const protocol = forwarded || (request.secure ? 'https' : 'http')
  return `${protocol}://${host}`
}

const isAllowedOrigin = (request, origin) => {
  if (!origin) return true
  if (defaultDevOrigins.has(origin)) return true
  if (configuredOrigins.has(origin)) return true
  return origin === requestOrigin(request)
}

app.use((request, response, next) => {
  const origin = String(request.headers.origin || '').trim()
  if (origin) {
    if (!isAllowedOrigin(request, origin)) {
      return errorResponse(response, 403, 'ORIGIN_NOT_ALLOWED', '请求来源未获授权')
    }
    response.setHeader('Access-Control-Allow-Origin', origin)
    response.setHeader('Vary', 'Origin')
    response.setHeader('Access-Control-Allow-Credentials', 'true')
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  }
  response.setHeader('Cache-Control', 'no-store')
  if (request.method === 'OPTIONS') return response.sendStatus(204)
  next()
})

app.use((request, response, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next()
  const origin = request.headers.origin
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    return errorResponse(response, 403, 'CSRF_BLOCKED', '跨站请求已被拦截')
  }
  if (origin && !isAllowedOrigin(request, origin)) {
    return errorResponse(response, 403, 'CSRF_BLOCKED', '请求来源未获授权')
  }
  next()
})

const attemptKey = (request, username) => `${request.ip}|${username.toLowerCase()}`
const isLocked = (key) => {
  const entry = loginAttempts.get(key)
  if (!entry) return false
  if (entry.lockedUntil > Date.now()) return true
  if (entry.lockedUntil && entry.lockedUntil <= Date.now()) loginAttempts.delete(key)
  return false
}
const recordFailure = (key) => {
  const policy = getSecurityPolicy()
  const entry = loginAttempts.get(key) || { failures: 0, lockedUntil: 0 }
  entry.failures += 1
  if (policy.maxFailedAttempts > 0 && entry.failures >= policy.maxFailedAttempts) {
    entry.lockedUntil = Date.now() + policy.lockMinutes * 60 * 1000
  }
  loginAttempts.set(key, entry)
}

const captchaChallenges = new Map()
const createCaptchaChallenge = () => {
  const currentTime = Date.now()
  captchaChallenges.forEach((challenge, id) => {
    if (challenge.expiresAt <= currentTime) captchaChallenges.delete(id)
  })
  if (captchaChallenges.size >= 2000) captchaChallenges.delete(captchaChallenges.keys().next().value)
  const id = crypto.randomUUID()
  const left = crypto.randomInt(2, 10)
  const right = crypto.randomInt(1, 10)
  const answer = left + right
  captchaChallenges.set(id, { answer, expiresAt: Date.now() + 5 * 60 * 1000 })
  return { id, question: `${left} + ${right} = ?`, expiresInSeconds: 300 }
}
const verifyCaptchaChallenge = (id, answer) => {
  const challenge = captchaChallenges.get(String(id || ''))
  if (!challenge) return false
  captchaChallenges.delete(String(id))
  return challenge.expiresAt > Date.now() && Number(answer) === challenge.answer
}

const clientView = (device) => ({
  id: device.id,
  clientName: device.name,
  departmentId: device.departmentId,
  department: device.department,
  localIp: device.ip,
  accessIp: device.accessIp,
  mac: device.mac,
  os: device.os,
  version: device.clientVersion,
  status: device.online ? '在线' : '离线',
  online: device.online,
  device: device.kind === 'device',
})

function getAuth(request) {
  const cookies = parseCookies(request.headers.cookie || '')
  const token = cookies.aqs_session
  if (!token) return null
  const session = findSessionByHash(hashToken(token))
  if (!session) return null
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    deleteSessionByHash(hashToken(token))
    return null
  }
  touchSession(session.session_id)
  return { token, session, user: publicUser(session) }
}

function requireAuth(request, response, next) {
  const auth = getAuth(request)
  if (!auth) return errorResponse(response, 401, 'UNAUTHORIZED', '登录状态已失效，请重新登录')
  request.auth = auth
  next()
}

function requireRole(...roles) {
  return (request, response, next) => {
    if (!request.auth || !roles.includes(request.auth.user.role)) {
      return errorResponse(response, 403, 'FORBIDDEN', '当前账号没有操作权限')
    }
    next()
  }
}

function requirePermission(permission) {
  return (request, response, next) => {
    if (!request.auth) return errorResponse(response, 401, 'UNAUTHORIZED', '登录状态已失效，请重新登录')
    if (request.auth.user.role === 'super_admin') return next()
    const permissions = getRolePermissions(request.auth.user.role)
    if (!permissions.includes(permission)) {
      return errorResponse(response, 403, 'PERMISSION_DENIED', '当前角色没有执行此操作的权限')
    }
    next()
  }
}

const CLIENT_WORKSPACE_PRIMARY_IDS = ['home', 'terminal', 'security', 'endpoint', 'apps', 'patch', 'local-audit', 'network-audit', 'behavior', 'documents', 'toolbox']

const userHasMenu = (user, primary, item) => {
  if (user?.role === 'super_admin' || user?.allMenus !== false) return true
  return Array.isArray(user?.menuPermissions) && user.menuPermissions.includes(`${primary}:${item}`)
}

const userHasAnyPrimaryMenu = (user, primaryIds) => {
  if (user?.role === 'super_admin' || user?.allMenus !== false) return true
  const permissions = Array.isArray(user?.menuPermissions) ? user.menuPermissions : []
  return primaryIds.some((primary) => permissions.some((key) => key.startsWith(`${primary}:`)))
}

const createMenuGuard = (canAccess, message = '当前账号未被授权访问该功能') => (request, response, next) => {
  if (!request.auth) return errorResponse(response, 401, 'UNAUTHORIZED', '登录状态已失效，请重新登录')
  if (canAccess(request.auth.user)) return next()
  return errorResponse(response, 403, 'MENU_PERMISSION_DENIED', message)
}

const requireMenu = (primary, item) => createMenuGuard((user) => userHasMenu(user, primary, item))
const requireAnyMenu = (primary, items) => createMenuGuard((user) => items.some((item) => userHasMenu(user, primary, item)))
const requireClientWorkspace = createMenuGuard((user) => userHasAnyPrimaryMenu(user, CLIENT_WORKSPACE_PRIMARY_IDS))
const requireAgentWorkspace = createMenuGuard((user) => userHasAnyPrimaryMenu(user, CLIENT_WORKSPACE_PRIMARY_IDS) || userHasMenu(user, 'system', 'Agent接入管理'))
const requireClientOrAccountWorkspace = createMenuGuard((user) => userHasAnyPrimaryMenu(user, CLIENT_WORKSPACE_PRIMARY_IDS) || userHasMenu(user, 'system', '账户管理'))
const requirePolicyView = createMenuGuard((user) => userHasMenu(user, 'home', '策略集管理') || userHasMenu(user, 'home', '策略使用') || userHasMenu(user, 'security', '应用管控') || userHasMenu(user, 'security', '网站控制') || userHasMenu(user, 'security', '打印管理') || userHasMenu(user, 'local-audit', '文件操作') || userHasMenu(user, 'local-audit', 'U盘使用'))

const notifyEmployeePortal = (employeeUserId, payload) => {
  const sockets = employeeChatSockets.get(employeeUserId)
  if (!sockets?.size) return 0
  const text = JSON.stringify(payload)
  let delivered = 0
  sockets.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(text)
      delivered += 1
    }
  })
  return delivered
}

const canManageNotification = (user, notification) => notification.recipients.some((recipient) => {
  if (recipient.employeeUserId) return canManageEmployeeUser(user, getEmployeeUserById(recipient.employeeUserId))
  if (recipient.deviceId) return canManageDevice(user, getDeviceById(recipient.deviceId))
  return false
})

const MAX_CHAT_ATTACHMENT_BYTES = 20 * 1024 * 1024
const saveCommunicationAttachment = ({ employeeUserId, conversationAdminId, senderType, senderUserId, senderName, fileName, mimeType, contentBase64, content = '' }) => {
  const safeName = path.basename(String(fileName || '').trim()).slice(0, 255)
  const encoded = String(contentBase64 || '')
  if (!safeName) throw new Error('请选择要发送的文件')
  if (!encoded) throw new Error('文件内容不能为空')
  let buffer
  try { buffer = Buffer.from(encoded, 'base64') } catch { throw new Error('文件内容编码无效') }
  if (!buffer.length) throw new Error('文件内容不能为空')
  if (buffer.length > MAX_CHAT_ATTACHMENT_BYTES) throw new Error('单个聊天文件不能超过 20MB')
  fs.mkdirSync(chatAttachmentDirectory, { recursive: true })
  const extension = path.extname(safeName).replace(/[^A-Za-z0-9.]/g, '').slice(0, 20)
  const storedPath = path.join(chatAttachmentDirectory, `${crypto.randomUUID()}${extension}`)
  fs.writeFileSync(storedPath, buffer)
  try {
    const message = createCommunicationMessage({
      employeeUserId,
      conversationAdminId,
      senderType,
      senderUserId,
      senderName,
      content: String(content || '').trim().slice(0, 2000),
      attachment: { name: safeName, path: storedPath, size: buffer.length, mimeType: String(mimeType || 'application/octet-stream').slice(0, 200) },
    })
    broadcastChatMessage(employeeUserId, message)
    return message
  } catch (error) {
    try { fs.unlinkSync(storedPath) } catch {}
    throw error
  }
}

const TODO_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024
const TODO_ATTACHMENT_MAX_COUNT = 5
const TODO_ATTACHMENT_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.markdown', '.csv', '.rtf', '.odt', '.ods', '.odp', '.json', '.xml', '.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.png', '.jpg', '.jpeg'])

const cleanupTodoAttachmentFiles = (attachments = []) => {
  const root = path.resolve(todoAttachmentDirectory)
  attachments.forEach((attachment) => {
    const storedPath = path.resolve(attachment.path || attachment.stored_path || '')
    if (!storedPath.startsWith(`${root}${path.sep}`)) return
    try { fs.unlinkSync(storedPath) } catch {}
  })
}

const saveTodoTaskAttachments = (rawAttachments) => {
  if (rawAttachments === undefined || rawAttachments === null) return []
  if (!Array.isArray(rawAttachments)) throw new Error('附件格式不正确')
  if (rawAttachments.length > TODO_ATTACHMENT_MAX_COUNT) throw new Error(`最多上传 ${TODO_ATTACHMENT_MAX_COUNT} 个附件`)
  fs.mkdirSync(todoAttachmentDirectory, { recursive: true })
  const saved = []
  try {
    rawAttachments.forEach((item) => {
      const safeName = path.basename(String(item?.name || '').trim()).slice(0, 255)
      const extension = path.extname(safeName).toLowerCase()
      if (!safeName || !TODO_ATTACHMENT_EXTENSIONS.has(extension)) throw new Error(`不支持附件类型：${safeName || '未命名文件'}`)
      const encoded = String(item?.contentBase64 || '')
      if (!encoded) throw new Error(`附件「${safeName}」内容为空`)
      let buffer
      try { buffer = Buffer.from(encoded, 'base64') } catch { throw new Error(`附件「${safeName}」编码无效`) }
      if (!buffer.length) throw new Error(`附件「${safeName}」内容为空`)
      if (buffer.length > TODO_ATTACHMENT_MAX_BYTES) throw new Error(`附件「${safeName}」不能超过 20MB`)
      const storedPath = path.join(todoAttachmentDirectory, `${crypto.randomUUID()}${extension}`)
      fs.writeFileSync(storedPath, buffer)
      saved.push({ id: crypto.randomUUID(), name: safeName, path: storedPath, mimeType: String(item?.mimeType || 'application/octet-stream').slice(0, 200), size: buffer.length })
    })
    return saved
  } catch (error) {
    cleanupTodoAttachmentFiles(saved)
    throw error
  }
}

const resolveCommunicationEmployee = (targetId) => {
  const direct = getEmployeeUserById(targetId)
  if (direct) return direct
  const device = getDeviceById(targetId)
  const presence = device ? getDevicePresence(device.id) : null
  return presence?.userId ? getEmployeeUserById(presence.userId) : null
}
const requireActivityDataView = createMenuGuard((user) => userHasMenu(user, 'home', '时间画像') || userHasMenu(user, 'home', '终端画像') || userHasMenu(user, 'behavior', '工作效率'))
const requireNetworkAuditWorkspace = createMenuGuard((user) => userHasMenu(user, 'network-audit', '浏览网站') || userHasMenu(user, 'network-audit', '网络访问') || userHasMenu(user, 'network-audit', '网络搜索') || userHasMenu(user, 'network-audit', '电子邮件') || userHasMenu(user, 'network-audit', '上传下载') || userHasMenu(user, 'network-audit', 'AI调用程序') || userHasMenu(user, 'network-audit', 'AI文件操作') || userHasMenu(user, 'network-audit', '豆包') || userHasMenu(user, 'network-audit', '千问') || userHasMenu(user, 'network-audit', 'Deepseek') || userHasMenu(user, 'network-audit', '元宝') || userHasMenu(user, 'network-audit', 'Mimo') || userHasMenu(user, 'network-audit', '钉钉') || userHasMenu(user, 'network-audit', '飞书'))

const departmentScopeCache = new Map()
const DEPARTMENT_SCOPE_CACHE_TTL_MS = 30 * 1000
const departmentScopeCacheKey = (user) => [
  String(user?.id || ''),
  String(user?.role || ''),
  user?.allDepartments === false ? 'limited' : 'all',
  JSON.stringify(Array.isArray(user?.managedDepartments) ? user.managedDepartments : []),
  JSON.stringify(Array.isArray(user?.managedEmployees) ? user.managedEmployees : []),
  JSON.stringify(Array.isArray(user?.managedDevices) ? user.managedDevices : []),
].join('|')
const getDepartmentScope = (user) => {
  const cacheKey = user ? departmentScopeCacheKey(user) : ''
  const cached = cacheKey ? departmentScopeCache.get(cacheKey) : null
  if (cached && cached.expiresAt > Date.now()) return cached.scope
  if (cached) departmentScopeCache.delete(cacheKey)
  const rememberScope = (scope) => {
    if (cacheKey) departmentScopeCache.set(cacheKey, { scope, expiresAt: Date.now() + DEPARTMENT_SCOPE_CACHE_TTL_MS })
    return scope
  }
  if (!user || user.role === 'super_admin' || user.allDepartments !== false) {
    return rememberScope({ all: true, managed: null, visible: null, managedUsers: null, managedDevices: null })
  }
  const departments = listDepartments()
  const managed = new Set()
  const roots = Array.isArray(user.managedDepartments) ? user.managedDepartments.map(String).filter(Boolean) : []
  if (roots.includes('company')) return rememberScope({ all: true, managed: null, visible: null, managedUsers: null, managedDevices: null })
  const addDescendants = (id) => {
    if (!id || managed.has(id)) return
    managed.add(id)
    departments.filter((department) => department.parentId === id).forEach((department) => addDescendants(department.id))
  }
  roots.forEach(addDescendants)
  const visible = new Set(managed)
  const byId = new Map(departments.map((department) => [department.id, department]))
  managed.forEach((id) => {
    let current = byId.get(id)?.parentId
    while (current && !visible.has(current)) {
      visible.add(current)
      current = byId.get(current)?.parentId
    }
  })
  const employeeIds = Array.isArray(user.managedEmployees) ? user.managedEmployees.map(String).filter(Boolean) : []
  const deviceIds = Array.isArray(user.managedDevices) ? user.managedDevices.map(String).filter(Boolean) : []
  const managedUsers = new Set(listEmployeeUsers().filter((employee) => employeeIds.includes(employee.id)).map((employee) => employee.id))
  const managedDevices = new Set(listDevices().filter((device) => deviceIds.includes(device.id)).map((device) => device.id))
  const presenceByUser = new Map()
  db.prepare('SELECT device_id, user_id FROM device_presence').all().forEach((row) => {
    if (!presenceByUser.has(row.user_id)) presenceByUser.set(row.user_id, new Set())
    presenceByUser.get(row.user_id).add(row.device_id)
  })
  managedUsers.forEach((userId) => {
    const employee = getEmployeeUserById(userId)
    if (employee?.departmentId) {
      let current = employee.departmentId
      while (current && !visible.has(current)) {
        visible.add(current)
        current = byId.get(current)?.parentId
      }
    }
    presenceByUser.get(userId)?.forEach((deviceId) => managedDevices.add(deviceId))
  })
  managedDevices.forEach((deviceId) => {
    const device = getDeviceById(deviceId)
    if (!device?.departmentId) return
    let current = device.departmentId
    while (current && !visible.has(current)) {
      visible.add(current)
      current = byId.get(current)?.parentId
    }
  })
  return rememberScope({ all: false, managed, visible, managedUsers, managedDevices })
}

const canManageDepartment = (user, departmentId) => {
  const scope = getDepartmentScope(user)
  if (scope.all) return true
  return Boolean(departmentId && scope.managed.has(String(departmentId)))
}

const canViewDepartment = (user, departmentId) => {
  const scope = getDepartmentScope(user)
  if (scope.all) return true
  return Boolean(departmentId && scope.visible.has(String(departmentId)))
}

const canManageDevice = (user, device) => {
  const scope = getDepartmentScope(user)
  if (scope.all) return true
  if (device?.id && scope.managedDevices?.has(String(device.id))) return true
  return canManageDepartment(user, device?.departmentId)
}

const canManageEmployeeUser = (user, employee) => {
  const scope = getDepartmentScope(user)
  if (scope.all) return true
  if (employee?.id && scope.managedUsers?.has(String(employee.id))) return true
  return canManageDepartment(user, employee?.departmentId)
}

const filterOrganizationTreeForUser = (tree, user) => {
  const scope = getDepartmentScope(user)
  if (scope.all) return tree
  const filterNode = (node) => {
    if (node.kind === 'company') {
      const children = (node.children || []).map(filterNode).filter(Boolean)
      return { ...node, children, count: undefined }
    }
    if (node.kind === 'department') {
      if (!scope.visible.has(node.id)) return null
      const children = (node.children || []).map(filterNode).filter(Boolean)
      return { ...node, children }
    }
    if (node.kind === 'account') {
      const included = scope.managedUsers.has(node.id) || scope.managedDevices.has(node.currentDeviceId) || canManageDepartment(user, node.parentId)
      return included ? node : null
    }
    if (node.kind === 'employee' || node.kind === 'device') {
      const included = scope.managedDevices.has(node.id) || canManageDepartment(user, node.parentId)
      return included ? node : null
    }
    return node
  }
  return tree.map(filterNode).filter(Boolean)
}

const requireScopedDevice = (request, response, next) => {
  const device = getDeviceById(request.params.deviceId || request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  if (!canManageDevice(request.auth?.user, device)) {
    return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该电脑不在当前管理员管辖范围内')
  }
  request.scopedDevice = device
  next()
}

const requireDeviceDetailAccess = (request, response, next) => {
  const user = request.auth?.user
  const device = getDeviceById(request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  if (user?.role === 'employee') {
    const presence = getDevicePresence(device.id)
    if (!presence || presence.userId !== user.id || !presence.active) {
      return errorResponse(response, 403, 'DEVICE_ACCESS_DENIED', '当前账号未使用这台电脑')
    }
    return next()
  }
  if (!['super_admin', 'admin'].includes(user?.role) || !userHasMenu(user, 'home', '基本信息')) {
    return errorResponse(response, 403, 'MENU_PERMISSION_DENIED', '当前账号未被授权访问该功能')
  }
  if (!canManageDevice(user, device)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该电脑不在当前管理员管辖范围内')
  next()
}

app.get('/api/health', (request, response) => {
  response.json({
    data: {
      status: 'ok',
      service: 'anqishen-admin-api',
      version: '1.0.0',
      time: new Date().toISOString(),
    },
  })
})

app.get('/api/auth/captcha', (request, response) => {
  response.json({ data: createCaptchaChallenge() })
})

app.get('/api/public/system-config', (request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  response.json({ data: getPublicSystemConfig() })
})

app.post('/api/auth/login', (request, response) => {
  const username = String(request.body?.username || '').trim().toLowerCase()
  const password = String(request.body?.password || '')
  const remember = Boolean(request.body?.remember)
  const ip = request.ip
  const userAgent = request.headers['user-agent'] || null
  if (!username || !password) {
    return errorResponse(response, 400, 'VALIDATION_ERROR', '请输入账号和密码')
  }
  const key = attemptKey(request, username)
  if (isLocked(key)) {
    recordLoginAudit({ username, success: false, reason: 'RATE_LIMITED', ip, userAgent })
    return errorResponse(response, 429, 'TOO_MANY_ATTEMPTS', '登录失败次数过多，请 5 分钟后再试')
  }
  const failures = loginAttempts.get(key)?.failures || 0
  if (failures >= 3) {
    const captchaId = String(request.body?.captchaId || '')
    const captchaAnswer = request.body?.captchaAnswer
    if (!captchaId || captchaAnswer === undefined || captchaAnswer === '') {
      recordLoginAudit({ username, success: false, reason: 'CAPTCHA_REQUIRED', ip, userAgent })
      return errorResponse(response, 400, 'CAPTCHA_REQUIRED', '请输入验证码后继续登录')
    }
    if (!verifyCaptchaChallenge(captchaId, captchaAnswer)) {
      recordLoginAudit({ username, success: false, reason: 'CAPTCHA_INVALID', ip, userAgent })
      return errorResponse(response, 400, 'CAPTCHA_INVALID', '验证码错误或已过期，请重新输入')
    }
  }
  const user = findUserByUsername(username)
  if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
    recordFailure(key)
    recordLoginAudit({ username, success: false, reason: 'INVALID_CREDENTIALS', ip, userAgent })
    return errorResponse(response, 401, 'INVALID_CREDENTIALS', '账号或密码错误，请检查后重试')
  }
  const policy = getSecurityPolicy()
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    recordLoginAudit({ username, success: false, reason: 'ACCOUNT_LOCKED', ip, userAgent })
    return errorResponse(response, 423, 'ACCOUNT_LOCKED', '账号已被锁定，请联系管理员或稍后再试')
  }
  if (user.valid_until && new Date(`${user.valid_until}T23:59:59`).getTime() < Date.now()) {
    recordLoginAudit({ username, success: false, reason: 'ACCOUNT_EXPIRED', ip, userAgent })
    return errorResponse(response, 403, 'ACCOUNT_EXPIRED', '账号已超过有效期')
  }
  if (policy.allowlistEnabled) {
    const allowed = policy.allowedIps.split(/[\s,;]+/).filter(Boolean)
    if (allowed.length && !allowed.includes(ip)) {
      recordLoginAudit({ username, success: false, reason: 'IP_NOT_ALLOWED', ip, userAgent })
      return errorResponse(response, 403, 'IP_NOT_ALLOWED', '当前 IP 地址不允许登录')
    }
  }
  if (policy.blockBrowserLogin && request.headers['x-client-mode'] !== 'desktop') {
    recordLoginAudit({ username, success: false, reason: 'BROWSER_LOGIN_BLOCKED', ip, userAgent })
    return errorResponse(response, 403, 'BROWSER_LOGIN_BLOCKED', '该账号禁止直接从网页端登录')
  }
  const passwordExpired = policy.passwordExpiryDays > 0 && user.password_changed_at
    && Date.now() - new Date(user.password_changed_at).getTime() > policy.passwordExpiryDays * 86400000
  const passwordChangeRequired = Boolean(user.must_change_password || passwordExpired)
  loginAttempts.delete(key)
  deleteExpiredSessions()
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString()
  createSessionRecord({ id: crypto.randomUUID(), userId: user.id, tokenHash: hashToken(token), remember, expiresAt })
  recordLoginAudit({ username, success: true, ip, userAgent })
  recordOperation({ userId: user.id, action: 'LOGIN', targetType: 'user', targetId: user.id, detail: { ip, remember } })
  response.setHeader('Set-Cookie', createSessionCookie(token, remember, isSecureRequest(request)))
  response.json({ data: { user: publicUser(user), expiresAt, remember, passwordChangeRequired } })
})

function requireAgentAuth(request, response, next) {
  const authorization = String(request.headers.authorization || '')
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  const deviceId = String(request.body?.deviceId || request.query?.deviceId || '')
  if (!token || !deviceId) return errorResponse(response, 401, 'AGENT_UNAUTHORIZED', '缺少 Agent 凭证')
  const device = findAgentDevice(deviceId, hashToken(token))
  if (!device) return errorResponse(response, 401, 'AGENT_UNAUTHORIZED', 'Agent 凭证无效')
  request.agentDevice = device
  next()
}

app.get('/api/auth/me', requireAuth, (request, response) => {
  const policy = getSecurityPolicy()
  const rawUser = db.prepare('SELECT * FROM users WHERE id = ?').get(request.auth.user.id)
  const passwordExpired = policy.passwordExpiryDays > 0 && rawUser?.password_changed_at
    && Date.now() - new Date(rawUser.password_changed_at).getTime() > policy.passwordExpiryDays * 86400000
  response.json({
    data: {
      user: request.auth.user,
      expiresAt: request.auth.session.expires_at,
      passwordChangeRequired: Boolean(rawUser?.must_change_password || passwordExpired),
    },
  })
})

app.post('/api/auth/change-password', requireAuth, (request, response) => {
  const oldPassword = String(request.body?.oldPassword || '')
  const newPassword = String(request.body?.newPassword || '')
  const rawUser = db.prepare('SELECT * FROM users WHERE id = ?').get(request.auth.user.id)
  if (!rawUser || !verifyPassword(oldPassword, rawUser.password_salt, rawUser.password_hash)) {
    return errorResponse(response, 400, 'INVALID_PASSWORD', '当前密码不正确')
  }
  const complexityError = validatePasswordComplexity(newPassword)
  if (complexityError) return errorResponse(response, 400, 'WEAK_PASSWORD', complexityError)
  if (newPassword.length < 8) return errorResponse(response, 400, 'WEAK_PASSWORD', '新密码至少需要 8 个字符')
  changeUserPassword(rawUser.id, newPassword)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(rawUser.id)
  recordOperation({ userId: rawUser.id, action: 'CHANGE_PASSWORD', targetType: 'user', targetId: rawUser.id })
  response.setHeader('Set-Cookie', clearSessionCookie())
  response.json({ data: { changed: true, reloginRequired: true } })
})

app.post('/api/auth/logout', (request, response) => {
  const cookies = parseCookies(request.headers.cookie || '')
  if (cookies.aqs_session) deleteSessionByHash(hashToken(cookies.aqs_session))
  response.setHeader('Set-Cookie', clearSessionCookie())
  response.json({ data: { loggedOut: true } })
})

app.post('/api/agent/register', (request, response) => {
  const enrollmentToken = String(request.body?.enrollmentToken || '').trim()
  const hostname = String(request.body?.hostname || '').trim()
  if (!enrollmentToken || !hostname) return errorResponse(response, 400, 'VALIDATION_ERROR', '缺少注册令牌或主机名')
  const enrollment = findAgentEnrollmentByHash(hashToken(enrollmentToken))
  if (!enrollment || enrollment.used_at || enrollment.revoked_at) return errorResponse(response, 401, 'INVALID_ENROLLMENT', enrollment?.revoked_at ? '注册令牌已被吊销' : '注册令牌无效或已被使用')
  if (new Date(enrollment.expires_at).getTime() <= Date.now()) return errorResponse(response, 410, 'ENROLLMENT_EXPIRED', '注册令牌已过期')
  const licenseCheck = assertAgentLicenseAvailable()
  if (!licenseCheck.allowed) return errorResponse(response, 403, licenseCheck.code, licenseCheck.message)
  const department = getDepartmentById(enrollment.department_id)
  if (!department) return errorResponse(response, 404, 'DEPARTMENT_NOT_FOUND', '注册部门不存在')
  const agentToken = createSessionToken()
  const device = registerAgentDevice({
    departmentId: enrollment.department_id,
    enrollmentId: enrollment.id,
    deviceKey: String(request.body?.deviceKey || crypto.randomUUID()),
    hostname,
    ip: request.body?.ip || request.ip,
    mac: request.body?.mac || null,
    os: request.body?.os || null,
    agentVersion: request.body?.agentVersion || '0.1.0',
    lastBootAt: request.body?.lastBootAt || null,
    agentTokenHash: hashToken(agentToken),
  })
  consumeAgentEnrollment(enrollment.id)
  recordOperation({ userId: enrollment.created_by, action: 'AGENT_REGISTER', targetType: 'device', targetId: device.id, detail: { hostname, departmentId: enrollment.department_id } })
  response.status(201).json({
    data: {
      deviceId: device.id,
      agentToken,
      heartbeatIntervalSeconds: 30,
      serverTime: new Date().toISOString(),
    },
  })
})

app.get('/api/lan-installation/packages/:platform/download', (request, response, next) => {
  const enrollmentToken = String(request.query?.token || '').trim()
  if (!enrollmentToken) return next()
  const packageInfo = getLatestLanPackage(String(request.params.platform || ''))
  if (!packageInfo) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包不存在')
  const enrollment = findAgentEnrollmentByHash(hashToken(enrollmentToken))
  if (!enrollment || enrollment.used_at || enrollment.revoked_at) return errorResponse(response, 403, 'ENROLLMENT_INVALID', enrollment?.revoked_at ? '安装令牌已被吊销' : '安装令牌无效或已被使用')
  if (new Date(enrollment.expires_at).getTime() <= Date.now()) return errorResponse(response, 410, 'ENROLLMENT_EXPIRED', '安装令牌已过期')
  response.download(packageInfo.path, packageInfo.filename)
})

app.get('/api/agent/update-package', requireAgentAuth, (request, response) => {
  const info = latestAgentPackageInfo()
  if (!info) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包尚未生成')
  response.download(info.path, info.filename)
})

app.get('/api/agent/file-distributions/:id', requireAgentAuth, (request, response) => {
  const distribution = getFileDistributionById(request.params.id)
  if (!distribution) return errorResponse(response, 404, 'FILE_DISTRIBUTION_NOT_FOUND', '分发记录不存在')
  const assigned = distribution.deviceRecipients.some((recipient) => recipient.deviceId === request.agentDevice.id)
  if (!assigned) return errorResponse(response, 403, 'FILE_DISTRIBUTION_DENIED', '该文件未分配给当前电脑')
  if (!fs.existsSync(distribution.storedPath)) return errorResponse(response, 404, 'FILE_NOT_FOUND', '分发文件已丢失')
  response.download(distribution.storedPath, distribution.fileName)
})

app.post('/api/agent/token/rotate', requireAgentAuth, (request, response) => {
  const nextToken = createSessionToken()
  rotateAgentToken(request.agentDevice.id, hashToken(nextToken))
  recordOperation({ userId: null, action: 'ROTATE_AGENT_TOKEN', targetType: 'device', targetId: request.agentDevice.id })
  response.json({ data: { agentToken: nextToken, rotatedAt: new Date().toISOString() } })
})

app.post('/api/agent/heartbeat', requireAgentAuth, (request, response) => {
  const presence = getDevicePresence(request.agentDevice.id)
  const employeeUnavailable = Boolean(presence && (!presence.active || presence.onBreak)) || !isWithinWorkHours()
  if (!employeeUnavailable) recordHeartbeatHistory(request.agentDevice.id, request.body || {})
  const device = updateAgentHeartbeat(request.agentDevice.id, request.body || {})
  response.json({
    data: {
      accepted: true,
      deviceId: device.id,
      nextHeartbeatSeconds: 30,
      serverTime: new Date().toISOString(),
    },
  })
})

app.post('/api/agent/inventory', requireAgentAuth, (request, response) => {
  const device = updateAgentInventory(request.agentDevice.id, request.body || {})
  response.json({
    data: {
      accepted: true,
      deviceId: device.id,
      softwareCount: Array.isArray(request.body?.software) ? request.body.software.length : 0,
      serverTime: new Date().toISOString(),
    },
  })
})

app.post('/api/agent/activity', requireAgentAuth, (request, response) => {
  if (!isWithinWorkHours()) {
    return response.status(202).json({ data: { accepted: false, reason: 'OUTSIDE_WORK_HOURS', message: '非工作时段，停止记录新的时间画像数据' } })
  }
  const presence = getDevicePresence(request.agentDevice.id)
  if (presence && (!presence.active || presence.onBreak)) {
    return response.status(202).json({
      data: {
        accepted: false,
        reason: presence.onBreak ? 'EMPLOYEE_ON_BREAK' : 'EMPLOYEE_LOGGED_OUT',
        message: presence.onBreak ? '员工正在休息，停止记录新的时间画像数据' : '员工已退出登录，停止记录新的时间画像数据',
      },
    })
  }
  const activity = recordActivityEvent(request.agentDevice.id, request.body || {})
  response.status(201).json({ data: { accepted: true, activity } })
})

app.post('/api/agent/policy-events', requireAgentAuth, (request, response) => {
  const events = Array.isArray(request.body?.events) ? request.body.events.slice(0, 50) : []
  const allowedRuleTypes = new Set(['usb', 'app', 'website', 'print', 'file'])
  const allowedEventTypes = new Set(['inserted', 'removed', 'applied', 'failed', 'blocked', 'readonly', 'detected'])
  const recorded = []
  events.forEach((event) => {
    const ruleType = String(event?.ruleType || '').trim()
    const eventType = String(event?.eventType || '').trim()
    if (!allowedRuleTypes.has(ruleType) || !allowedEventTypes.has(eventType)) return
    const policyId = event?.policyId && getPolicyById(String(event.policyId)) ? String(event.policyId) : null
    recorded.push(recordPolicyEvent({
      deviceId: request.agentDevice.id,
      policyId,
      ruleType,
      eventType,
      action: event?.action ? String(event.action).slice(0, 50) : null,
      target: event?.target ? String(event.target).slice(0, 500) : null,
      detail: event?.detail && typeof event.detail === 'object' ? event.detail : {},
    }))
  })
  response.status(201).json({ data: { accepted: recorded.length, events: recorded } })
})

app.post('/api/agent/commands/next', requireAgentAuth, (request, response) => {
  const command = claimNextAgentCommand(request.agentDevice.id)
  response.json({ data: { command } })
})

app.post('/api/agent/commands/:id/result', requireAgentAuth, (request, response) => {
  const command = getAgentCommandById(request.params.id)
  if (!command || command.deviceId !== request.agentDevice.id) {
    return errorResponse(response, 404, 'COMMAND_NOT_FOUND', '指令不存在')
  }
  if (['succeeded', 'failed'].includes(command.status)) return response.json({ data: command })
  if (command.status !== 'delivered') {
    return errorResponse(response, 409, 'COMMAND_NOT_DELIVERED', '指令尚未发送到客户端或已过期')
  }
  const resultStatus = request.body?.status === 'success' ? 'succeeded' : request.body?.status === 'failed' ? 'failed' : null
  if (!resultStatus) return errorResponse(response, 400, 'VALIDATION_ERROR', '指令结果状态不正确')
  const result = request.body?.result && typeof request.body.result === 'object' ? request.body.result : null
  const errorMessage = request.body?.errorMessage ? String(request.body.errorMessage).slice(0, 1000) : null
  const updated = completeAgentCommand(command.id, request.agentDevice.id, { status: resultStatus, result, errorMessage })
  if (resultStatus === 'succeeded' && command.type === 'screen-capture' && command.payload?.recordingId) { try { recordScreenRecordingFrame(command.payload.recordingId, result || {}, request.agentDevice.id) } catch (error) { console.error('[screen-recording] save frame failed', error) } }
  if (command.type === 'policy-sync') markPolicySyncCompleted(command.id, resultStatus, errorMessage)
  if (command.type === 'notify') completeNotificationCommand(command.id, resultStatus)
  recordOperation({
    userId: null,
    action: resultStatus === 'succeeded' ? 'AGENT_COMMAND_SUCCEEDED' : 'AGENT_COMMAND_FAILED',
    targetType: 'device',
    targetId: request.agentDevice.id,
    detail: { commandId: command.id, type: command.type, errorMessage },
  })
  response.json({ data: updated })
})

// Public and Agent routes are registered above this boundary. Every business route below must keep an explicit role, permission, or menu guard.
app.use('/api', requireAuth)
app.use('/api', (request, response, next) => {
  refreshAgentOnlineStatuses()
  next()
})

app.post('/api/agent-enrollments', requirePermission('agent:manage'), requireAgentWorkspace, (request, response) => {
  const departmentId = String(request.body?.departmentId || '')
  if (!departmentId || !getDepartmentById(departmentId) || departmentId === 'company') {
    return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效的部门')
  }
  if (!canManageDepartment(request.auth.user, departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '目标部门不在当前管理员管辖范围内')
  const expiresInMinutes = Math.min(Math.max(Number(request.body?.expiresInMinutes || 60), 5), 24 * 60)
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString()
  const enrollment = createAgentEnrollment({ departmentId, createdBy: request.auth.user.id, tokenHash: hashToken(token), expiresAt })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_AGENT_ENROLLMENT', targetType: 'department', targetId: departmentId, detail: { enrollmentId: enrollment.id } })
  response.status(201).json({
    data: {
      enrollmentId: enrollment.id,
      enrollmentToken: token,
      expiresAt,
      serverUrl: process.env.AGENT_SERVER_URL || 'http://127.0.0.1:8787',
    },
  })
})

app.post('/api/portal/device-enrollment', requireRole('employee'), (request, response) => {
  const employee = request.auth.user
  const departmentId = String(employee?.departmentId || '')
  if (!departmentId || !getDepartmentById(departmentId) || departmentId === 'company') return errorResponse(response, 400, 'EMPLOYEE_DEPARTMENT_REQUIRED', '当前员工账号还没有分配岗位，请联系管理员')
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
  const enrollment = createAgentEnrollment({ departmentId, createdBy: employee.id, tokenHash: hashToken(token), expiresAt })
  recordOperation({ userId: employee.id, action: 'CREATE_SELF_AGENT_ENROLLMENT', targetType: 'user', targetId: employee.id, detail: { enrollmentId: enrollment.id, departmentId } })
  const requestHost = request.get('host')
  const serverUrl = process.env.AGENT_SERVER_URL || `${request.protocol}://${requestHost}`
  response.status(201).json({ data: { enrollmentId: enrollment.id, token, expiresAt, serverUrl } })
})

app.get('/api/agent-package', requirePermission('agent:manage'), requireAgentWorkspace, (request, response) => {
  const packagePath = latestAgentPackage()
  if (!packagePath) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包尚未生成')
  response.download(packagePath, path.basename(packagePath))
})

app.get('/api/lan-installation', requirePermission('agent:manage'), requireAgentWorkspace, requireMenu('system', '局域网安装'), (request, response) => {
  const departments = listDepartments().filter((department) => canManageDepartment(request.auth.user, department.id)).map((department) => ({ id: department.id, name: department.name, parentId: department.parentId }))
  const enrollments = listAgentEnrollments().filter((enrollment) => canManageDepartment(request.auth.user, enrollment.departmentId)).slice(0, 30).map((enrollment) => ({
    id: enrollment.id,
    departmentId: enrollment.departmentId,
    departmentName: enrollment.departmentName || '未分组',
    status: enrollment.status,
    expiresAt: enrollment.expiresAt,
    usedAt: enrollment.usedAt || null,
    revokedAt: enrollment.revokedAt || null,
    createdAt: enrollment.createdAt,
  }))
  response.json({ data: { packages: listLanPackages(), departments, enrollments, serverAddresses: getLanServerAddresses(request), license: getSystemLicense() } })
})

app.post('/api/lan-installation', requirePermission('agent:manage'), requireAgentWorkspace, requireMenu('system', '局域网安装'), (request, response) => {
  const platform = String(request.body?.platform || '')
  const packageInfo = getLatestLanPackage(platform)
  if (!packageInfo) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', '所选平台的 Agent 安装包尚未生成')
  const departmentId = String(request.body?.departmentId || '')
  if (!departmentId || departmentId === 'company' || !getDepartmentById(departmentId)) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效的部门')
  if (!canManageDepartment(request.auth.user, departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '目标部门不在当前管理员管辖范围内')
  let serverUrl
  try {
    const parsed = new URL(String(request.body?.serverUrl || ''))
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid')
    serverUrl = parsed.origin
  } catch {
    return errorResponse(response, 400, 'VALIDATION_ERROR', '管理端地址必须是有效的 HTTP 或 HTTPS 地址')
  }
  const licenseCheck = assertAgentLicenseAvailable()
  if (!licenseCheck.allowed) return errorResponse(response, 409, licenseCheck.code, licenseCheck.message)
  const expiresInMinutes = Math.min(Math.max(Number(request.body?.expiresInMinutes || 60), 5), 1440)
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString()
  const enrollment = createAgentEnrollment({ departmentId, createdBy: request.auth.user.id, tokenHash: hashToken(token), expiresAt })
  const script = createLanInstallationScript({ platform, serverUrl, token, packageInfo, request })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_LAN_INSTALLATION', targetType: 'department', targetId: departmentId, detail: { enrollmentId: enrollment.id, platform, serverUrl, expiresInMinutes } })
  response.status(201).json({ data: { enrollmentId: enrollment.id, enrollmentToken: token, expiresAt, serverUrl, platform, package: { version: packageInfo.version, filename: packageInfo.filename, size: packageInfo.size, sha256: packageInfo.sha256 }, script } })
})

app.get('/api/lan-installation/packages/:platform/download', requirePermission('agent:manage'), requireAgentWorkspace, requireMenu('system', '局域网安装'), (request, response) => {
  const packageInfo = getLatestLanPackage(String(request.params.platform || ''))
  if (!packageInfo) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包不存在')
  response.download(packageInfo.path, packageInfo.filename)
})

app.get('/api/agent-management', requirePermission('agent:manage'), requireAgentWorkspace, (request, response) => {
  const packageInfo = latestAgentPackageInfo()
  const agents = listManagedAgents().filter((agent) => canManageDevice(request.auth.user, { id: agent.id, departmentId: agent.departmentId })).map((agent) => ({ ...agent, websocketConnected: agentSockets.has(agent.id) }))
  const enrollments = listAgentEnrollments().filter((enrollment) => canManageDepartment(request.auth.user, enrollment.departmentId))
  const commands = listManagedAgentCommands({ limit: 200 }).filter((command) => canManageDevice(request.auth.user, getDeviceById(command.deviceId)))
  response.json({
    data: {
      agents,
      enrollments,
      latestPackage: packageInfo ? { version: packageInfo.version, sha256: packageInfo.sha256, filename: packageInfo.filename, size: packageInfo.size } : null,
      commands,
      stats: {
        totalAgents: agents.length,
        websocketAgents: agents.filter((agent) => agent.websocketConnected).length,
        onlineAgents: agents.filter((agent) => agent.state === 'online').length,
        offlineAgents: agents.filter((agent) => agent.state === 'offline').length,
        revokedAgents: agents.filter((agent) => agent.state === 'revoked').length,
        pendingEnrollments: enrollments.filter((enrollment) => enrollment.status === 'pending').length,
        totalCommands: commands.length,
        succeededCommands: commands.filter((command) => command.status === 'succeeded').length,
        failedCommands: commands.filter((command) => ['failed', 'expired'].includes(command.status)).length,
        pendingCommands: commands.filter((command) => ['pending', 'delivered'].includes(command.status)).length,
      },
    },
    meta: { updatedAt: new Date().toISOString() },
  })
})

app.post('/api/agent-management/devices/:id/upgrade', requirePermission('agent:manage'), requireAgentWorkspace, requireScopedDevice, (request, response) => {
  const info = latestAgentPackageInfo()
  if (!info) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包尚未生成')
  const device = request.scopedDevice
  const command = createAgentCommand({
    deviceId: device.id,
    type: 'agent-upgrade',
    payload: { version: info.version, sha256: info.sha256, packageUrl: '/api/agent/update-package' },
    createdBy: request.auth.user.id,
    expiresAt: new Date(Date.now() + agentCommandTtlMs('agent-upgrade')).toISOString(),
  })
  const pushed = notifyAgent(device.id, { type: 'command', commandId: command.id, commandType: 'agent-upgrade' })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_AGENT_UPGRADE_COMMAND', targetType: 'device', targetId: device.id, detail: { commandId: command.id, version: info.version } })
  response.status(201).json({ data: command, meta: { pushed, version: info.version } })
})

const normalizeAgentVersion = (value) => String(value || '').trim().replace(/^v/i, '').replace(/-(?:go|windows|amd64|darwin|linux)(?:[.-].*)?$/i, '')

const buildSystemUpgradeSnapshot = (user) => {
  const packageInfo = latestAgentPackageInfo()
  const latestVersion = packageInfo?.version || null
  const normalizedLatestVersion = normalizeAgentVersion(latestVersion)
  const agents = listManagedAgents().filter((agent) => canManageDevice(user, { id: agent.id, departmentId: agent.departmentId }))
  const upgradeCommands = listManagedAgentCommands({ limit: 300, type: 'agent-upgrade' })
    .filter((command) => canManageDevice(user, getDeviceById(command.deviceId)))
  const activeByDevice = new Map()
  upgradeCommands.forEach((command) => {
    if (!activeByDevice.has(command.deviceId) && ['pending', 'delivered'].includes(command.status)) activeByDevice.set(command.deviceId, command)
  })
  const devices = agents.map((agent) => {
    const active = activeByDevice.get(agent.id)
    const versionState = !agent.agentVersion ? 'unknown' : normalizedLatestVersion && normalizeAgentVersion(agent.agentVersion) === normalizedLatestVersion ? 'current' : 'outdated'
    return {
      ...agent,
      versionState,
      upgradeState: active?.status || 'idle',
      upgradeCommandId: active?.id || null,
      targetVersion: active?.payload?.version || latestVersion,
      websocketConnected: agentSockets.has(agent.id),
    }
  })
  const versionCounts = devices.reduce((counts, device) => {
    const key = device.agentVersion || '未上报'
    counts[key] = (counts[key] || 0) + 1
    return counts
  }, {})
  return {
    packageInfo,
    latestVersion,
    consoleVersion: consolePackageVersion,
    devices,
    commands: upgradeCommands,
    versionCounts,
    stats: {
      total: devices.length,
      current: devices.filter((device) => device.versionState === 'current').length,
      outdated: devices.filter((device) => device.versionState === 'outdated').length,
      unknown: devices.filter((device) => device.versionState === 'unknown').length,
      online: devices.filter((device) => device.state === 'online').length,
      offline: devices.filter((device) => device.state === 'offline').length,
      upgrading: devices.filter((device) => ['pending', 'delivered'].includes(device.upgradeState)).length,
      succeeded: upgradeCommands.filter((command) => command.status === 'succeeded').length,
      failed: upgradeCommands.filter((command) => ['failed', 'expired'].includes(command.status)).length,
    },
  }
}

app.get('/api/system-upgrade', requirePermission('agent:manage'), requireAgentWorkspace, requireMenu('system', '系统升级'), (request, response) => {
  const snapshot = buildSystemUpgradeSnapshot(request.auth.user)
  response.json({
    data: {
      consoleVersion: snapshot.consoleVersion,
      latestPackage: snapshot.packageInfo ? {
        version: snapshot.packageInfo.version,
        filename: snapshot.packageInfo.filename,
        sha256: snapshot.packageInfo.sha256,
        size: snapshot.packageInfo.size,
        updatedAt: fs.statSync(snapshot.packageInfo.path).mtime.toISOString(),
      } : null,
      devices: snapshot.devices,
      commands: snapshot.commands,
      versionCounts: snapshot.versionCounts,
      stats: snapshot.stats,
    },
    meta: { updatedAt: new Date().toISOString() },
  })
})

app.post('/api/system-upgrade/agents', requirePermission('agent:manage'), requireAgentWorkspace, requireMenu('system', '系统升级'), (request, response) => {
  const packageInfo = latestAgentPackageInfo()
  if (!packageInfo) return errorResponse(response, 404, 'AGENT_PACKAGE_NOT_FOUND', 'Agent 安装包尚未生成')
  const deviceIds = [...new Set((Array.isArray(request.body?.deviceIds) ? request.body.deviceIds : []).map(String).filter(Boolean))].slice(0, 100)
  if (!deviceIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择需要升级的终端')
  const devices = deviceIds.map((id) => getDeviceById(id))
  if (devices.some((device) => !device || !canManageDevice(request.auth.user, device))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '升级列表包含无效或管辖范围外的终端')
  if (devices.some((device) => device.agentRevokedAt)) return errorResponse(response, 409, 'AGENT_REVOKED', '已吊销的 Agent 不能升级')
  const commands = []
  let pushed = 0
  devices.forEach((device) => {
    const command = createAgentCommand({
      deviceId: device.id,
      type: 'agent-upgrade',
      payload: { version: packageInfo.version, sha256: packageInfo.sha256, packageUrl: '/api/agent/update-package' },
      createdBy: request.auth.user.id,
      expiresAt: new Date(Date.now() + agentCommandTtlMs('agent-upgrade')).toISOString(),
    })
    pushed += notifyAgent(device.id, { type: 'command', commandId: command.id, commandType: 'agent-upgrade' })
    commands.push(command)
  })
  recordOperation({ userId: request.auth.user.id, action: 'BATCH_AGENT_UPGRADE', targetType: 'agent', targetId: 'batch', detail: { version: packageInfo.version, deviceIds, commandIds: commands.map((command) => command.id), pushed } })
  response.status(201).json({ data: { commands, count: commands.length }, meta: { pushed, version: packageInfo.version } })
})

app.post('/api/agent-management/devices/:id/rotate-token', requirePermission('agent:manage'), requireAgentWorkspace, requireScopedDevice, (request, response) => {
  const command = createAgentCommand({
    deviceId: request.scopedDevice.id,
    type: 'rotate-token',
    payload: {},
    createdBy: request.auth.user.id,
    expiresAt: new Date(Date.now() + agentCommandTtlMs('rotate-token')).toISOString(),
  })
  const pushed = notifyAgent(request.scopedDevice.id, { type: 'command', commandId: command.id, commandType: 'rotate-token' })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_AGENT_TOKEN_ROTATION', targetType: 'device', targetId: request.scopedDevice.id, detail: { commandId: command.id } })
  response.status(201).json({ data: command, meta: { pushed } })
})

app.post('/api/agent-management/enrollments/:id/revoke', requirePermission('agent:manage'), requireAgentWorkspace, (request, response) => {
  const enrollment = getAgentEnrollmentById(request.params.id)
  if (!enrollment) return errorResponse(response, 404, 'ENROLLMENT_NOT_FOUND', '接入令牌不存在')
  if (!canManageDepartment(request.auth.user, enrollment.departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该接入令牌不在当前管理员管辖范围内')
  if (enrollment.usedAt) return errorResponse(response, 409, 'ENROLLMENT_ALREADY_USED', '该令牌已经被使用，不能吊销')
  if (!enrollment.revokedAt) {
    const reason = String(request.body?.reason || '管理员手动吊销').trim().slice(0, 200)
    const result = revokeAgentEnrollment(enrollment.id, { revokedBy: request.auth.user.id, reason })
    if (!result.updated) return errorResponse(response, 409, 'ENROLLMENT_REVOKE_FAILED', '接入令牌状态已变化，请刷新后重试')
    recordOperation({
      userId: request.auth.user.id,
      action: 'REVOKE_AGENT_ENROLLMENT',
      targetType: 'agent_enrollment',
      targetId: enrollment.id,
      detail: { departmentId: enrollment.departmentId, reason },
    })
  }
  response.json({ data: getAgentEnrollmentById(enrollment.id) })
})

app.post('/api/agent-management/devices/:id/revoke', requirePermission('agent:manage'), requireAgentWorkspace, requireScopedDevice, (request, response) => {
  const reason = String(request.body?.reason || '管理员手动吊销 Agent').trim().slice(0, 200)
  const device = revokeAgentDevice(request.params.id, { reason })
  if (!device) return errorResponse(response, 404, 'AGENT_DEVICE_NOT_FOUND', 'Agent 终端不存在')
  closeAgentSockets(device.id)
  recordOperation({
    userId: request.auth.user.id,
    action: 'REVOKE_AGENT_DEVICE',
    targetType: 'device',
    targetId: device.id,
    detail: { name: device.name, reason },
  })
  const agent = listManagedAgents().find((item) => item.id === device.id) || null
  response.json({ data: agent })
})
const canManageFileDistribution = (user, distribution) => {
  if (getDepartmentScope(user).all) return true
  const userRecipients = distribution?.recipients || []
  const deviceRecipients = distribution?.deviceRecipients || []
  if (!userRecipients.length && !deviceRecipients.length) return false
  if (userRecipients.some((recipient) => !canManageEmployeeUser(user, getEmployeeUserById(recipient.userId)))) return false
  if (deviceRecipients.some((recipient) => !canManageDevice(user, getDeviceById(recipient.deviceId)))) return false
  return true
}

const canViewAuditItem = (user, item) => {
  if (getDepartmentScope(user).all) return true
  if (item.account && item.account === user.username) return true
  if (item.type === 'login') {
    const loginUser = db.prepare('SELECT id, department_id FROM users WHERE username = ?').get(item.account)
    return Boolean(loginUser && canManageEmployeeUser(user, { id: loginUser.id, departmentId: loginUser.department_id }))
  }
  if (item.targetType === 'department') return canViewDepartment(user, item.targetId)
  if (item.targetType === 'device') {
    if (item.targetId) return canManageDevice(user, getDeviceById(item.targetId))
    const detail = item.detail && typeof item.detail === 'object' ? item.detail : {}
    const ids = [...new Set([...(detail.ids || []), ...(detail.deviceIds || [])].map(String))]
    return ids.length > 0 && ids.every((id) => canManageDevice(user, getDeviceById(id)))
  }
  if (item.targetType === 'user') {
    const employee = getEmployeeUserById(item.targetId)
    return employee ? canManageEmployeeUser(user, employee) : item.targetId === user.id
  }
  if (item.targetType === 'file_distribution') return canManageFileDistribution(user, getFileDistributionById(item.targetId))
  if (item.targetType === 'agent_enrollment') return canManageDepartment(user, getAgentEnrollmentById(item.targetId)?.departmentId)
  return false
}

const canManagePolicy = (user, policy) => {
  if (!policy) return false
  if (getDepartmentScope(user).all) return true
  if ((policy.scopeDepartmentIds || []).some((id) => !canManageDepartment(user, id))) return false
  if ((policy.scopeEmployeeIds || []).some((id) => {
    const employee = getEmployeeUserById(id)
    const device = getDeviceById(id)
    return !(employee ? canManageEmployeeUser(user, employee) : canManageDevice(user, device))
  })) return false
  return true
}

const validatePolicyPayload = (request, payload) => {
  const name = String(payload?.name || '').trim()
  if (!name) return { error: '策略名称不能为空' }
  const scopeDepartmentIds = Array.isArray(payload.scopeDepartmentIds) ? payload.scopeDepartmentIds.map(String) : []
  const scopeEmployeeIds = Array.isArray(payload.scopeEmployeeIds) ? payload.scopeEmployeeIds.map(String) : []
  if (!scopeDepartmentIds.length && !scopeEmployeeIds.length) return { error: '请至少选择一个部门或员工' }
  if (scopeDepartmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return { error: '包含管辖范围外的部门' }
  if (scopeEmployeeIds.some((id) => {
    const employee = getEmployeeUserById(id)
    const device = getDeviceById(id)
    return !(employee ? canManageEmployeeUser(request.auth.user, employee) : canManageDevice(request.auth.user, device))
  })) return { error: '包含管辖范围外的员工' }
  const rules = payload.rules && typeof payload.rules === 'object' ? payload.rules : {}
  const appMode = String(rules.appMode || 'off').trim()
  if (appMode === 'allowlist') return { error: '应用白名单暂未开放，请先使用黑名单模式' }
  if (!['off', 'blocklist'].includes(appMode)) return { error: '应用管控模式不正确' }
  if (appMode === 'blocklist' && !String(rules.appList || '').trim()) return { error: '应用黑名单不能为空' }
  const websiteMode = String(rules.websiteMode || 'off').trim()
  if (websiteMode === 'allowlist') return { error: '网站白名单暂未开放，请先使用黑名单模式' }
  if (!['off', 'blocklist'].includes(websiteMode)) return { error: '网站管控模式不正确' }
  if (websiteMode === 'blocklist' && !String(rules.websiteList || '').trim()) return { error: '网站黑名单不能为空' }
  const printMode = String(rules.printMode || 'allow').trim()
  if (!['allow', 'audit', 'blocked'].includes(printMode)) return { error: '打印管控模式不正确' }
  const priority = Math.min(Math.max(Number(payload.priority || 100), 1), 999)
  return { name, scopeDepartmentIds, scopeEmployeeIds, rules, priority }
}

const syncPoliciesToDevices = (deviceIds, policyId = null) => {
  let pushed = 0
  deviceIds.forEach((deviceId) => {
    const device = getDeviceById(deviceId)
    const agent = device ? db.prepare('SELECT agent_token_hash FROM devices WHERE id = ?').get(deviceId) : null
    if (!device || !agent?.agent_token_hash) { if (policyId) recordPolicySync(policyId, deviceId, { status: 'failed', errorMessage: 'Agent 尚未接入' }); return }
    const effectivePolicies = getEffectivePoliciesForDevice(deviceId)
    const command = createAgentCommand({
      deviceId,
      type: 'policy-sync',
      payload: { policies: effectivePolicies, syncedAt: new Date().toISOString() },
      createdBy: null,
      expiresAt: new Date(Date.now() + agentCommandTtlMs('policy-sync')).toISOString(),
    })
    if (policyId) recordPolicySync(policyId, deviceId, { commandId: command.id, status: 'queued' })
    const delivered = notifyAgent(deviceId, { type: 'command', commandId: command.id, commandType: 'policy-sync' })
    if (delivered) pushed += 1
  })
  return { targetCount: deviceIds.length, pushed }
}

app.get('/api/policies', requirePolicyView, (request, response) => {
  const policies = listPoliciesWithUsage().filter((policy) => canManagePolicy(request.auth.user, policy))
  response.json({ data: policies })
})

app.post('/api/policies', requirePermission('client:manage'), requireMenu('home', '策略集管理'), (request, response) => {
  const validated = validatePolicyPayload(request, request.body || {})
  if (validated.error) return errorResponse(response, 400, 'VALIDATION_ERROR', validated.error)
  const policy = createPolicy({ ...validated, description: request.body?.description || null, enabled: request.body?.enabled !== false, createdBy: request.auth.user.id })
  const sync = syncPoliciesToDevices(getPolicyTargetDeviceIds(policy), policy.id)
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_POLICY', targetType: 'policy', targetId: policy.id, detail: { name: policy.name } })
  response.status(201).json({ data: policy, meta: { sync } })
})

app.patch('/api/policies/:id', requirePermission('client:manage'), requireMenu('home', '策略集管理'), (request, response) => {
  const existing = getPolicyById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'POLICY_NOT_FOUND', '策略不存在')
  if (!canManagePolicy(request.auth.user, existing)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该策略不在当前管理员管辖范围内')
  const merged = { ...existing, ...request.body }
  const validated = validatePolicyPayload(request, merged)
  if (validated.error) return errorResponse(response, 400, 'VALIDATION_ERROR', validated.error)
  const policy = updatePolicy(existing.id, { ...request.body, ...validated })
  const sync = syncPoliciesToDevices(getPolicyTargetDeviceIds(policy), policy.id)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_POLICY', targetType: 'policy', targetId: policy.id })
  response.json({ data: policy, meta: { sync } })
})

app.post('/api/policies/:id/duplicate', requirePermission('client:manage'), requireMenu('home', '策略集管理'), (request, response) => {
  const existing = getPolicyById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'POLICY_NOT_FOUND', '策略不存在')
  if (!canManagePolicy(request.auth.user, existing)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该策略不在当前管理员管辖范围内')
  const copy = createPolicy({ ...existing, name: `${existing.name} - 副本`, enabled: false, createdBy: request.auth.user.id })
  response.status(201).json({ data: copy })
})

app.delete('/api/policies/:id', requirePermission('client:manage'), requireMenu('home', '策略集管理'), (request, response) => {
  const existing = getPolicyById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'POLICY_NOT_FOUND', '策略不存在')
  if (!canManagePolicy(request.auth.user, existing)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该策略不在当前管理员管辖范围内')
  const targets = getPolicyTargetDeviceIds(existing)
  deletePolicy(existing.id)
  const sync = syncPoliciesToDevices(targets)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_POLICY', targetType: 'policy', targetId: existing.id, detail: { name: existing.name } })
  response.json({ data: { id: existing.id, deleted: true }, meta: { sync } })
})

app.get('/api/policies/effective/:deviceId', requireRole('super_admin', 'admin'), requireScopedDevice, (request, response) => {
  const policies = getEffectivePoliciesForDevice(request.params.deviceId)
  response.json({ data: { deviceId: request.params.deviceId, policies } })
})

app.get('/api/policy-events', requirePermission('client:manage'), requirePolicyView, (request, response) => {
  const events = listPolicyEvents(request.query.limit).filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  response.json({ data: events })
})

app.get('/api/network-audit/access', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, apps: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        apps: new Set(scoped.map((event) => event.appName)).size,
        last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/search', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, apps: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null, searchOnly: true })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({ data: { items: scoped.slice(0, limit), total: scoped.length, stats: { devices: new Set(scoped.map((event) => event.deviceId)).size, apps: new Set(scoped.map((event) => event.appName)).size, last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length } } })
})

app.get('/api/network-audit/websites', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, apps: 0, websites: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .map((event) => ({ ...event, domain: domainFromTitle(event.windowTitle) }))
    .filter((event) => event.domain)
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        apps: new Set(scoped.map((event) => event.appName)).size,
        websites: new Set(scoped.map((event) => event.domain)).size,
        last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/email', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, providers: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null, categories: ['browser', 'communication'] })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .map((event) => ({ ...event, email: emailInfoFromTitle(event.windowTitle, event.appName) }))
    .filter((event) => event.email.isEmail)
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        providers: new Set(scoped.map((event) => event.email.provider)).size,
        last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/transfers', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { downloads: 0, uploads: 0, devices: 0, last24Hours: 0 } } })
  }
  const raw = listFileTransferEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .map((event) => ({ ...event, direction: transferDirectionFromEvent(event) }))
    .filter((event) => event.direction === 'upload' || (event.direction === 'download' && event.detail?.changeType !== 'deleted'))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        downloads: scoped.filter((event) => event.direction === 'download').length,
        uploads: scoped.filter((event) => event.direction === 'upload').length,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        last24Hours: scoped.filter((event) => new Date(event.createdAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/ai-tools', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, tools: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null, categories: null })
  const requestedTool = String(request.query.tool || '').trim()
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .map((event) => ({ ...event, ai: aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName) }))
    .filter((event) => event.ai.isAI && (!requestedTool || event.ai.tool === requestedTool))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        tools: new Set(scoped.map((event) => event.ai.tool)).size,
        last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/im-tools', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { devices: 0, conversations: 0, last24Hours: 0 } } })
  }
  const raw = listNetworkAccessEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null, categories: null })
  const requestedTool = String(request.query.tool || '').trim()
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .map((event) => ({ ...event, im: imToolInfoFromEvent(event.windowTitle, event.appName, event.processName) }))
    .filter((event) => event.im.isIM && (!requestedTool || event.im.tool === requestedTool))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        conversations: new Set(scoped.map((event) => event.im.conversationTitle).filter(Boolean)).size,
        last24Hours: scoped.filter((event) => new Date(event.startedAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.get('/api/network-audit/ai-files', requirePermission('audit:view'), requireNetworkAuditWorkspace, (request, response) => {
  const hasDeviceFilter = request.query.deviceIds !== undefined
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  if (hasDeviceFilter && !allowedDeviceIds.length) {
    return response.json({ data: { items: [], total: 0, stats: { files: 0, tools: 0, devices: 0, last24Hours: 0 } } })
  }
  const raw = listFileTransferEvents({ limit: 5000, q: request.query.q, deviceIds: hasDeviceFilter ? allowedDeviceIds : null })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .filter((event) => Boolean(event.detail?.aiTool))
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 500)
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  response.json({
    data: {
      items: scoped.slice(0, limit),
      total: scoped.length,
      stats: {
        files: scoped.length,
        tools: new Set(scoped.map((event) => event.detail.aiTool)).size,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        last24Hours: scoped.filter((event) => new Date(event.createdAt).getTime() >= dayAgo).length,
      },
    },
  })
})

app.delete('/api/network-audit/access', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的网络访问记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条网络访问记录')
  const events = []
  for (const id of ids) {
    const event = getNetworkAccessEventById(id)
    if (!event) return errorResponse(response, 404, 'NETWORK_ACCESS_NOT_FOUND', '网络访问记录不存在或已删除')
    if (event.category !== 'browser') return errorResponse(response, 400, 'INVALID_NETWORK_ACCESS_EVENT', '只能删除网络访问记录')
    if (!canManageDevice(request.auth.user, getDeviceById(event.device_id))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的网络访问记录')
    }
    events.push(event)
  }
  const deleted = deleteNetworkAccessEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_NETWORK_ACCESS',
    targetType: 'network_access',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.device_id))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/websites', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的网站访问记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条网站访问记录')
  const events = []
  for (const id of ids) {
    const event = getNetworkAccessEventById(id)
    if (!event) return errorResponse(response, 404, 'WEBSITE_VISIT_NOT_FOUND', '网站访问记录不存在或已删除')
    if (event.category !== 'browser' || !domainFromTitle(event.window_title)) {
      return errorResponse(response, 400, 'INVALID_WEBSITE_VISIT_EVENT', '只能删除网站访问记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.device_id))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的网站访问记录')
    }
    events.push(event)
  }
  const deleted = deleteNetworkAccessEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_WEBSITE_ACCESS',
    targetType: 'website_access',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.device_id))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/email', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的电子邮件记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条电子邮件记录')
  const events = []
  for (const id of ids) {
    const event = getNetworkAccessEventById(id)
    if (!event) return errorResponse(response, 404, 'EMAIL_AUDIT_NOT_FOUND', '电子邮件记录不存在或已删除')
    if (!['browser', 'communication'].includes(event.category) || !emailInfoFromTitle(event.window_title, event.app_name).isEmail) {
      return errorResponse(response, 400, 'INVALID_EMAIL_AUDIT_EVENT', '只能删除电子邮件记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.device_id))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的电子邮件记录')
    }
    events.push(event)
  }
  const deleted = deleteNetworkAccessEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_EMAIL_AUDIT',
    targetType: 'email_audit',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.device_id))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/transfers', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的上传下载记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条上传下载记录')
  const events = []
  for (const id of ids) {
    const event = getPolicyEventById(id)
    if (!event) return errorResponse(response, 404, 'FILE_TRANSFER_NOT_FOUND', '上传下载记录不存在或已删除')
    const direction = transferDirectionFromEvent(event)
    if (event.ruleType !== 'file' || !['download', 'upload'].includes(direction)) {
      return errorResponse(response, 400, 'INVALID_FILE_TRANSFER_EVENT', '只能删除上传下载记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.deviceId))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的上传下载记录')
    }
    events.push(event)
  }
  const deleted = deletePolicyEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_FILE_TRANSFER_AUDIT',
    targetType: 'file_transfer',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.deviceId))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/ai-tools', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的 AI 调用记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条 AI 调用记录')
  const events = []
  for (const id of ids) {
    const event = getNetworkAccessEventById(id)
    if (!event) return errorResponse(response, 404, 'AI_TOOL_AUDIT_NOT_FOUND', 'AI 调用记录不存在或已删除')
    if (!aiToolInfoFromEvent(event.window_title, event.app_name, event.process_name).isAI) {
      return errorResponse(response, 400, 'INVALID_AI_TOOL_AUDIT_EVENT', '只能删除 AI 调用记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.device_id))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的 AI 调用记录')
    }
    events.push(event)
  }
  const deleted = deleteNetworkAccessEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_AI_TOOL_AUDIT',
    targetType: 'ai_tool_audit',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.device_id))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/im-tools', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的聊天活动记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条聊天活动记录')
  const events = []
  for (const id of ids) {
    const event = getNetworkAccessEventById(id)
    if (!event) return errorResponse(response, 404, 'IM_TOOL_AUDIT_NOT_FOUND', '聊天活动记录不存在或已删除')
    if (!imToolInfoFromEvent(event.window_title, event.app_name, event.process_name).isIM) {
      return errorResponse(response, 400, 'INVALID_IM_TOOL_AUDIT_EVENT', '只能删除聊天活动记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.device_id))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的聊天活动记录')
    }
    events.push(event)
  }
  const deleted = deleteNetworkAccessEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_IM_TOOL_AUDIT',
    targetType: 'im_tool_audit',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.device_id))] },
  })
  response.json({ data: { ids, deleted } })
})

app.delete('/api/network-audit/ai-files', requirePermission('audit:delete'), requireNetworkAuditWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? [...new Set(request.body.ids.map(String).filter(Boolean))] : []
  if (!ids.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的 AI 文件操作记录')
  if (ids.length > 500) return errorResponse(response, 400, 'VALIDATION_ERROR', '单次最多删除 500 条 AI 文件操作记录')
  const events = []
  for (const id of ids) {
    const event = getPolicyEventById(id)
    if (!event) return errorResponse(response, 404, 'AI_FILE_AUDIT_NOT_FOUND', 'AI 文件操作记录不存在或已删除')
    if (event.ruleType !== 'file' || !event.detail?.aiTool) {
      return errorResponse(response, 400, 'INVALID_AI_FILE_AUDIT_EVENT', '只能删除 AI 文件操作记录')
    }
    if (!canManageDevice(request.auth.user, getDeviceById(event.deviceId))) {
      return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的 AI 文件操作记录')
    }
    events.push(event)
  }
  const deleted = deletePolicyEvents(ids)
  recordOperation({
    userId: request.auth.user.id,
    action: 'DELETE_AI_FILE_AUDIT',
    targetType: 'ai_file_audit',
    targetId: ids.length === 1 ? ids[0] : null,
    detail: { count: deleted, ids, devices: [...new Set(events.map((event) => event.deviceId))] },
  })
  response.json({ data: { ids, deleted } })
})

const MAX_FILE_DISTRIBUTION_BYTES = 5 * 1024 * 1024

app.post('/api/file-distributions', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const originalName = path.basename(String(request.body?.fileName || '').trim()).slice(0, 255)
  const contentBase64 = String(request.body?.contentBase64 || '')
  const departmentIds = Array.isArray(request.body?.departmentIds) ? request.body.departmentIds.map(String) : []
  const employeeIds = Array.isArray(request.body?.employeeIds) ? request.body.employeeIds.map(String) : []
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => {
    const account = getEmployeeUserById(id)
    const device = getDeviceById(id)
    return !(account ? canManageEmployeeUser(request.auth.user, account) : canManageDevice(request.auth.user, device))
  })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工')
  if (!originalName) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要分发的文件')
  if (!contentBase64 || contentBase64.length > 7_000_000) return errorResponse(response, 400, 'VALIDATION_ERROR', '文件内容为空或超过 5MB')
  const recipients = resolveFileDistributionRecipients(departmentIds, employeeIds)
  const recipientCount = recipients.userIds.length + recipients.deviceIds.length
  if (!recipientCount) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个部门或员工')
  let fileBuffer
  try { fileBuffer = Buffer.from(contentBase64, 'base64') } catch { return errorResponse(response, 400, 'VALIDATION_ERROR', '文件内容编码无效') }
  if (!fileBuffer.length || fileBuffer.length > MAX_FILE_DISTRIBUTION_BYTES) return errorResponse(response, 400, 'VALIDATION_ERROR', '文件内容为空或超过 5MB')
  fs.mkdirSync(fileDistributionDirectory, { recursive: true })
  const extension = path.extname(originalName).replace(/[^A-Za-z0-9.]/g, '').slice(0, 20)
  const storedPath = path.join(fileDistributionDirectory, `${crypto.randomUUID()}${extension}`)
  fs.writeFileSync(storedPath, fileBuffer)
  try {
    let distribution = createFileDistribution({
      originalName,
      storedPath,
      mimeType: String(request.body?.mimeType || 'application/octet-stream').slice(0, 200),
      fileSize: fileBuffer.length,
      uploadedBy: request.auth.user.id,
      recipientIds: recipients.userIds,
      deviceRecipientIds: recipients.deviceIds,
    })
    recipients.deviceIds.forEach((deviceId) => {
      const device = getDeviceById(deviceId)
      if (!device) return updateFileDistributionDeviceDelivery(distribution.id, deviceId, { status: 'failed', errorMessage: '员工电脑不存在' })
      const agent = db.prepare('SELECT agent_token_hash FROM devices WHERE id = ?').get(deviceId)
      if (!agent?.agent_token_hash) return updateFileDistributionDeviceDelivery(distribution.id, deviceId, { status: 'failed', errorMessage: '员工电脑尚未接入 Agent' })
      if (!device.online) return updateFileDistributionDeviceDelivery(distribution.id, deviceId, { status: 'failed', errorMessage: '员工电脑当前离线' })
      if (fileBuffer.length > 1024 * 1024) return updateFileDistributionDeviceDelivery(distribution.id, deviceId, { status: 'failed', errorMessage: '文件超过 1MB，电脑投递暂不支持' })
      try {
        const command = createAgentCommand({
          deviceId,
          type: 'file-upload',
          payload: { path: agentFileUploadPath, fileName: originalName, distributionId: distribution.id },
          createdBy: request.auth.user.id,
          expiresAt: new Date(Date.now() + agentCommandTtlMs('file-upload')).toISOString(),
        })
        updateFileDistributionDeviceDelivery(distribution.id, deviceId, { commandId: command.id, status: 'queued' })
        notifyAgent(deviceId, { type: 'command', commandId: command.id, commandType: 'file-upload' })
      } catch (deviceError) {
        updateFileDistributionDeviceDelivery(distribution.id, deviceId, { status: 'failed', errorMessage: deviceError.message || '文件投递失败' })
      }
    })
    distribution = getFileDistributionById(distribution.id)
    const portalRecipients = new Set(recipients.userIds)
    recipients.deviceIds.forEach((deviceId) => {
      const presence = getDevicePresence(deviceId)
      if (presence?.userId) portalRecipients.add(presence.userId)
    })
    portalRecipients.forEach((employeeUserId) => notifyEmployeePortal(employeeUserId, { type: 'file-received', distributionId: distribution.id, fileName: distribution.fileName }))
    recordOperation({
      userId: request.auth.user.id,
      action: 'CREATE_FILE_DISTRIBUTION',
      targetType: 'file_distribution',
      targetId: distribution.id,
      detail: { fileName: originalName, fileSize: fileBuffer.length, recipientCount, departmentIds, employeeIds },
    })
    response.status(201).json({ data: distribution })
  } catch (error) {
    try { fs.unlinkSync(storedPath) } catch {}
    return errorResponse(response, 500, 'FILE_DISTRIBUTION_FAILED', error.message || '文件分发失败')
  }
})
app.get('/api/file-distributions', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const rows = listAdminFileDistributions(request.query.limit).filter((distribution) => canManageFileDistribution(request.auth.user, distribution))
  response.json({ data: rows })
})

app.get('/api/file-distributions/:id/download', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const distribution = getFileDistributionById(request.params.id)
  if (!distribution) return errorResponse(response, 404, 'FILE_DISTRIBUTION_NOT_FOUND', '分发记录不存在')
  if (!canManageFileDistribution(request.auth.user, distribution)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该分发记录不在当前管理员管辖范围内')
  if (!fs.existsSync(distribution.storedPath)) return errorResponse(response, 404, 'FILE_NOT_FOUND', '分发文件已丢失')
  response.download(distribution.storedPath, distribution.fileName)
})

app.delete('/api/file-distributions/:id', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const distribution = getFileDistributionById(request.params.id)
  if (!distribution) return errorResponse(response, 404, 'FILE_DISTRIBUTION_NOT_FOUND', '分发记录不存在')
  if (!canManageFileDistribution(request.auth.user, distribution)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该分发记录不在当前管理员管辖范围内')
  try { fs.unlinkSync(distribution.storedPath) } catch {}
  deleteFileDistributionRecord(distribution.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_FILE_DISTRIBUTION', targetType: 'file_distribution', targetId: distribution.id, detail: { fileName: distribution.fileName } })
  response.json({ data: { id: distribution.id, deleted: true } })
})
app.get('/api/organizations/tree', requireRole('super_admin', 'admin'), (request, response) => {
  response.json({ data: filterOrganizationTreeForUser(buildOrganizationTree(), request.auth.user), meta: { updatedAt: new Date().toISOString() } })
})

app.post('/api/organizations/import', requirePermission('organization:manage'), requireMenu('home', '基本信息'), (request, response) => {
  if (!getDepartmentScope(request.auth.user).all) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '只有全部部门范围的管理员可以导入组织架构')
  try {
    const result = importOrganization(request.body?.rows)
    recordOperation({
      userId: request.auth.user.id,
      action: 'IMPORT_ORGANIZATION',
      targetType: 'organization',
      targetId: 'company',
      detail: result,
    })
    response.status(201).json({ data: result })
  } catch (error) {
    return errorResponse(response, 400, 'ORGANIZATION_IMPORT_FAILED', error.message || '组织架构导入失败')
  }
})

app.get('/api/organizations/:id', requireRole('super_admin', 'admin'), requireClientWorkspace, (request, response) => {
  const { id } = request.params
  if (id === 'company' && !getDepartmentScope(request.auth.user).all) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '当前管理员没有全部部门范围')
  if (id === 'company' || getDepartmentById(id)) {
    if (id !== 'company' && !canViewDepartment(request.auth.user, id)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该部门不在当前管理员管辖范围内')
    const organization = getDepartmentById(id)
    const members = getDepartmentMembers(id).filter((device) => canManageDevice(request.auth.user, device))
    return response.json({
      data: {
        organization,
        clientCount: members.length,
        onlineCount: members.filter((device) => device.online).length,
        clients: members.map(clientView),
      },
    })
  }
  const device = getDeviceById(id)
  if (!device) return errorResponse(response, 404, 'ORGANIZATION_NOT_FOUND', '组织节点不存在')
  if (!canManageDevice(request.auth.user, device)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该电脑不在当前管理员管辖范围内')
  response.json({
    data: {
      organization: { id: device.id, name: device.name, kind: device.kind },
      clientCount: 1,
      onlineCount: device.online ? 1 : 0,
      clients: [clientView(device)],
    },
  })
})

app.get('/api/departments/:id/clients', requireRole('super_admin', 'admin'), requireClientWorkspace, (request, response) => {
  const { id } = request.params
  const department = getDepartmentById(id)
  if (!department) return errorResponse(response, 404, 'DEPARTMENT_NOT_FOUND', '部门不存在')
  if (!canManageDepartment(request.auth.user, id)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该部门不在当前管理员管辖范围内')
  const members = getDepartmentMembers(id)
  response.json({
    data: {
      department: { id: department.id, name: department.name, count: `${members.filter((device) => device.online).length}/${members.length}` },
      clients: members.map(clientView),
      clientCount: members.length,
      onlineCount: members.filter((device) => device.online).length,
      updatedAt: new Date().toISOString(),
    },
  })
})

app.post('/api/departments', requirePermission('organization:manage'), requireMenu('home', '基本信息'), (request, response) => {
  const name = String(request.body?.name || '').trim()
  const parentId = request.body?.parentId && request.body.parentId !== 'company' ? String(request.body.parentId) : null
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '部门名称不能为空')
  if (parentId && !getDepartmentById(parentId)) return errorResponse(response, 404, 'PARENT_NOT_FOUND', '上级部门不存在')
  if (parentId ? !canManageDepartment(request.auth.user, parentId) : !getDepartmentScope(request.auth.user).all) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '不能在管辖范围外创建部门')
  const department = createDepartment({ name, description: String(request.body?.description || '').trim(), parentId })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_DEPARTMENT', targetType: 'department', targetId: department.id, detail: { name, parentId, description: department.description } })
  response.status(201).json({ data: department })
})

app.patch('/api/departments/:id', requirePermission('organization:manage'), requireMenu('home', '基本信息'), (request, response) => {
  const { id } = request.params
  if (!canManageDepartment(request.auth.user, id)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该部门不在当前管理员管辖范围内')
  if (request.body?.parentId !== undefined) {
    const nextParentId = String(request.body.parentId || '')
    if (nextParentId && nextParentId !== 'company' && !canManageDepartment(request.auth.user, nextParentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '不能移动到管辖范围外的部门')
    if ((!nextParentId || nextParentId === 'company') && !getDepartmentScope(request.auth.user).all) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '不能移动为顶级部门')
  }
  let department = null
  if (request.body?.name !== undefined) {
    const name = String(request.body.name).trim()
    if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '岗位名称不能为空')
    department = renameDepartment(id, name)
  }
  if (request.body?.description !== undefined) {
    department = updateDepartmentDescription(id, request.body.description)
  }
  if (request.body?.parentId !== undefined && !department) {
    department = moveDepartment(id, String(request.body.parentId))
    if (department?.cycle) return errorResponse(response, 400, 'INVALID_MOVE', '不能移动到自身或下级岗位')
  }
  if (!department) return errorResponse(response, 404, 'DEPARTMENT_NOT_FOUND', '岗位不存在或不允许修改')
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_DEPARTMENT', targetType: 'department', targetId: id, detail: request.body })
  response.json({ data: department })
})

app.delete('/api/departments/:id', requirePermission('organization:manage'), requireMenu('home', '基本信息'), (request, response) => {
  if (!canManageDepartment(request.auth.user, request.params.id)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该部门不在当前管理员管辖范围内')
  const result = deleteDepartmentAndReassign(request.params.id)
  if (!result) return errorResponse(response, 404, 'DEPARTMENT_NOT_FOUND', '岗位不存在')
  if (result.protected) return errorResponse(response, 400, 'PROTECTED_DEPARTMENT', '该岗位不允许删除')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_DEPARTMENT', targetType: 'department', targetId: result.id, detail: result })
  response.json({ data: result })
})

app.get('/api/devices', requireRole('super_admin', 'admin'), requireClientOrAccountWorkspace, (request, response) => {
  const online = request.query.online === 'true' ? true : request.query.online === 'false' ? false : undefined
  const rows = listDevices({ q: request.query.q || '', departmentId: request.query.departmentId || '', online }).filter((device) => canManageDevice(request.auth.user, device))
  response.json({ data: rows.map(clientView), meta: { total: rows.length } })
})

app.post('/api/devices/bulk-move', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? request.body.ids.map(String) : []
  if (ids.some((id) => !canManageDevice(request.auth.user, getDeviceById(id)))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的电脑')
  if (!canManageDepartment(request.auth.user, String(request.body?.departmentId || '')) && !getDepartmentScope(request.auth.user).all) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '目标部门不在管辖范围内')
  try {
    const result = bulkMoveDevices(request.body?.ids, String(request.body?.departmentId || ''))
    recordOperation({
      userId: request.auth.user.id,
      action: 'BULK_MOVE_DEVICES',
      targetType: 'device',
      targetId: null,
      detail: result,
    })
    response.json({ data: result })
  } catch (error) {
    return errorResponse(response, 400, 'BULK_MOVE_FAILED', error.message || '批量移动失败')
  }
})

app.post('/api/devices/bulk-delete', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const ids = Array.isArray(request.body?.ids) ? request.body.ids.map(String) : []
  if (ids.some((id) => !canManageDevice(request.auth.user, getDeviceById(id)))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的电脑')
  try {
    const result = bulkDeleteDevices(request.body?.ids)
    recordOperation({
      userId: request.auth.user.id,
      action: 'BULK_DELETE_DEVICES',
      targetType: 'device',
      targetId: null,
      detail: result,
    })
    response.json({ data: result })
  } catch (error) {
    return errorResponse(response, 500, 'BULK_DELETE_FAILED', error.message || '批量删除失败')
  }
})

app.get('/api/devices/:id', requireDeviceDetailAccess, (request, response) => {
  const device = getDeviceById(request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  response.json({ data: device, meta: { updatedAt: new Date().toISOString() } })
})

app.get('/api/devices/:id/activity', requireRole('super_admin', 'admin'), requireActivityDataView, requireScopedDevice, (request, response) => {
  const device = getDeviceById(request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  const presence = getDevicePresence(device.id)
  response.json({
    data: {
      device: { id: device.id, name: device.name, employeeName: presence?.displayName || null },
      presence: presence ? { active: presence.active, lastSeenAt: presence.lastSeenAt, expiresAt: presence.expiresAt } : null,
      ...getActivityData(device.id, request.query.date),
    },
  })
})

app.get('/api/behavior/attrition-risk', requirePermission('audit:view'), requireMenu('behavior', '离职风险'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 30)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], stats: { devices: 0, high: 0, medium: 0, watch: 0, insufficient: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const items = allowedDeviceIds.map((deviceId) => {
    const device = getDeviceById(deviceId)
    const activityByDate = dateKeys.map((date) => ({ date, ...getActivityData(deviceId, date) }))
    const presence = getDevicePresence(deviceId)
    return analyzeAttritionRisk({ device, employeeName: presence?.displayName || null, days, activityByDate })
  }).sort((left, right) => right.riskScore - left.riskScore)
  response.json({
    data: {
      days,
      items,
      stats: {
        devices: items.length,
        high: items.filter((item) => item.riskLevel === 'high').length,
        medium: items.filter((item) => item.riskLevel === 'medium').length,
        watch: items.filter((item) => item.riskLevel === 'watch').length,
        insufficient: items.filter((item) => item.riskLevel === 'insufficient').length,
      },
    },
  })
})

app.get('/api/behavior/overtime', requirePermission('audit:view'), requireMenu('behavior', '员工加班'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 30)
  const morningStart = /^\d{2}:\d{2}$/.test(String(request.query.morningStart || '')) ? String(request.query.morningStart) : '09:00'
  const morningEnd = /^\d{2}:\d{2}$/.test(String(request.query.morningEnd || '')) ? String(request.query.morningEnd) : '12:00'
  const afternoonStart = /^\d{2}:\d{2}$/.test(String(request.query.afternoonStart || '')) ? String(request.query.afternoonStart) : '14:00'
  const afternoonEnd = /^\d{2}:\d{2}$/.test(String(request.query.afternoonEnd || '')) ? String(request.query.afternoonEnd) : '19:00'
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], stats: { devices: 0, overtimeEmployees: 0, totalOvertimeSeconds: 0, averageOvertimeSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const items = allowedDeviceIds.map((deviceId) => {
    const device = getDeviceById(deviceId)
    const activityByDate = dateKeys.map((date) => ({ date, ...getActivityData(deviceId, date) }))
    const presence = getDevicePresence(deviceId)
    return analyzeOvertime({ device, employeeName: presence?.displayName || null, days, activityByDate, morningStart, morningEnd, afternoonStart, afternoonEnd })
  }).sort((left, right) => right.overtimeSeconds - left.overtimeSeconds)
  const totalOvertimeSeconds = items.reduce((total, item) => total + item.overtimeSeconds, 0)
  const overtimeEmployees = items.filter((item) => item.overtimeSeconds > 0).length
  response.json({
    data: {
      days,
      morningStart,
      morningEnd,
      afternoonStart,
      afternoonEnd,
      items,
      stats: {
        devices: items.length,
        overtimeEmployees,
        totalOvertimeSeconds,
        averageOvertimeSeconds: overtimeEmployees ? Math.round(totalOvertimeSeconds / overtimeEmployees) : 0,
      },
    },
  })
})

app.get('/api/behavior/unshutdown', requirePermission('audit:view'), requireMenu('behavior', '终端未关机'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 2), 30)
  const nightStart = /^\d{2}:\d{2}$/.test(String(request.query.nightStart || '')) ? String(request.query.nightStart) : '22:00'
  const nightEnd = /^\d{2}:\d{2}$/.test(String(request.query.nightEnd || '')) ? String(request.query.nightEnd) : '06:00'
  if (!allowedDeviceIds.length) return response.json({ data: { days, nightStart, nightEnd, items: [], stats: { devices: 0, unshutdownDevices: 0, unshutdownNights: 0, lastDetectedAt: null } } })
  const dateKeys = recentShanghaiDates(days)
  const analyzed = allowedDeviceIds.map((deviceId) => {
    const device = getDeviceById(deviceId)
    const activityByDate = dateKeys.map((date) => ({ date, ...getActivityData(deviceId, date) }))
    const presence = getDevicePresence(deviceId)
    return analyzeUnshutdown({ device, employeeName: presence?.displayName || null, days, activityByDate, nightStart, nightEnd })
  })
  const items = analyzed.filter((item) => item.unshutdownDays > 0).sort((left, right) => right.unshutdownDays - left.unshutdownDays)
  response.json({
    data: {
      days,
      nightStart,
      nightEnd,
      items,
      stats: {
        devices: analyzed.length,
        unshutdownDevices: items.length,
        unshutdownNights: items.reduce((total, item) => total + item.unshutdownDays, 0),
        lastDetectedAt: items.map((item) => item.lastDetectedAt).filter(Boolean).sort().at(-1) || null,
      },
    },
  })
})

app.get('/api/behavior/terminal-usage', requirePermission('audit:view'), requireMenu('behavior', '终端使用率'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 30)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], stats: { devices: 0, activeDevices: 0, highUsage: 0, lowUsage: 0, averageRate: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const items = allowedDeviceIds.map((deviceId) => {
    const device = getDeviceById(deviceId)
    const activityByDate = dateKeys.map((date) => ({ date, ...getActivityData(deviceId, date) }))
    const presence = getDevicePresence(deviceId)
    return analyzeTerminalUsage({ device, employeeName: presence?.displayName || null, days, activityByDate })
  }).sort((left, right) => right.usageRate - left.usageRate)
  const totalAvailable = items.reduce((total, item) => total + item.availableSeconds, 0)
  const totalActive = items.reduce((total, item) => total + item.activeSeconds, 0)
  response.json({
    data: {
      days,
      items,
      stats: {
        devices: items.length,
        activeDevices: items.filter((item) => item.activeSeconds > 0).length,
        highUsage: items.filter((item) => item.usageLevel === 'high').length,
        lowUsage: items.filter((item) => item.usageLevel === 'low' || item.usageLevel === 'unused').length,
        averageRate: totalAvailable ? Math.min(100, Math.round((totalActive / totalAvailable) * 100)) : 0,
      },
    },
  })
})

app.get('/api/screen-recordings/config', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  response.json({ data: getScreenRecordingConfig() })
})

app.patch('/api/screen-recordings/config', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  try {
    const config = saveScreenRecordingConfig(request.body || {})
    recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SCREEN_RECORDING_CONFIG', targetType: 'screen_recording', targetId: 'config', detail: config })
    response.json({ data: config })
  } catch (error) {
    return errorResponse(response, 400, 'VALIDATION_ERROR', error.message || '录屏配置不正确')
  }
})

app.get('/api/screen-recordings/storage', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  response.json({ data: { ...getScreenRecordingStorageStats(), config: getScreenRecordingConfig() } })
})

app.post('/api/screen-recordings/cleanup', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const result = cleanupScreenRecordings()
  recordOperation({ userId: request.auth.user.id, action: 'CLEANUP_SCREEN_RECORDINGS', targetType: 'screen_recording', targetId: 'cleanup', detail: { deleted: result.deleted, retentionDays: result.retentionDays, maxStorageGb: result.maxStorageGb } })
  response.json({ data: result })
})

app.post('/api/screen-recordings/manual', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  if (!isWithinWorkHours()) return errorResponse(response, 409, 'OUTSIDE_WORK_HOURS', '非工作时段不支持手动录制')
  const devices = listDevices().filter((device) => { const presence = getDevicePresence(device.id); return device.online && presence?.active && !presence?.onBreak && canManageDevice(request.auth.user, device) })
  if (!devices.length) return errorResponse(response, 409, 'EMPLOYEE_OFFLINE', '当前没有已上线且可录制的员工')
  const config = getScreenRecordingConfig()
  const durationSeconds = Math.min(Math.max(Number(request.body?.durationSeconds || config.durationSeconds), 1), 3600)
  const frameRate = Math.min(Math.max(Number(request.body?.frameRate || config.frameRate), 1), 60)
  const result = startManualRecordings({ devices, durationSeconds, frameRate, notifyAgent })
  recordOperation({ userId: request.auth.user.id, action: 'START_ALL_MANUAL_SCREEN_RECORDING', targetType: 'device', targetId: 'all', detail: { started: result.started.length, skipped: result.skipped.length, durationSeconds, frameRate } })
  response.status(201).json({ data: result })
})

app.post('/api/screen-recordings/stop-all', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const ids = stopAllRecordings(notifyAgent)
  recordOperation({ userId: request.auth.user.id, action: 'STOP_ALL_SCREEN_RECORDINGS', targetType: 'device', targetId: 'all', detail: { recordingIds: ids } })
  response.json({ data: { stopped: ids.length, recordingIds: ids } })
})

app.post('/api/screen-recordings/:id/stop', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const record = getScreenRecordingRecordById(request.params.id)
  if (!record) return errorResponse(response, 404, 'SCREEN_RECORDING_NOT_FOUND', '录屏记录不存在')
  if (!canManageDevice(request.auth.user, getDeviceById(record.deviceId))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该录屏不在当前管理员管辖范围内')
  const stopped = stopManualRecording(record.id, notifyAgent)
  recordOperation({ userId: request.auth.user.id, action: 'STOP_SCREEN_RECORDING', targetType: 'device', targetId: record.deviceId, detail: { recordingId: record.id } })
  response.json({ data: stopped })
})

app.delete('/api/screen-recordings/:id', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const record = getScreenRecordingRecordById(request.params.id)
  if (!record) return errorResponse(response, 404, 'SCREEN_RECORDING_NOT_FOUND', '录屏记录不存在')
  if (!canManageDevice(request.auth.user, getDeviceById(record.deviceId))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该录屏不在当前管理员管辖范围内')
  if (record.status === 'running') return errorResponse(response, 409, 'SCREEN_RECORDING_RUNNING', '录制中的任务不能删除，请先停止录制')
  const deleted = deleteScreenRecording(record.id)
  if (!deleted) return errorResponse(response, 404, 'SCREEN_RECORDING_NOT_FOUND', '录屏记录不存在')
  if (!deleted.deleted) return errorResponse(response, 409, 'SCREEN_RECORDING_FILE_DELETE_FAILED', deleted.message || '录屏文件删除失败')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_SCREEN_RECORDING', targetType: 'screen_recording', targetId: record.id, detail: { deviceId: record.deviceId, displayName: record.displayName, videoName: record.videoName } })
  response.json({ data: deleted })
})

app.get('/api/screen-recordings/frames/:frameId/image', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const frame = getScreenRecordingFrameById(request.params.frameId)
  if (!frame) return errorResponse(response, 404, 'SCREEN_RECORDING_FRAME_NOT_FOUND', '录屏帧不存在')
  if (!canManageDevice(request.auth.user, getDeviceById(frame.deviceId))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该录屏不在当前管理员管辖范围内')
  if (!frame.storedPath || !fs.existsSync(frame.storedPath)) return errorResponse(response, 404, 'SCREEN_RECORDING_FILE_NOT_FOUND', '录屏帧文件不存在')
  response.sendFile(frame.storedPath)
})

app.get('/api/screen-recordings/:id/video', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const recording = getScreenRecordingRecordById(request.params.id)
  if (!recording) return errorResponse(response, 404, 'SCREEN_RECORDING_NOT_FOUND', '录屏记录不存在')
  if (!canManageDevice(request.auth.user, getDeviceById(recording.deviceId))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该录屏不在当前管理员管辖范围内')
  if (recording.videoStatus !== 'ready' || !recording.videoPath || !fs.existsSync(recording.videoPath)) return errorResponse(response, 404, 'SCREEN_RECORDING_VIDEO_NOT_READY', '录屏视频尚未生成')
  response.sendFile(recording.videoPath)
})

app.get('/api/screen-recordings/:id/frames', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const recording = getScreenRecordingRecordById(request.params.id)
  if (!recording) return errorResponse(response, 404, 'SCREEN_RECORDING_NOT_FOUND', '录屏记录不存在')
  if (!canManageDevice(request.auth.user, getDeviceById(recording.deviceId))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该录屏不在当前管理员管辖范围内')
  response.json({ data: { recording, items: listScreenRecordingFrames(recording.id) } })
})

app.get('/api/screen-recordings', requirePermission('audit:view'), requireMenu('local-audit', '屏幕录像'), (request, response) => {
  const records = listScreenRecordingRecords({ limit: request.query.limit || 100 }).filter((record) => canManageDevice(request.auth.user, getDeviceById(record.deviceId)))
  response.json({ data: { items: records } })
})

app.get('/api/security-keywords', requireRole('super_admin', 'admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  response.json({ data: { items: listSecurityKeywordRules() } })
})

app.post('/api/security-keywords', requireRole('super_admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  try {
    const rule = createSecurityKeywordRule(request.body || {}, request.auth.user.id)
    recordOperation({ userId: request.auth.user.id, action: 'CREATE_SECURITY_KEYWORD', targetType: 'security_keyword', targetId: rule.id, detail: { keyword: rule.keyword, category: rule.category } })
    response.status(201).json({ data: rule })
  } catch (error) { errorResponse(response, 400, 'VALIDATION_ERROR', error.message || '关键字规则保存失败') }
})

app.patch('/api/security-keywords/:id', requireRole('super_admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  try {
    const rule = updateSecurityKeywordRule(request.params.id, request.body || {})
    if (!rule) return errorResponse(response, 404, 'SECURITY_KEYWORD_NOT_FOUND', '关键字规则不存在')
    recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SECURITY_KEYWORD', targetType: 'security_keyword', targetId: rule.id, detail: { keyword: rule.keyword, enabled: rule.enabled } })
    response.json({ data: rule })
  } catch (error) { errorResponse(response, 400, 'VALIDATION_ERROR', error.message || '关键字规则保存失败') }
})

app.delete('/api/security-keywords/:id', requireRole('super_admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const deleted = deleteSecurityKeywordRule(request.params.id)
  if (!deleted) return errorResponse(response, 404, 'SECURITY_KEYWORD_NOT_FOUND', '关键字规则不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_SECURITY_KEYWORD', targetType: 'security_keyword', targetId: request.params.id })
  response.json({ data: { id: request.params.id, deleted: true } })
})

const securityAlertInScope = (user, alert) => Boolean(alert) && (canManageDevice(user, getDeviceById(alert.deviceId)) || (!alert.deviceId && alert.departmentId && canManageDepartment(user, alert.departmentId)))
const scopedSecurityAlerts = (user, params = {}) => listSecurityAlerts(params).filter((alert) => securityAlertInScope(user, alert))

app.get('/api/security-alerts/config', requireRole('super_admin', 'admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  response.json({ data: getSecurityAlertConfig() })
})

app.patch('/api/security-alerts/config', requireRole('super_admin', 'admin'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  try {
    const config = saveSecurityAlertConfig(request.body || {})
    recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SECURITY_ALERT_CONFIG', targetType: 'security_alert', targetId: 'config', detail: config })
    response.json({ data: config })
  } catch (error) { errorResponse(response, 400, 'VALIDATION_ERROR', error.message || '安全告警配置保存失败') }
})

app.get('/api/security-alerts/summary', requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const alerts = scopedSecurityAlerts(request.auth.user, { limit: 5000 })
  const summary = { total: alerts.length, pending: 0, high: 0, confirmed: 0, dismissed: 0, today: 0 }
  const today = new Date().toISOString().slice(0, 10)
  for (const alert of alerts) {
    if (alert.status === 'pending') summary.pending += 1
    if (alert.riskLevel === 'high') summary.high += 1
    if (alert.status === 'confirmed') summary.confirmed += 1
    if (alert.status === 'dismissed') summary.dismissed += 1
    if (String(alert.createdAt || '').slice(0, 10) === today) summary.today += 1
  }
  response.json({ data: summary })
})

app.get('/api/security-alerts', requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const limit = Math.min(Math.max(Number(request.query.limit || 300), 1), 5000)
  const alerts = scopedSecurityAlerts(request.auth.user, { limit, status: request.query.status || 'all', riskLevel: request.query.riskLevel || 'all', q: request.query.q || '' })
  response.json({ data: { items: alerts.slice(0, limit), total: alerts.length } })
})

app.get('/api/security-alerts/:id', requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const alert = getSecurityAlertById(request.params.id)
  if (!alert) return errorResponse(response, 404, 'SECURITY_ALERT_NOT_FOUND', '告警记录不存在')
  if (!securityAlertInScope(request.auth.user, alert)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该告警不在当前管理员管辖范围内')
  response.json({ data: { alert, reviews: listSecurityAlertReviews(alert.id) } })
})

app.get('/api/security-alerts/:id/source', requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const alert = getSecurityAlertById(request.params.id)
  if (!alert) return errorResponse(response, 404, 'SECURITY_ALERT_NOT_FOUND', '告警记录不存在')
  if (!securityAlertInScope(request.auth.user, alert)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该告警不在当前管理员管辖范围内')
  const metadata = getSecurityAlertSourceMetadata(alert.id)
  if (!metadata) return errorResponse(response, 404, 'SECURITY_ALERT_SOURCE_NOT_FOUND', '原始审计元数据不存在')
  response.json({ data: metadata })
})

app.post('/api/security-alerts/:id/review', requireRole('super_admin', 'admin'), requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), (request, response) => {
  const alert = getSecurityAlertById(request.params.id)
  if (!alert) return errorResponse(response, 404, 'SECURITY_ALERT_NOT_FOUND', '告警记录不存在')
  if (!securityAlertInScope(request.auth.user, alert)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该告警不在当前管理员管辖范围内')
  const reviewed = reviewSecurityAlert(alert.id, { action: request.body?.action, note: request.body?.note, userId: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'REVIEW_SECURITY_ALERT', targetType: 'security_alert', targetId: alert.id, detail: { action: request.body?.action || '', status: reviewed?.status || '' } })
  response.json({ data: reviewed })
})

app.post('/api/security-alerts/scan', requireRole('super_admin', 'admin'), requirePermission('audit:view'), requireMenu('behavior', '安全事件告警'), async (request, response) => {
  try {
    const result = await scanSecurityAlerts({ hours: request.body?.hours || 24, limit: request.body?.limit || 3000 })
    recordOperation({ userId: request.auth.user.id, action: 'SCAN_SECURITY_ALERTS', targetType: 'security_alert', targetId: 'scan', detail: result })
    response.json({ data: result })
  } catch (error) { errorResponse(response, 502, 'SECURITY_ALERT_SCAN_FAILED', error.message || '安全告警扫描失败') }
})

app.get('/api/model-analysis/status', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), (request, response) => {
  response.json({ data: getModelAnalysisStatus() })
})

app.get('/api/model-analysis/config', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), (request, response) => {
  const provider = getProviderConfig()
  response.json({ data: { ...getModelAnalysisStatus(), baseUrl: provider.baseUrl } })
})

app.get('/api/model-analysis/models', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), async (request, response) => {
  try {
    response.json({ data: await listAvailableModels() })
  } catch (error) {
    const status = Number(error?.status || error?.statusCode || 502)
    return errorResponse(response, status, error?.code || 'MODEL_LIST_FAILED', error?.message || '模型列表获取失败')
  }
})

app.patch('/api/model-analysis/config', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), async (request, response) => {
  try {
    const body = request.body || {}
    const hasProviderFields = body.baseUrl !== undefined || body.apiKey !== undefined || body.timeoutMs !== undefined || body.clearApiKey === true
    if (hasProviderFields) {
      const status = saveProviderConfig({ baseUrl: body.baseUrl, apiKey: body.apiKey, model: body.model, timeoutMs: body.timeoutMs, clearApiKey: Boolean(body.clearApiKey) })
      recordOperation({ userId: request.auth.user.id, action: 'CONFIGURE_MODEL_PROVIDER', targetType: 'model', targetId: status.model, detail: { baseUrl: status.baseUrl, hasApiKey: status.hasApiKey, timeoutMs: status.timeoutMs } })
      return response.json({ data: status })
    }
    const data = await setModelAnalysisModel(String(body.model || '').trim())
    recordOperation({ userId: request.auth.user.id, action: 'CONFIGURE_MODEL_ANALYSIS', targetType: 'model', targetId: data.model, detail: { model: data.model } })
    response.json({ data })
  } catch (error) {
    const status = Number(error?.status || error?.statusCode || 502)
    return errorResponse(response, status, error?.code || 'MODEL_CONFIG_FAILED', error?.message || '模型配置失败')
  }
})

app.get('/api/model-analysis/history', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), (request, response) => {
  const records = listModelAnalysisHistory({ limit: request.query.limit || 100 })
    .filter((record) => canManageDevice(request.auth.user, getDeviceById(record.deviceId)))
  response.json({ data: { items: records } })
})

app.post('/api/model-analysis/analyze', requireRole('super_admin', 'admin'), requireMenu('behavior', '模型分析'), async (request, response) => {
  const deviceId = String(request.body?.deviceId || '').trim()
  const device = getDeviceById(deviceId)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  if (!canManageDevice(request.auth.user, device)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该电脑不在当前管理员管辖范围内')
  try {
    const result = await runModelAnalysis({
      user: request.auth.user,
      device,
      analysisType: String(request.body?.analysisType || 'daily'),
      dateFrom: String(request.body?.dateFrom || ''),
      dateTo: String(request.body?.dateTo || ''),
      sources: Array.isArray(request.body?.sources) ? request.body.sources : [],
      question: String(request.body?.question || '').trim(),
    })
    recordOperation({
      userId: request.auth.user.id,
      action: 'MODEL_ANALYSIS',
      targetType: 'device',
      targetId: device.id,
      detail: { model: result.model, dateFrom: result.context.dateFrom, dateTo: result.context.dateTo, sources: result.context.sources, totalTokens: result.usage.totalTokens },
    })
    response.status(201).json({ data: result })
  } catch (error) {
    const status = Number(error?.status || error?.statusCode || 502)
    return errorResponse(response, status, error?.code || 'MODEL_ANALYSIS_FAILED', error?.message || '模型分析失败')
  }
})

app.get('/api/behavior/website-report', requirePermission('audit:view'), requireMenu('behavior', '浏览网站'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { activities: 0, recognizedActivities: 0, visits: 0, websites: 0, devices: 0, users: 0, durationSeconds: 0, recognizedDurationSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listBrowserActivityEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const domains = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, activities: 0, visits: 0, durationSeconds: 0, recognizedDurationSeconds: 0 }]))
  let recognizedActivities = 0
  let recognizedDurationSeconds = 0
  scoped.forEach((event) => {
    const date = activityDateKey(new Date(event.startedAt))
    const trend = daily.get(date)
    if (trend) {
      trend.activities += 1
      trend.durationSeconds += event.durationSeconds
    }
    const domain = domainFromTitle(event.windowTitle)
    if (!domain) return
    recognizedActivities += 1
    recognizedDurationSeconds += event.durationSeconds
    const current = domains.get(domain) || { domain, visits: 0, durationSeconds: 0, deviceIds: new Set(), employees: new Set(), lastVisitedAt: null, sampleTitle: '' }
    current.visits += 1
    current.durationSeconds += event.durationSeconds
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (!current.lastVisitedAt || event.startedAt > current.lastVisitedAt) {
      current.lastVisitedAt = event.startedAt
      current.sampleTitle = event.windowTitle
    }
    domains.set(domain, current)
    if (trend) {
      trend.visits += 1
      trend.recognizedDurationSeconds += event.durationSeconds
    }
  })
  const items = [...domains.values()].map((item) => ({
    domain: item.domain,
    visits: item.visits,
    durationSeconds: item.durationSeconds,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    lastVisitedAt: item.lastVisitedAt,
    sampleTitle: item.sampleTitle,
  })).sort((left, right) => right.visits - left.visits || right.durationSeconds - left.durationSeconds)
  response.json({
    data: {
      days,
      items: items.slice(0, 200),
      dailyTrend: [...daily.values()],
      stats: {
        activities: scoped.length,
        recognizedActivities,
        visits: items.reduce((total, item) => total + item.visits, 0),
        websites: items.length,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        users: new Set(scoped.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
        durationSeconds: scoped.reduce((total, event) => total + event.durationSeconds, 0),
        recognizedDurationSeconds,
      },
    },
  })
})

app.get('/api/behavior/im-report', requirePermission('audit:view'), requireMenu('behavior', '即时通讯'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { activities: 0, tools: 0, devices: 0, users: 0, durationSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listCommunicationActivityEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const tools = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, activities: 0, durationSeconds: 0 }]))
  scoped.forEach((event) => {
    const info = imToolInfoFromEvent(event.windowTitle, event.appName, event.processName)
    if (!info.isIM) return
    const current = tools.get(info.tool) || { tool: info.tool, activities: 0, durationSeconds: 0, deviceIds: new Set(), employees: new Set(), kinds: new Set(), lastActiveAt: null, sampleTitle: '' }
    current.activities += 1
    current.durationSeconds += event.durationSeconds
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (info.kind) current.kinds.add(info.kind)
    if (!current.lastActiveAt || event.startedAt > current.lastActiveAt) {
      current.lastActiveAt = event.startedAt
      current.sampleTitle = event.windowTitle
    }
    tools.set(info.tool, current)
    const date = activityDateKey(new Date(event.startedAt))
    const trend = daily.get(date)
    if (trend) {
      trend.activities += 1
      trend.durationSeconds += event.durationSeconds
    }
  })
  const items = [...tools.values()].map((item) => ({
    tool: item.tool,
    activities: item.activities,
    durationSeconds: item.durationSeconds,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    kind: item.kinds.size > 1 ? '网页 / 客户端' : ([...item.kinds][0] || '—'),
    lastActiveAt: item.lastActiveAt,
    sampleTitle: item.sampleTitle,
  })).sort((left, right) => right.activities - left.activities || right.durationSeconds - left.durationSeconds)
  const acceptedEvents = scoped.filter((event) => imToolInfoFromEvent(event.windowTitle, event.appName, event.processName).isIM)
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        activities: acceptedEvents.length,
        tools: items.length,
        devices: new Set(acceptedEvents.map((event) => event.deviceId)).size,
        users: new Set(acceptedEvents.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
        durationSeconds: acceptedEvents.reduce((total, event) => total + event.durationSeconds, 0),
      },
    },
  })
})

app.get('/api/behavior/email-report', requirePermission('audit:view'), requireMenu('behavior', '邮件发送'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { activities: 0, composeActivities: 0, providers: 0, devices: 0, users: 0, durationSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listCommunicationActivityEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const providers = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, activities: 0, composeActivities: 0, durationSeconds: 0 }]))
  scoped.forEach((event) => {
    const info = emailInfoFromTitle(event.windowTitle, event.appName)
    if (!info.isEmail) return
    const compose = isEmailComposeTitle(event.windowTitle)
    const current = providers.get(info.provider) || { provider: info.provider, kinds: new Set(), activities: 0, composeActivities: 0, durationSeconds: 0, deviceIds: new Set(), employees: new Set(), lastActiveAt: null, sampleTitle: '', subjects: new Set() }
    current.activities += 1
    if (compose) current.composeActivities += 1
    current.durationSeconds += event.durationSeconds
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (info.kind) current.kinds.add(info.kind)
    if (info.subject) current.subjects.add(info.subject)
    if (!current.lastActiveAt || event.startedAt > current.lastActiveAt) {
      current.lastActiveAt = event.startedAt
      current.sampleTitle = event.windowTitle
    }
    providers.set(info.provider, current)
    const trend = daily.get(activityDateKey(new Date(event.startedAt)))
    if (trend) {
      trend.activities += 1
      if (compose) trend.composeActivities += 1
      trend.durationSeconds += event.durationSeconds
    }
  })
  const items = [...providers.values()].map((item) => ({
    provider: item.provider,
    kind: item.kinds.size > 1 ? '网页 / 客户端' : ([...item.kinds][0] || '—'),
    activities: item.activities,
    composeActivities: item.composeActivities,
    durationSeconds: item.durationSeconds,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    subjectCount: item.subjects.size,
    lastActiveAt: item.lastActiveAt,
    sampleTitle: item.sampleTitle,
  })).sort((left, right) => right.activities - left.activities || right.durationSeconds - left.durationSeconds)
  const acceptedEvents = scoped.filter((event) => emailInfoFromTitle(event.windowTitle, event.appName).isEmail)
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        activities: acceptedEvents.length,
        composeActivities: acceptedEvents.filter((event) => isEmailComposeTitle(event.windowTitle)).length,
        providers: items.length,
        devices: new Set(acceptedEvents.map((event) => event.deviceId)).size,
        users: new Set(acceptedEvents.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
        durationSeconds: acceptedEvents.reduce((total, event) => total + event.durationSeconds, 0),
      },
    },
  })
})

app.get('/api/behavior/search-report', requirePermission('audit:view'), requireMenu('behavior', '网络搜索'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { searches: 0, engines: 0, keywords: 0, devices: 0, users: 0, durationSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listBrowserActivityEvents({ start, end, deviceIds: allowedDeviceIds, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const query = String(request.query.q || '').trim().toLowerCase()
  const engines = new Map()
  const keywordKeys = new Set()
  const daily = new Map(dateKeys.map((date) => [date, { date, searches: 0, durationSeconds: 0 }]))
  scoped.forEach((event) => {
    if (!isLikelySearchTitle(event.windowTitle)) return
    const info = searchInfoFromTitle(event.windowTitle)
    const keyword = String(info.keyword || '').trim()
    const searchable = [info.engine, keyword, event.windowTitle, event.deviceName, event.employeeName].filter(Boolean).join(' ').toLowerCase()
    if (query && !searchable.includes(query)) return
    const current = engines.get(info.engine) || { engine: info.engine, searches: 0, durationSeconds: 0, deviceIds: new Set(), employees: new Set(), keywords: new Set(), lastSearchedAt: null, sampleKeyword: '', sampleTitle: '' }
    current.searches += 1
    current.durationSeconds += event.durationSeconds
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (keyword) {
      current.keywords.add(keyword)
      keywordKeys.add(`${info.engine}|${keyword.toLowerCase()}`)
    }
    if (!current.lastSearchedAt || event.startedAt > current.lastSearchedAt) {
      current.lastSearchedAt = event.startedAt
      current.sampleKeyword = keyword || '—'
      current.sampleTitle = event.windowTitle
    }
    engines.set(info.engine, current)
    const trend = daily.get(activityDateKey(new Date(event.startedAt)))
    if (trend) {
      trend.searches += 1
      trend.durationSeconds += event.durationSeconds
    }
  })
  const items = [...engines.values()].map((item) => ({
    engine: item.engine,
    searches: item.searches,
    durationSeconds: item.durationSeconds,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    keywordCount: item.keywords.size,
    lastSearchedAt: item.lastSearchedAt,
    sampleKeyword: item.sampleKeyword,
    sampleTitle: item.sampleTitle,
  })).sort((left, right) => right.searches - left.searches || right.durationSeconds - left.durationSeconds)
  const acceptedEvents = scoped.filter((event) => {
    if (!isLikelySearchTitle(event.windowTitle)) return false
    if (!query) return true
    const info = searchInfoFromTitle(event.windowTitle)
    return [info.engine, info.keyword, event.windowTitle, event.deviceName, event.employeeName].filter(Boolean).join(' ').toLowerCase().includes(query)
  })
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        searches: acceptedEvents.length,
        engines: items.length,
        keywords: keywordKeys.size,
        devices: new Set(acceptedEvents.map((event) => event.deviceId)).size,
        users: new Set(acceptedEvents.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
        durationSeconds: acceptedEvents.reduce((total, event) => total + event.durationSeconds, 0),
      },
    },
  })
})

app.get('/api/behavior/print-report', requirePermission('audit:view'), requireMenu('behavior', '终端打印'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { jobs: 0, pages: 0, blocked: 0, failed: 0, printers: 0, devices: 0, users: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listPrintPolicyEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const printers = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, jobs: 0, pages: 0, blocked: 0 }]))
  scoped.forEach((event) => {
    const printer = String(event.detail?.printer || '未知打印机').trim() || '未知打印机'
    const pages = Math.max(0, Number(event.detail?.totalPages || 0))
    const current = printers.get(printer) || { printer, jobs: 0, pages: 0, blocked: 0, failed: 0, deviceIds: new Set(), employees: new Set(), documents: new Set(), lastJobAt: null, sampleDocument: '' }
    current.jobs += 1
    current.pages += pages
    if (event.eventType === 'blocked') current.blocked += 1
    if (event.eventType === 'failed') current.failed += 1
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (event.target) current.documents.add(event.target)
    if (!current.lastJobAt || event.createdAt > current.lastJobAt) {
      current.lastJobAt = event.createdAt
      current.sampleDocument = event.target || '打印任务'
    }
    printers.set(printer, current)
    const trend = daily.get(activityDateKey(new Date(event.createdAt)))
    if (trend) {
      trend.jobs += 1
      trend.pages += pages
      if (event.eventType === 'blocked' || event.eventType === 'failed') trend.blocked += 1
    }
  })
  const items = [...printers.values()].map((item) => ({
    printer: item.printer,
    jobs: item.jobs,
    pages: item.pages,
    blocked: item.blocked,
    failed: item.failed,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    documentCount: item.documents.size,
    lastJobAt: item.lastJobAt,
    sampleDocument: item.sampleDocument,
  })).sort((left, right) => right.jobs - left.jobs || right.pages - left.pages)
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        jobs: scoped.length,
        pages: scoped.reduce((total, event) => total + Math.max(0, Number(event.detail?.totalPages || 0)), 0),
        blocked: scoped.filter((event) => event.eventType === 'blocked').length,
        failed: scoped.filter((event) => event.eventType === 'failed').length,
        printers: items.length,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        users: new Set(scoped.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
      },
    },
  })
})

app.get('/api/behavior/file-report', requirePermission('audit:view'), requireMenu('behavior', '文件操作'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { operations: 0, created: 0, modified: 0, deleted: 0, size: 0, locations: 0, devices: 0, users: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listFileAuditPolicyEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .filter((event) => event.detail?.direction !== 'usb')
  const locationFor = (target) => {
    const pathValue = String(target || '').replace(/\\/g, '/').toLowerCase()
    if (pathValue.includes('/downloads/') || pathValue.includes('/下载/')) return '下载目录'
    if (pathValue.includes('/desktop/') || pathValue.includes('/桌面/')) return '桌面'
    if (pathValue.includes('/documents/') || pathValue.includes('/文档/')) return '文档目录'
    return '其他目录'
  }
  const locations = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, operations: 0, created: 0, modified: 0, deleted: 0, size: 0 }]))
  scoped.forEach((event) => {
    const location = locationFor(event.target)
    const changeType = String(event.detail?.changeType || 'other')
    const size = Math.max(0, Number(event.detail?.size || 0))
    const current = locations.get(location) || { location, operations: 0, created: 0, modified: 0, deleted: 0, size: 0, deviceIds: new Set(), employees: new Set(), files: new Set(), lastChangedAt: null, sampleFile: '' }
    current.operations += 1
    current.size += size
    if (changeType === 'created') current.created += 1
    else if (changeType === 'modified') current.modified += 1
    else if (changeType === 'deleted') current.deleted += 1
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (event.target) current.files.add(event.target)
    if (!current.lastChangedAt || event.createdAt > current.lastChangedAt) {
      current.lastChangedAt = event.createdAt
      current.sampleFile = event.target || '未知文件'
    }
    locations.set(location, current)
    const trend = daily.get(activityDateKey(new Date(event.createdAt)))
    if (trend) {
      trend.operations += 1
      trend.size += size
      if (changeType === 'created') trend.created += 1
      else if (changeType === 'modified') trend.modified += 1
      else if (changeType === 'deleted') trend.deleted += 1
    }
  })
  const items = [...locations.values()].map((item) => ({
    location: item.location,
    operations: item.operations,
    created: item.created,
    modified: item.modified,
    deleted: item.deleted,
    size: item.size,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    fileCount: item.files.size,
    lastChangedAt: item.lastChangedAt,
    sampleFile: item.sampleFile,
  })).sort((left, right) => right.operations - left.operations || right.size - left.size)
  const countType = (type) => scoped.filter((event) => event.detail?.changeType === type).length
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        operations: scoped.length,
        created: countType('created'),
        modified: countType('modified'),
        deleted: countType('deleted'),
        size: scoped.reduce((total, event) => total + Math.max(0, Number(event.detail?.size || 0)), 0),
        locations: items.length,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        users: new Set(scoped.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
      },
    },
  })
})

app.get('/api/behavior/usb-file-report', requirePermission('audit:view'), requireMenu('behavior', 'USB文件操作'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { operations: 0, created: 0, modified: 0, deleted: 0, size: 0, drives: 0, devices: 0, users: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listFileAuditPolicyEvents({ start, end, deviceIds: allowedDeviceIds, q: request.query.q, limit: 50000 })
  const scoped = raw
    .filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
    .filter((event) => event.detail?.direction === 'usb')
  const drives = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, operations: 0, created: 0, modified: 0, deleted: 0, size: 0 }]))
  scoped.forEach((event) => {
    const detail = event.detail || {}
    const driveLetter = String(detail.driveLetter || '').trim()
    const volumeLabel = String(detail.volumeLabel || '可移动磁盘').trim() || '可移动磁盘'
    const serial = String(detail.serial || '').trim()
    const driveKey = serial || `${driveLetter}|${volumeLabel}`
    const changeType = String(detail.changeType || 'other')
    const size = Math.max(0, Number(detail.size || 0))
    const current = drives.get(driveKey) || { driveKey, driveLetter, volumeLabel, serial, operations: 0, created: 0, modified: 0, deleted: 0, size: 0, deviceIds: new Set(), employees: new Set(), files: new Set(), lastChangedAt: null, sampleFile: '' }
    current.operations += 1
    current.size += size
    if (changeType === 'created') current.created += 1
    else if (changeType === 'modified') current.modified += 1
    else if (changeType === 'deleted') current.deleted += 1
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (event.target) current.files.add(event.target)
    if (!current.lastChangedAt || event.createdAt > current.lastChangedAt) {
      current.lastChangedAt = event.createdAt
      current.sampleFile = event.target || 'U盘文件'
    }
    drives.set(driveKey, current)
    const trend = daily.get(activityDateKey(new Date(event.createdAt)))
    if (trend) {
      trend.operations += 1
      trend.size += size
      if (changeType === 'created') trend.created += 1
      else if (changeType === 'modified') trend.modified += 1
      else if (changeType === 'deleted') trend.deleted += 1
    }
  })
  const items = [...drives.values()].map((item) => ({
    driveKey: item.driveKey,
    driveLetter: item.driveLetter,
    volumeLabel: item.volumeLabel,
    serial: item.serial,
    operations: item.operations,
    created: item.created,
    modified: item.modified,
    deleted: item.deleted,
    size: item.size,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    fileCount: item.files.size,
    lastChangedAt: item.lastChangedAt,
    sampleFile: item.sampleFile,
  })).sort((left, right) => right.operations - left.operations || right.size - left.size)
  const countType = (type) => scoped.filter((event) => event.detail?.changeType === type).length
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        operations: scoped.length,
        created: countType('created'),
        modified: countType('modified'),
        deleted: countType('deleted'),
        size: scoped.reduce((total, event) => total + Math.max(0, Number(event.detail?.size || 0)), 0),
        drives: items.length,
        devices: new Set(scoped.map((event) => event.deviceId)).size,
        users: new Set(scoped.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
      },
    },
  })
})

app.get('/api/behavior/ai-report', requirePermission('audit:view'), requireMenu('behavior', 'AI工具使用'), (request, response) => {
  const requestedDeviceIds = String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean)
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  if (!allowedDeviceIds.length) return response.json({ data: { days, items: [], dailyTrend: [], stats: { activities: 0, tools: 0, devices: 0, users: 0, durationSeconds: 0, webActivities: 0, desktopActivities: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listAuditActivityEvents({ start, end, deviceIds: allowedDeviceIds, limit: 50000 })
  const scoped = raw.filter((event) => canManageDevice(request.auth.user, getDeviceById(event.deviceId)))
  const query = String(request.query.q || '').trim().toLowerCase()
  const tools = new Map()
  const daily = new Map(dateKeys.map((date) => [date, { date, activities: 0, webActivities: 0, desktopActivities: 0, durationSeconds: 0 }]))
  const acceptedEvents = []
  scoped.forEach((event) => {
    const info = aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName)
    if (!info.isAI) return
    const searchable = [info.tool, info.kind, info.activityTitle, event.windowTitle, event.appName, event.deviceName, event.employeeName].filter(Boolean).join(' ').toLowerCase()
    if (query && !searchable.includes(query)) return
    acceptedEvents.push(event)
    const current = tools.get(info.tool) || { tool: info.tool, activities: 0, durationSeconds: 0, deviceIds: new Set(), employees: new Set(), kinds: new Set(), lastActiveAt: null, sampleTitle: '' }
    current.activities += 1
    current.durationSeconds += event.durationSeconds
    current.deviceIds.add(event.deviceId)
    if (event.employeeName) current.employees.add(event.employeeName)
    if (info.kind) current.kinds.add(info.kind)
    if (!current.lastActiveAt || event.startedAt > current.lastActiveAt) {
      current.lastActiveAt = event.startedAt
      current.sampleTitle = info.activityTitle || event.windowTitle
    }
    tools.set(info.tool, current)
    const trend = daily.get(activityDateKey(new Date(event.startedAt)))
    if (trend) {
      trend.activities += 1
      trend.durationSeconds += event.durationSeconds
      if (info.kind === '网页 AI') trend.webActivities += 1
      else trend.desktopActivities += 1
    }
  })
  const items = [...tools.values()].map((item) => ({
    tool: item.tool,
    activities: item.activities,
    durationSeconds: item.durationSeconds,
    deviceCount: item.deviceIds.size,
    userCount: item.employees.size,
    kind: item.kinds.size > 1 ? '网页 / 桌面' : ([...item.kinds][0] || '—'),
    lastActiveAt: item.lastActiveAt,
    sampleTitle: item.sampleTitle,
  })).sort((left, right) => right.activities - left.activities || right.durationSeconds - left.durationSeconds)
  response.json({
    data: {
      days,
      items,
      dailyTrend: [...daily.values()],
      stats: {
        activities: acceptedEvents.length,
        tools: items.length,
        devices: new Set(acceptedEvents.map((event) => event.deviceId)).size,
        users: new Set(acceptedEvents.filter((event) => event.employeeName).map((event) => event.employeeName)).size,
        durationSeconds: acceptedEvents.reduce((total, event) => total + event.durationSeconds, 0),
        webActivities: acceptedEvents.filter((event) => aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName).kind === '网页 AI').length,
        desktopActivities: acceptedEvents.filter((event) => aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName).kind === '桌面 AI').length,
      },
    },
  })
})

const OFFICE_CATEGORY_DEFINITIONS = [
  { key: 'office', label: '日常办公' },
  { key: 'development', label: '开发工具' },
  { key: 'design', label: '设计工具' },
  { key: 'ai', label: 'AI辅助' },
  { key: 'communication', label: '沟通协作' },
  { key: 'browser', label: '浏览器' },
  { key: 'media', label: '媒体娱乐' },
  { key: 'other', label: '其他应用' },
]
const OFFICE_CATEGORY_KEYS = new Set(OFFICE_CATEGORY_DEFINITIONS.map((item) => item.key))

const normalizeCustomApplicationPayload = (body) => {
  const name = String(body?.name || '').trim().slice(0, 80)
  const patterns = (Array.isArray(body?.patterns) ? body.patterns : String(body?.patterns || '').split(/[\n,，;；]+/))
    .map((pattern) => String(pattern).trim().slice(0, 160))
    .filter(Boolean)
  const category = String(body?.category || 'other').trim()
  if (!name) return { error: '应用名称不能为空' }
  if (!patterns.length) return { error: '请至少填写一个匹配规则' }
  if (!OFFICE_CATEGORY_KEYS.has(category)) return { error: '应用分类不正确' }
  return { name, patterns: [...new Set(patterns)], category, standard: Boolean(body?.standard), enabled: body?.enabled !== false }
}

const CUSTOM_APP_ANALYSIS_PROFILES = [
  { category: 'communication', keywords: ['wxwork', 'wecom', '企业微信', 'wechat', 'weixin', '微信', 'dingtalk', '钉钉', 'feishu', 'lark', '飞书', 'slack', 'teams', 'qq'], standard: false, reason: '检测到沟通协作类应用特征' },
  { category: 'development', keywords: ['vscode', 'visual studio', 'code.exe', 'idea', 'pycharm', 'webstorm', 'goland', 'jetbrains', 'github', 'git', 'terminal', 'postman', 'docker', '开发', '编程'], standard: true, reason: '检测到开发工具特征' },
  { category: 'design', keywords: ['figma', 'photoshop', 'illustrator', 'sketch', 'autocad', 'blender', '设计'], standard: true, reason: '检测到设计工具特征' },
  { category: 'ai', keywords: ['chatgpt', 'deepseek', 'doubao', '豆包', 'kimi', 'claude', '通义千问', '千问', '元宝', 'copilot', 'ai助手', '人工智能'], standard: true, reason: '检测到 AI 辅助工具特征' },
  { category: 'office', keywords: ['winword', 'word', 'excel', 'powerpoint', 'wps', 'office', 'notion', '石墨', '文档', '表格', '演示'], standard: true, reason: '检测到日常办公应用特征' },
  { category: 'browser', keywords: ['chrome', 'edge', 'firefox', 'browser', '浏览器'], standard: false, reason: '检测到浏览器应用特征' },
  { category: 'media', keywords: ['steam', 'game', '游戏', 'video', '音乐', 'bilibili', 'youtube', 'netflix', '抖音', '剪映', 'potplayer'], standard: false, reason: '检测到媒体娱乐类应用特征' },
]

app.post('/api/custom-applications/analyze', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const name = String(request.body?.name || '').trim().slice(0, 80)
  const processName = String(request.body?.processName || '').trim().slice(0, 160)
  const usageType = String(request.body?.usageType || 'auto').trim()
  if (!name && !processName) return errorResponse(response, 400, 'VALIDATION_ERROR', '请先填写应用名称或进程名称')
  const haystack = `${name} ${processName}`.toLowerCase()
  const profile = CUSTOM_APP_ANALYSIS_PROFILES.find((candidate) => candidate.keywords.some((keyword) => haystack.includes(keyword)))
  const explicitCategory = OFFICE_CATEGORY_KEYS.has(usageType) ? usageType : null
  const category = explicitCategory || profile?.category || 'other'
  const standard = explicitCategory ? ['office', 'development', 'design', 'ai'].includes(category) : Boolean(profile?.standard)
  const patterns = [...new Set([processName, name, ...(profile?.keywords || []).filter((keyword) => haystack.includes(keyword)).slice(0, 3)].map((item) => String(item || '').trim()).filter(Boolean))]
  const confidence = explicitCategory ? 95 : profile ? 82 : name || processName ? 55 : 35
  const reason = explicitCategory ? `已按照用户选择的「${OFFICE_CATEGORY_DEFINITIONS.find((item) => item.key === category)?.label || category}」用途生成分类建议` : profile?.reason || '未发现明确的应用特征，建议人工确认分类和匹配规则'
  response.json({ data: { name: name || processName, patterns, category, standard, confidence, reason } })
})

app.get('/api/custom-applications/known-apps', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const query = String(request.query.q || '').trim().toLowerCase()
  const aggregate = new Map()
  listKnownApplicationCandidates().forEach((candidate) => {
    if (!canManageDevice(request.auth.user, getDeviceById(candidate.deviceId))) return
    const key = `${candidate.appName}|${candidate.processName}`
    const current = aggregate.get(key) || { appName: candidate.appName, processName: candidate.processName, useCount: 0, lastSeenAt: null }
    current.useCount += candidate.useCount
    if (!current.lastSeenAt || candidate.lastSeenAt > current.lastSeenAt) current.lastSeenAt = candidate.lastSeenAt
    aggregate.set(key, current)
  })
  const items = [...aggregate.values()]
    .filter((item) => !query || `${item.appName} ${item.processName}`.toLowerCase().includes(query))
    .sort((left, right) => right.useCount - left.useCount || String(right.lastSeenAt).localeCompare(String(left.lastSeenAt)))
    .slice(0, 100)
  response.json({ data: { items } })
})

app.get('/api/custom-applications', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const rules = listCustomApplicationRules()
  response.json({ data: { items: rules, stats: { total: rules.length, enabled: rules.filter((rule) => rule.enabled).length, standard: rules.filter((rule) => rule.standard).length, nonStandard: rules.filter((rule) => !rule.standard).length } } })
})

app.post('/api/custom-applications', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const payload = normalizeCustomApplicationPayload(request.body)
  if (payload.error) return errorResponse(response, 400, 'VALIDATION_ERROR', payload.error)
  if (listCustomApplicationRules().some((rule) => rule.name.toLowerCase() === payload.name.toLowerCase())) return errorResponse(response, 409, 'CUSTOM_APPLICATION_EXISTS', '自定义应用名称已存在')
  const rule = createCustomApplicationRule({ ...payload, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_CUSTOM_APPLICATION', targetType: 'custom_application', targetId: rule.id, detail: rule })
  response.status(201).json({ data: rule })
})

app.patch('/api/custom-applications/:id', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const existing = getCustomApplicationRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'CUSTOM_APPLICATION_NOT_FOUND', '自定义应用不存在')
  const payload = normalizeCustomApplicationPayload({ ...existing, ...request.body })
  if (payload.error) return errorResponse(response, 400, 'VALIDATION_ERROR', payload.error)
  if (listCustomApplicationRules().some((rule) => rule.id !== existing.id && rule.name.toLowerCase() === payload.name.toLowerCase())) return errorResponse(response, 409, 'CUSTOM_APPLICATION_EXISTS', '自定义应用名称已存在')
  const rule = updateCustomApplicationRule(existing.id, payload)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_CUSTOM_APPLICATION', targetType: 'custom_application', targetId: rule.id, detail: rule })
  response.json({ data: rule })
})

app.delete('/api/custom-applications/:id', requirePermission('audit:view'), requireMenu('behavior', '自定义应用'), (request, response) => {
  const existing = getCustomApplicationRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'CUSTOM_APPLICATION_NOT_FOUND', '自定义应用不存在')
  deleteCustomApplicationRule(existing.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_CUSTOM_APPLICATION', targetType: 'custom_application', targetId: existing.id, detail: { name: existing.name } })
  response.json({ data: { id: existing.id, deleted: true } })
})

const CUSTOM_URL_ANALYSIS_PROFILES = [
  { category: 'development', keywords: ['github.com', 'gitlab.com', 'gitee.com', 'stackoverflow.com', 'csdn.net', 'npmjs.com', 'developer.', '开发'], standard: true, reason: '检测到开发或代码托管网站特征' },
  { category: 'design', keywords: ['figma.com', 'canva.com', 'dribbble.com', 'behance.net', '设计'], standard: true, reason: '检测到设计类网站特征' },
  { category: 'ai', keywords: ['chatgpt.com', 'openai.com', 'deepseek.com', 'doubao.com', 'qianwen', 'kimi.com', 'claude.ai', 'gemini.google', 'yuanbao.tencent', 'AI工具'], standard: true, reason: '检测到 AI 工具网站特征' },
  { category: 'office', keywords: ['notion.so', 'docs.google.com', 'office.com', 'wps.cn', '石墨文档', '飞书文档', '文档', '表格'], standard: true, reason: '检测到日常办公网站特征' },
  { category: 'communication', keywords: ['feishu.cn', 'dingtalk.com', 'slack.com', 'teams.microsoft.com', 'mail.', 'outlook.', 'gmail.com', '邮箱', '沟通'], standard: false, reason: '检测到沟通邮件类网站特征' },
  { category: 'media', keywords: ['youtube.com', 'bilibili.com', 'netflix.com', 'douyin.com', 'tiktok.com', 'weibo.com', 'music.', 'video', '视频', '音乐', '游戏'], standard: false, reason: '检测到媒体娱乐类网站特征' },
  { category: 'browser', keywords: ['google.com', 'bing.com', 'baidu.com', 'sogou.com', '搜索', '浏览器'], standard: false, reason: '检测到搜索或浏览器类网站特征' },
]

const normalizeCustomUrlPayload = (body) => {
  const name = String(body?.name || '').trim().slice(0, 80)
  const domains = (Array.isArray(body?.domains) ? body.domains : String(body?.domains || '').split(/[\n,，;；]+/))
    .map((item) => String(item).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').slice(0, 200))
    .filter(Boolean)
  const category = String(body?.category || 'other').trim()
  if (!name) return { error: '网站名称不能为空' }
  if (!domains.length) return { error: '请至少填写一个网站域名' }
  if (!OFFICE_CATEGORY_KEYS.has(category)) return { error: '网站分类不正确' }
  return { name, domains: [...new Set(domains)], category, standard: Boolean(body?.standard), enabled: body?.enabled !== false }
}

const analyzeCustomUrl = (body) => {
  const name = String(body?.name || '').trim().slice(0, 80)
  const domainInput = String(body?.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const usageType = String(body?.usageType || 'auto').trim()
  if (!name && !domainInput) return { error: '请先填写网站名称或域名' }
  const haystack = `${name} ${domainInput}`.toLowerCase()
  const profile = CUSTOM_URL_ANALYSIS_PROFILES.find((candidate) => candidate.keywords.some((keyword) => haystack.includes(keyword)))
  const explicitCategory = OFFICE_CATEGORY_KEYS.has(usageType) ? usageType : null
  const category = explicitCategory || profile?.category || 'other'
  const standard = explicitCategory ? ['office', 'development', 'design', 'ai'].includes(category) : Boolean(profile?.standard)
  const detectedDomain = domainInput || haystack.match(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})/i)?.[1] || ''
  const patterns = [...new Set([detectedDomain, name].filter(Boolean))]
  return { name: name || detectedDomain, domains: patterns, category, standard, confidence: explicitCategory ? 95 : profile ? 82 : detectedDomain ? 60 : 45, reason: explicitCategory ? `已按照用户选择的「${OFFICE_CATEGORY_DEFINITIONS.find((item) => item.key === category)?.label || category}」用途生成分类建议` : profile?.reason || '未发现明确的网站特征，建议人工确认分类和域名' }
}

app.get('/api/custom-urls', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const rules = listCustomUrlRules()
  response.json({ data: { items: rules, stats: { total: rules.length, enabled: rules.filter((rule) => rule.enabled).length, standard: rules.filter((rule) => rule.standard).length, nonStandard: rules.filter((rule) => !rule.standard).length } } })
})

app.get('/api/custom-urls/known-sites', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const query = String(request.query.q || '').trim().toLowerCase()
  const aggregate = new Map()
  listBrowserActivityCandidates().forEach((candidate) => {
    if (!canManageDevice(request.auth.user, getDeviceById(candidate.deviceId))) return
    const domain = domainFromTitle(candidate.windowTitle)
    if (!domain) return
    const current = aggregate.get(domain) || { domain, useCount: 0, lastSeenAt: null, appName: candidate.appName }
    current.useCount += 1
    if (!current.lastSeenAt || candidate.startedAt > current.lastSeenAt) current.lastSeenAt = candidate.startedAt
    aggregate.set(domain, current)
  })
  const items = [...aggregate.values()].filter((item) => !query || item.domain.includes(query)).sort((left, right) => right.useCount - left.useCount || String(right.lastSeenAt).localeCompare(String(left.lastSeenAt))).slice(0, 100)
  response.json({ data: { items } })
})

app.post('/api/custom-urls/analyze', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const result = analyzeCustomUrl(request.body)
  if (result.error) return errorResponse(response, 400, 'VALIDATION_ERROR', result.error)
  response.json({ data: result })
})

app.post('/api/custom-urls', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const payload = normalizeCustomUrlPayload(request.body)
  if (payload.error) return errorResponse(response, 400, 'VALIDATION_ERROR', payload.error)
  if (listCustomUrlRules().some((rule) => rule.name.toLowerCase() === payload.name.toLowerCase())) return errorResponse(response, 409, 'CUSTOM_URL_EXISTS', '自定义网址名称已存在')
  const rule = createCustomUrlRule({ ...payload, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_CUSTOM_URL', targetType: 'custom_url', targetId: rule.id, detail: rule })
  response.status(201).json({ data: rule })
})

app.patch('/api/custom-urls/:id', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const existing = getCustomUrlRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'CUSTOM_URL_NOT_FOUND', '自定义网址不存在')
  const payload = normalizeCustomUrlPayload({ ...existing, ...request.body })
  if (payload.error) return errorResponse(response, 400, 'VALIDATION_ERROR', payload.error)
  if (listCustomUrlRules().some((rule) => rule.id !== existing.id && rule.name.toLowerCase() === payload.name.toLowerCase())) return errorResponse(response, 409, 'CUSTOM_URL_EXISTS', '自定义网址名称已存在')
  const rule = updateCustomUrlRule(existing.id, payload)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_CUSTOM_URL', targetType: 'custom_url', targetId: rule.id, detail: rule })
  response.json({ data: rule })
})

app.delete('/api/custom-urls/:id', requirePermission('audit:view'), requireMenu('behavior', '自定义网址'), (request, response) => {
  const existing = getCustomUrlRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'CUSTOM_URL_NOT_FOUND', '自定义网址不存在')
  deleteCustomUrlRule(existing.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_CUSTOM_URL', targetType: 'custom_url', targetId: existing.id, detail: { name: existing.name } })
  response.json({ data: { id: existing.id, deleted: true } })
})

app.get('/api/behavior/office-standard', requirePermission('audit:view'), requireMenu('behavior', '办公应用标准'), (request, response) => {
  const requestedDeviceIds = [...new Set(String(request.query.deviceIds || '').split(',').map((id) => id.trim()).filter(Boolean))]
  const allowedDeviceIds = requestedDeviceIds.filter((deviceId) => canManageDevice(request.auth.user, getDeviceById(deviceId)))
  const days = Math.min(Math.max(Number(request.query.days || 7), 1), 90)
  const config = getOfficeApplicationStandard()
  if (!allowedDeviceIds.length) return response.json({ data: { days, config, items: [], dailyTrend: [], categoryTotals: [], stats: { devices: 0, compliantDevices: 0, overallRate: 0, standardSeconds: 0, totalSeconds: 0 } } })
  const dateKeys = recentShanghaiDates(days)
  const start = new Date(`${dateKeys[0]}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(`${dateKeys[dateKeys.length - 1]}T00:00:00+08:00`).getTime() + 86400000).toISOString()
  const raw = listAuditActivityEvents({ start, end, deviceIds: allowedDeviceIds, limit: 50000 })
  const aggregate = new Map(allowedDeviceIds.map((deviceId) => {
    const device = getDeviceById(deviceId)
    const presence = getDevicePresence(deviceId)
    return [deviceId, {
      id: deviceId,
      deviceName: device?.name || deviceId,
      employeeName: presence?.displayName || null,
      totalSeconds: 0,
      standardSeconds: 0,
      categorySeconds: Object.fromEntries(OFFICE_CATEGORY_DEFINITIONS.map((item) => [item.key, 0])),
    }]
  }))
  const daily = new Map(dateKeys.map((date) => [date, { date, standardSeconds: 0, totalSeconds: 0, rate: 0 }]))
  const standardCategories = new Set(config.standardCategories.filter((key) => OFFICE_CATEGORY_KEYS.has(key)))
  const customRules = listCustomApplicationRules()
  const customUrlRules = listCustomUrlRules()
  raw.forEach((event) => {
    if (event.active === 0 || !canManageDevice(request.auth.user, getDeviceById(event.deviceId))) return
    const current = aggregate.get(event.deviceId)
    if (!current) return
    const urlRule = event.category === 'browser' ? matchCustomUrlRule(event, customUrlRules) : null
    const customRule = matchCustomApplicationRule(event, customRules)
    const ai = aiToolInfoFromEvent(event.windowTitle, event.appName, event.processName)
    const category = urlRule ? urlRule.category : customRule ? customRule.category : ai.isAI ? 'ai' : OFFICE_CATEGORY_KEYS.has(event.category) ? event.category : 'other'
    const isStandard = urlRule ? urlRule.standard : customRule ? customRule.standard : standardCategories.has(category)
    const seconds = Math.max(0, Number(event.durationSeconds || 0))
    current.totalSeconds += seconds
    current.categorySeconds[category] += seconds
    if (isStandard) current.standardSeconds += seconds
    const trend = daily.get(activityDateKey(new Date(event.startedAt)))
    if (trend) {
      trend.totalSeconds += seconds
      if (isStandard) trend.standardSeconds += seconds
    }
  })
  const items = [...aggregate.values()].map((item) => {
    const complianceRate = item.totalSeconds > 0 ? Math.round((item.standardSeconds / item.totalSeconds) * 1000) / 10 : 0
    return {
      ...item,
      complianceRate,
      status: item.totalSeconds === 0 ? 'insufficient' : complianceRate >= config.threshold ? 'compliant' : 'below',
      topCategories: Object.entries(item.categorySeconds).sort((left, right) => right[1] - left[1]).slice(0, 3).map(([key, seconds]) => ({ key, seconds })),
    }
  }).sort((left, right) => left.complianceRate - right.complianceRate || right.totalSeconds - left.totalSeconds)
  const categoryTotals = OFFICE_CATEGORY_DEFINITIONS.map((definition) => ({
    ...definition,
    seconds: items.reduce((total, item) => total + Number(item.categorySeconds[definition.key] || 0), 0),
    standard: standardCategories.has(definition.key),
  }))
  const totalSeconds = items.reduce((total, item) => total + item.totalSeconds, 0)
  const standardSeconds = items.reduce((total, item) => total + item.standardSeconds, 0)
  const dailyTrend = [...daily.values()].map((item) => ({ ...item, rate: item.totalSeconds > 0 ? Math.round((item.standardSeconds / item.totalSeconds) * 1000) / 10 : 0 }))
  response.json({
    data: {
      days,
      config,
      items,
      dailyTrend,
      categoryTotals,
      stats: {
        devices: items.length,
        compliantDevices: items.filter((item) => item.status === 'compliant').length,
        overallRate: totalSeconds > 0 ? Math.round((standardSeconds / totalSeconds) * 1000) / 10 : 0,
        standardSeconds,
        totalSeconds,
      },
    },
  })
})

app.put('/api/behavior/office-standard', requirePermission('audit:view'), requireMenu('behavior', '办公应用标准'), (request, response) => {
  const threshold = Number(request.body?.threshold)
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) return errorResponse(response, 400, 'VALIDATION_ERROR', '达标率必须在 0 到 100 之间')
  const standardCategories = Array.isArray(request.body?.standardCategories) ? [...new Set(request.body.standardCategories.map(String).filter((key) => OFFICE_CATEGORY_KEYS.has(key)))] : []
  if (!standardCategories.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个标准应用分类')
  const config = updateOfficeApplicationStandard({ threshold, standardCategories })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_OFFICE_APPLICATION_STANDARD', targetType: 'system_setting', targetId: 'office-application-standard', detail: config })
  response.json({ data: { config } })
})

app.get('/api/devices/:id/commands', requireRole('super_admin', 'admin'), requireClientWorkspace, requireScopedDevice, (request, response) => {
  const device = getDeviceById(request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  const presence = getDevicePresence(device.id)
  if (presence && !presence.active) return errorResponse(response, 409, 'EMPLOYEE_LOGGED_OUT', '员工已退出登录，终端信息已停止展示')
  response.json({ data: { commands: listAgentCommands(device.id, request.query.limit) } })
})

app.post('/api/devices/:id/commands', requirePermission('client:manage'), requireClientWorkspace, requireScopedDevice, (request, response) => {
  const device = getDeviceById(request.params.id)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  const presence = getDevicePresence(device.id)
  if (presence && !presence.active) return errorResponse(response, 409, 'EMPLOYEE_LOGGED_OUT', '员工已退出登录，终端信息已停止展示')
  const type = String(request.body?.type || '')
  if (!AGENT_COMMAND_TYPES.has(type)) return errorResponse(response, 400, 'VALIDATION_ERROR', '不支持的远程指令')
  let payload = {}
  if (type === 'notify') {
    const title = String(request.body?.payload?.title || '安企神管理端提醒').trim().slice(0, 100)
    const message = String(request.body?.payload?.message || '').trim().slice(0, 2000)
    if (!message) return errorResponse(response, 400, 'VALIDATION_ERROR', '提醒消息内容不能为空')
    payload = { title: title || '安企神管理端提醒', message }
  } else if (type === 'file-list' || type === 'file-download') {
    const path = String(request.body?.payload?.path || '').trim().slice(0, 1000)
    if (!path) return errorResponse(response, 400, 'VALIDATION_ERROR', '文件路径不能为空')
    payload = { path }
  } else if (type === 'file-upload') {
    const path = String(request.body?.payload?.path || '').trim().slice(0, 1000)
    const fileName = String(request.body?.payload?.fileName || '').trim().slice(0, 255)
    const contentBase64 = String(request.body?.payload?.contentBase64 || '')
    if (!path || !fileName) return errorResponse(response, 400, 'VALIDATION_ERROR', '上传路径和文件名不能为空')
    if (!contentBase64 || contentBase64.length > 1_500_000) return errorResponse(response, 400, 'VALIDATION_ERROR', '上传文件超过 1MB 或内容为空')
    payload = { path, fileName, contentBase64 }
  }
  const agent = db.prepare('SELECT agent_token_hash FROM devices WHERE id = ?').get(device.id)
  if (!agent?.agent_token_hash) return errorResponse(response, 409, 'AGENT_NOT_CONNECTED', '当前客户端尚未接入 Agent，无法下发指令')
  if (!device.online) return errorResponse(response, 409, 'DEVICE_OFFLINE', '当前客户端离线，暂时无法下发指令')
  const command = createAgentCommand({
    deviceId: device.id,
    type,
    payload,
    createdBy: request.auth.user.id,
    expiresAt: new Date(Date.now() + agentCommandTtlMs(type)).toISOString(),
  })
  recordOperation({
    userId: request.auth.user.id,
    action: 'CREATE_AGENT_COMMAND',
    targetType: 'device',
    targetId: device.id,
    detail: { commandId: command.id, type, ...(type === 'notify' ? { message: payload.message } : {}) },
  })
  const pushed = notifyAgent(device.id, { type: 'command', commandId: command.id, commandType: command.type })
  response.status(201).json({ data: command, meta: { pushed, transport: pushed ? 'websocket' : 'polling' } })
})

app.delete('/api/devices/:id', requirePermission('client:manage'), requireClientWorkspace, requireScopedDevice, (request, response) => {
  const deleted = deleteDevice(request.params.id)
  if (!deleted) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '员工终端不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_DEVICE', targetType: 'device', targetId: deleted.id, detail: deleted })
  response.json({ data: deleted })
})

app.post('/api/devices', requirePermission('client:manage'), requireClientWorkspace, (request, response) => {
  const name = String(request.body?.name || '').trim()
  const departmentId = String(request.body?.departmentId || '')
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '客户端名称不能为空')
  if (!departmentId || !getDepartmentById(departmentId)) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效部门')
  if (!canManageDepartment(request.auth.user, departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '目标部门不在当前管理员管辖范围内')
  const device = createDevice({ ...request.body, name, departmentId })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_DEVICE', targetType: 'device', targetId: device.id, detail: { name, departmentId } })
  response.status(201).json({ data: device })
})

app.patch('/api/devices/:id', requirePermission('client:manage'), requireClientWorkspace, requireScopedDevice, (request, response) => {
  const device = updateDevice(request.params.id, request.body || {})
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '设备不存在')
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_DEVICE', targetType: 'device', targetId: device.id, detail: request.body })
  response.json({ data: device })
})

app.get('/api/admin/employees', requirePermission('employee:manage'), requireMenu('system', '账户管理'), (request, response) => {
  const employees = listEmployeeUsers().filter((employee) => canManageEmployeeUser(request.auth.user, employee))
  response.json({ data: employees })
})

app.post('/api/admin/employees', requirePermission('employee:manage'), requireMenu('system', '账户管理'), (request, response) => {
  const username = String(request.body?.username || '').trim().toLowerCase()
  const displayName = String(request.body?.displayName || '').trim()
  const employeeNo = String(request.body?.employeeNo || '').trim()
  const departmentId = String(request.body?.departmentId || '')
  const password = String(request.body?.password || '')
  const monthlySalary = Number(request.body?.monthlySalary || 0)
  if (!/^[a-z0-9._-]{3,32}$/i.test(username)) return errorResponse(response, 400, 'VALIDATION_ERROR', '员工账号格式不正确')
  if (!displayName) return errorResponse(response, 400, 'VALIDATION_ERROR', '请输入员工姓名')
  if (!getDepartmentById(departmentId) || departmentId === 'company') return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择员工所属岗位')
  if (!canManageDepartment(request.auth.user, departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该岗位不在当前管理员管辖范围内')
  if (password.length < 8) return errorResponse(response, 400, 'VALIDATION_ERROR', '初始密码至少需要 8 个字符')
  if (!Number.isFinite(monthlySalary) || monthlySalary < 0) return errorResponse(response, 400, 'VALIDATION_ERROR', '月薪必须是非负数字')
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) return errorResponse(response, 409, 'USERNAME_EXISTS', '该员工账号已存在')
  const employee = createEmployeeUser({ username, displayName, employeeNo, departmentId, password, monthlySalary })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_EMPLOYEE_USER', targetType: 'user', targetId: employee.id, detail: { username, displayName, employeeNo, departmentId } })
  response.status(201).json({ data: employee })
})

app.patch('/api/admin/employees/:id', requirePermission('employee:manage'), requireMenu('system', '账户管理'), (request, response) => {
  const existing = getEmployeeUserById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'EMPLOYEE_NOT_FOUND', '员工账号不存在')
  if (!canManageEmployeeUser(request.auth.user, existing)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const displayName = request.body?.displayName !== undefined ? String(request.body.displayName).trim() : undefined
  const employeeNo = request.body?.employeeNo !== undefined ? String(request.body.employeeNo).trim() : undefined
  const departmentId = request.body?.departmentId !== undefined ? String(request.body.departmentId || '') : undefined
  const active = request.body?.active !== undefined ? Boolean(request.body.active) : undefined
  const monthlySalary = request.body?.monthlySalary !== undefined ? Number(request.body.monthlySalary) : undefined
  if (displayName !== undefined && !displayName) return errorResponse(response, 400, 'VALIDATION_ERROR', '员工姓名不能为空')
  if (departmentId !== undefined && (!getDepartmentById(departmentId) || departmentId === 'company')) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效岗位')
  if (departmentId !== undefined && !canManageDepartment(request.auth.user, departmentId)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '目标岗位不在当前管理员管辖范围内')
  if (monthlySalary !== undefined && (!Number.isFinite(monthlySalary) || monthlySalary < 0)) return errorResponse(response, 400, 'VALIDATION_ERROR', '月薪必须是非负数字')
  const employee = updateEmployeeUser(existing.id, { displayName, employeeNo, departmentId, active, monthlySalary })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_EMPLOYEE_USER', targetType: 'user', targetId: employee.id, detail: { displayName, employeeNo, departmentId, active, monthlySalary } })
  response.json({ data: employee })
})

app.post('/api/admin/employees/:id/reset-password', requirePermission('employee:manage'), requireMenu('system', '账户管理'), (request, response) => {
  const password = String(request.body?.password || '')
  const complexityError = validatePasswordComplexity(password)
  if (complexityError) return errorResponse(response, 400, 'WEAK_PASSWORD', complexityError)
  if (password.length < 8) return errorResponse(response, 400, 'VALIDATION_ERROR', '新密码至少需要 8 个字符')
  const employee = getEmployeeUserById(request.params.id)
  if (!employee) return errorResponse(response, 404, 'EMPLOYEE_NOT_FOUND', '员工账号不存在')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  resetAdminUserPassword(employee.id, password)
  recordOperation({ userId: request.auth.user.id, action: 'RESET_EMPLOYEE_PASSWORD', targetType: 'user', targetId: employee.id })
  response.json({ data: { id: employee.id, reset: true } })
})

app.delete('/api/admin/employees/:id', requirePermission('employee:manage'), requireMenu('system', '账户管理'), (request, response) => {
  const employee = getEmployeeUserById(request.params.id)
  if (!employee) return errorResponse(response, 404, 'EMPLOYEE_NOT_FOUND', '员工账号不存在')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  deleteEmployeeUser(employee.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_EMPLOYEE_USER', targetType: 'user', targetId: employee.id, detail: { username: employee.username } })
  response.json({ data: { id: employee.id, deleted: true } })
})

app.get('/api/admin/users', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  response.json({ data: listAdminUsers() })
})

app.post('/api/admin/users', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const username = String(request.body?.username || '').trim().toLowerCase()
  const displayName = String(request.body?.displayName || '').trim()
  const role = String(request.body?.role || 'admin').trim()
  const password = String(request.body?.password || '')
  if (!/^[a-z0-9._-]{3,32}$/i.test(username)) return errorResponse(response, 400, 'VALIDATION_ERROR', '账号需为 3-32 位字母、数字、点、下划线或短横线')
  if (!displayName) return errorResponse(response, 400, 'VALIDATION_ERROR', '请输入管理员名称')
  if (!getRoleByCode(role)) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效角色')
  const complexityError = validatePasswordComplexity(password)
  if (complexityError) return errorResponse(response, 400, 'WEAK_PASSWORD', complexityError)
  if (password.length < 8) return errorResponse(response, 400, 'VALIDATION_ERROR', '初始密码至少需要 8 个字符')
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return errorResponse(response, 409, 'USERNAME_EXISTS', '该管理员账号已存在')
  }
  const user = createAdminUser({
    username, displayName, role, password,
    allDepartments: request.body?.allDepartments !== false,
    managedDepartments: Array.isArray(request.body?.managedDepartments) ? request.body.managedDepartments : [],
    managedEmployees: Array.isArray(request.body?.managedEmployees) ? request.body.managedEmployees : [],
    managedDevices: Array.isArray(request.body?.managedDevices) ? request.body.managedDevices : [],
    allMenus: request.body?.allMenus !== false,
    menuPermissions: Array.isArray(request.body?.menuPermissions) ? request.body.menuPermissions : [],
    mustChangePassword: Boolean(request.body?.mustChangePassword),
    validUntil: request.body?.validUntil || null,
  })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_ADMIN_USER', targetType: 'user', targetId: user.id, detail: { username, displayName, role } })
  response.status(201).json({ data: user })
})

app.patch('/api/admin/users/:id', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const existing = getAdminUserById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'USER_NOT_FOUND', '管理员账号不存在')
  const displayName = request.body?.displayName !== undefined ? String(request.body.displayName).trim() : undefined
  const role = request.body?.role !== undefined ? String(request.body.role).trim() : undefined
  const active = request.body?.active !== undefined ? Boolean(request.body.active) : undefined
  const allDepartments = request.body?.allDepartments !== undefined ? Boolean(request.body.allDepartments) : undefined
  const managedDepartments = Array.isArray(request.body?.managedDepartments) ? request.body.managedDepartments : undefined
  const managedEmployees = Array.isArray(request.body?.managedEmployees) ? request.body.managedEmployees : undefined
  const managedDevices = Array.isArray(request.body?.managedDevices) ? request.body.managedDevices : undefined
  const allMenus = request.body?.allMenus !== undefined ? Boolean(request.body.allMenus) : undefined
  const menuPermissions = Array.isArray(request.body?.menuPermissions) ? request.body.menuPermissions : undefined
  const mustChangePassword = request.body?.mustChangePassword !== undefined ? Boolean(request.body.mustChangePassword) : undefined
  const validUntil = request.body?.validUntil !== undefined ? (request.body.validUntil || null) : undefined
  if (displayName !== undefined && !displayName) return errorResponse(response, 400, 'VALIDATION_ERROR', '管理员名称不能为空')
  if (role !== undefined && !getRoleByCode(role)) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效角色')
  if (request.params.id === request.auth.user.id && active === false) {
    return errorResponse(response, 400, 'PROTECTED_USER', '不能禁用当前登录账号')
  }
  const removingSuperAdmin = existing.role === 'super_admin'
    && ((role !== undefined && role !== 'super_admin') || active === false)
  if (removingSuperAdmin && countActiveSuperAdmins() <= 1) {
    return errorResponse(response, 400, 'LAST_SUPER_ADMIN', '必须至少保留一个可用的超级管理员')
  }
  const user = updateAdminUser(request.params.id, { displayName, role, active, allDepartments, managedDepartments, managedEmployees, managedDevices, allMenus, menuPermissions, mustChangePassword, validUntil })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_ADMIN_USER', targetType: 'user', targetId: user.id, detail: { displayName, role, active } })
  response.json({ data: user })
})

app.post('/api/admin/users/:id/reset-password', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const password = String(request.body?.password || '')
  const complexityError = validatePasswordComplexity(password)
  if (complexityError) return errorResponse(response, 400, 'WEAK_PASSWORD', complexityError)
  if (password.length < 8) return errorResponse(response, 400, 'VALIDATION_ERROR', '新密码至少需要 8 个字符')
  const user = resetAdminUserPassword(request.params.id, password)
  if (!user) return errorResponse(response, 404, 'USER_NOT_FOUND', '管理员账号不存在')
  recordOperation({ userId: request.auth.user.id, action: 'RESET_ADMIN_PASSWORD', targetType: 'user', targetId: user.id })
  response.json({ data: { id: user.id, reset: true } })
})

app.delete('/api/admin/users/:id', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  if (request.params.id === request.auth.user.id) {
    return errorResponse(response, 400, 'PROTECTED_USER', '不能删除当前登录账号')
  }
  const existing = getAdminUserById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'USER_NOT_FOUND', '管理员账号不存在')
  if (existing.role === 'super_admin' && countActiveSuperAdmins() <= 1) {
    return errorResponse(response, 400, 'LAST_SUPER_ADMIN', '必须至少保留一个可用的超级管理员')
  }
  deleteAdminUser(existing.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_ADMIN_USER', targetType: 'user', targetId: existing.id, detail: { username: existing.username } })
  response.json({ data: { id: existing.id, deleted: true } })
})

app.patch('/api/admin/users/:id/lock', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const existing = getAdminUserById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'USER_NOT_FOUND', '管理员账号不存在')
  if (request.params.id === request.auth.user.id) return errorResponse(response, 400, 'PROTECTED_USER', '不能锁定当前登录账号')
  const lockedUntil = request.body?.locked ? new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString() : null
  const user = setAdminUserLock(existing.id, lockedUntil)
  recordOperation({ userId: request.auth.user.id, action: lockedUntil ? 'LOCK_ADMIN_USER' : 'UNLOCK_ADMIN_USER', targetType: 'user', targetId: existing.id })
  response.json({ data: user })
})

app.get('/api/admin/security-policy', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  response.json({ data: getSecurityPolicy() })
})

app.patch('/api/admin/security-policy', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const policy = updateSecurityPolicy(request.body || {})
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SECURITY_POLICY', targetType: 'system', targetId: 'security-policy', detail: policy })
  response.json({ data: policy })
})

const normalizeSystemConfigPayload = (body = {}) => {
  const companyName = sanitizeText(body.companyName, 100)
  const systemName = sanitizeText(body.systemName, 50)
  if (!companyName) throw new Error('请填写公司名称')
  if (!systemName) throw new Error('请填写系统名称')
  const supportEmail = sanitizeText(body.supportEmail, 200)
  if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) throw new Error('技术支持邮箱格式不正确')
  const integerInRange = (value, label, min, max) => {
    const number = Number(value)
    if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${label}应为 ${min}-${max} 的整数`)
    return number
  }
  return {
    companyName,
    systemName,
    loginSubtitle: sanitizeText(body.loginSubtitle, 120),
    loginNotice: sanitizeText(body.loginNotice, 500, { multiline: true }),
    supportEmail,
    supportPhone: sanitizeText(body.supportPhone, 80),
    presenceTimeoutSeconds: integerInRange(body.presenceTimeoutSeconds, '终端在线超时时间', 30, 600),
    operationLogRetentionDays: integerInRange(body.operationLogRetentionDays, '操作日志保留天数', 7, 3650),
    loginAuditRetentionDays: integerInRange(body.loginAuditRetentionDays, '登录审计保留天数', 7, 3650),
    activityRetentionDays: integerInRange(body.activityRetentionDays ?? 90, '活动与心跳保留天数', 7, 3650),
  }
}

app.get('/api/system-config', requireRole('super_admin', 'admin'), requireMenu('system', '系统配置'), (request, response) => {
  response.json({ data: { config: getSystemConfig(), maintenance: getSystemMaintenanceStats() } })
})

app.patch('/api/system-config', requireRole('super_admin', 'admin'), requireMenu('system', '系统配置'), (request, response) => {
  let payload
  try { payload = normalizeSystemConfigPayload(request.body) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const config = updateSystemConfig(payload)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SYSTEM_CONFIG', targetType: 'system', targetId: 'system-config', detail: { companyName: config.companyName, systemName: config.systemName, presenceTimeoutSeconds: config.presenceTimeoutSeconds } })
  response.json({ data: { config, maintenance: getSystemMaintenanceStats() } })
})

app.post('/api/system-config/cleanup', requireRole('super_admin', 'admin'), requireMenu('system', '系统配置'), (request, response) => {
  const scope = ['all', 'operation', 'login', 'activity'].includes(request.body?.scope) ? request.body.scope : 'all'
  const result = cleanupSystemData(scope)
  recordOperation({ userId: request.auth.user.id, action: 'CLEANUP_SYSTEM_DATA', targetType: 'system', targetId: 'maintenance', detail: { scope, operationLogs: result.operationLogs, loginAudits: result.loginAudits, activityEvents: result.activityEvents, agentHeartbeats: result.agentHeartbeats } })
  response.json({ data: { ...result, maintenance: getSystemMaintenanceStats() } })
})

app.get('/api/system-license', requireRole('super_admin', 'admin'), requireMenu('system', '系统授权'), (request, response) => {
  response.json({ data: getSystemLicense() })
})

app.patch('/api/system-license', requireRole('super_admin', 'admin'), requireMenu('system', '系统授权'), (request, response) => {
  const organization = sanitizeText(request.body?.organization, 200)
  const licenseKey = sanitizeText(request.body?.licenseKey, 200)
  if (!organization) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写授权单位')
  if (!licenseKey) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写授权码')
  const edition = ['trial', 'standard', 'professional', 'enterprise'].includes(request.body?.edition) ? request.body.edition : 'standard'
  const maxDevices = Number(request.body?.maxDevices)
  if (!Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100000) return errorResponse(response, 400, 'VALIDATION_ERROR', '授权终端数应为 1-100000 的整数')
  const expiresAt = new Date(request.body?.expiresAt)
  if (Number.isNaN(expiresAt.getTime())) return errorResponse(response, 400, 'VALIDATION_ERROR', '授权到期时间格式不正确')
  const license = updateSystemLicense({
    organization,
    licenseKey,
    edition,
    maxDevices,
    expiresAt: expiresAt.toISOString(),
    note: sanitizeText(request.body?.note, 500, { multiline: true }),
  })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_SYSTEM_LICENSE', targetType: 'system', targetId: 'system-license', detail: { organization, edition, maxDevices, expiresAt: license.license.expiresAt } })
  response.json({ data: license })
})

app.get('/api/admin/roles', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  response.json({ data: { roles: listRoles(), permissionCatalog: PERMISSION_CATALOG } })
})

app.patch('/api/admin/roles/:code', requireRole('super_admin'), requireMenu('system', '账户管理'), (request, response) => {
  const { code } = request.params
  if (code === 'super_admin') return errorResponse(response, 400, 'PROTECTED_ROLE', '超级管理员角色权限不可修改')
  if (!getRoleByCode(code)) return errorResponse(response, 404, 'ROLE_NOT_FOUND', '角色不存在')
  if (!Array.isArray(request.body?.permissions)) return errorResponse(response, 400, 'VALIDATION_ERROR', '权限列表格式不正确')
  const allowed = new Set(PERMISSION_CATALOG.map((permission) => permission.key))
  const permissions = [...new Set(request.body.permissions.map(String).filter((permission) => allowed.has(permission)))]
  const role = updateRolePermissions(code, permissions)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_ROLE_PERMISSIONS', targetType: 'role', targetId: code, detail: { permissions } })
  response.json({ data: role })
})

app.get('/api/password-reset/employees', requireRole('super_admin', 'admin'), requireMenu('toolbox', '密码重置'), (request, response) => {
  const employees = listEmployeeUsers().filter((employee) => canManageEmployeeUser(request.auth.user, employee)).map((employee) => ({
    id: employee.id,
    username: employee.username,
    displayName: employee.displayName,
    employeeNo: employee.employeeNo || null,
    departmentId: employee.departmentId || null,
    departmentName: employee.departmentName || '未分组',
    active: employee.active,
    mustChangePassword: employee.mustChangePassword,
    passwordChangedAt: employee.passwordChangedAt || null,
  }))
  response.json({ data: { employees } })
})

app.post('/api/password-reset/:id', requireRole('super_admin', 'admin'), requireMenu('toolbox', '密码重置'), (request, response) => {
  const employee = getEmployeeUserById(request.params.id)
  if (!employee) return errorResponse(response, 404, 'EMPLOYEE_NOT_FOUND', '员工账号不存在')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const password = String(request.body?.password || '')
  const complexityError = validatePasswordComplexity(password)
  if (complexityError) return errorResponse(response, 400, 'WEAK_PASSWORD', complexityError)
  if (password.length < 8) return errorResponse(response, 400, 'VALIDATION_ERROR', '新密码至少需要 8 个字符')
  resetAdminUserPassword(employee.id, password)
  const changedAt = new Date().toISOString()
  recordOperation({ userId: request.auth.user.id, action: 'RESET_EMPLOYEE_PASSWORD', targetType: 'user', targetId: employee.id, detail: { forceChange: true, module: 'password-reset' } })
  response.json({ data: { id: employee.id, reset: true, mustChangePassword: true, passwordChangedAt: changedAt } })
})

app.get('/api/password-reset/logs', requireRole('super_admin', 'admin'), requireMenu('toolbox', '密码重置'), (request, response) => {
  const rows = db.prepare(`SELECT o.id, o.target_id AS employee_id, o.created_at,
      employee.display_name AS employee_name, employee.username, department.name AS department_name,
      actor.display_name AS operator_name
    FROM operation_logs o
    LEFT JOIN users employee ON employee.id = o.target_id
    LEFT JOIN departments department ON department.id = employee.department_id
    LEFT JOIN users actor ON actor.id = o.user_id
    WHERE o.action = 'RESET_EMPLOYEE_PASSWORD'
    ORDER BY o.created_at DESC
    LIMIT 100`).all().filter((row) => canManageEmployeeUser(request.auth.user, getEmployeeUserById(row.employee_id)))
  response.json({ data: rows.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name || '已删除员工',
    username: row.username || null,
    departmentName: row.department_name || '未分组',
    operatorName: row.operator_name || '系统管理员',
    createdAt: row.created_at,
  })) })
})

const INFORMATION_COLLECTION_FIELDS = new Set(['basic', 'hardware', 'software', 'account', 'network', 'files'])

const filterInformationCollectionForUser = (collection, user) => {
  const recipients = collection.recipients.filter((recipient) => canManageEmployeeUser(user, getEmployeeUserById(recipient.employeeUserId)))
  return recipients.length ? { ...collection, recipients, recipientCount: recipients.length, submittedCount: recipients.filter((recipient) => recipient.status === 'submitted').length, pendingCount: recipients.filter((recipient) => recipient.status !== 'submitted').length } : null
}

const buildInformationCollectionSnapshot = ({ employee, departmentName, device, fields }) => {
  const collectedAt = new Date().toISOString()
  const values = {}
  if (fields.includes('basic')) values.basic = {
    employeeName: employee.displayName,
    employeeNo: employee.employeeNo || '',
    username: employee.username,
    departmentName,
    collectedAt,
    source: '员工登录账号自动带入',
  }
  if (fields.includes('hardware')) values.hardware = {
    computerName: device?.computerName || device?.name || '未识别',
    manufacturer: device?.manufacturer || '未识别',
    model: device?.model || '未识别',
    operatingSystem: device?.os || '未识别',
    processor: device?.processor || '未识别',
    physicalCores: device?.processorPhysicalCores || null,
    logicalProcessors: device?.processorLogicalProcessors || null,
    memory: device?.memory || '未识别',
    graphics: device?.graphics || '未识别',
    storage: device?.storage || '未识别',
    lastBootAt: device?.lastBootAt || null,
    source: device ? '管理端已登记的 Agent 设备信息' : '当前账号未识别到在线 Agent 电脑',
  }
  if (fields.includes('software')) values.software = {
    operatingSystem: device?.os || '未识别',
    agentVersion: device?.agentVersion || '未识别',
    capabilities: device?.capabilities || [],
    inventoryStatus: device ? 'waiting_desktop_agent' : 'device_not_found',
    note: device ? '桌面 Agent 接入后会自动补充已安装软件清单' : '未识别到当前员工电脑',
  }
  if (fields.includes('account')) values.account = {
    loginAccount: employee.username,
    employeeNo: employee.employeeNo || '',
    role: '员工',
    operatingSystemAccount: device?.computerName ? `${device.computerName} 当前登录账号` : '未识别',
    collectedAt,
  }
  if (fields.includes('network')) values.network = {
    localIp: device?.ip || '未识别',
    accessIp: device?.accessIp || '未识别',
    mac: device?.mac || '未识别',
    networkType: device?.networkType || '未识别',
    online: Boolean(device?.online),
    lastSeenAt: device?.lastSeenAt || null,
  }
  if (fields.includes('files')) values.files = {
    diskSummary: device?.storage || '未识别',
    opticalDrives: device?.opticalDrives || [],
    auxiliaryDevices: device?.auxiliaryDevices || [],
    note: '文件收集仅保留磁盘和存储概况，不读取员工个人文件内容',
  }
  return values
}

app.get('/api/information-collections', requireRole('super_admin', 'admin'), requireMenu('toolbox', '信息收集'), (request, response) => {
  const items = listInformationCollections({ limit: request.query.limit })
    .map((collection) => filterInformationCollectionForUser(collection, request.auth.user))
    .filter(Boolean)
  response.json({ data: { items } })
})

app.post('/api/information-collections', requireRole('super_admin', 'admin'), requireMenu('toolbox', '信息收集'), (request, response) => {
  const title = sanitizeText(request.body?.title, 100)
  const description = sanitizeText(request.body?.description, 2000, { multiline: true })
  const fields = [...new Set((Array.isArray(request.body?.fields) ? request.body.fields : []).map(String).filter((field) => INFORMATION_COLLECTION_FIELDS.has(field)))]
  const departmentIds = Array.isArray(request.body?.departmentIds) ? request.body.departmentIds.map(String) : []
  const employeeIds = Array.isArray(request.body?.employeeIds) ? request.body.employeeIds.map(String) : []
  const dueAtValue = String(request.body?.dueAt || '').trim()
  const dueAt = dueAtValue ? new Date(dueAtValue) : null
  if (!title) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写收集任务名称')
  if (!fields.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个收集字段')
  if (!departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个部门或员工')
  if (dueAt && Number.isNaN(dueAt.getTime())) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间格式不正确')
  if (dueAt && dueAt.getTime() <= Date.now()) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间必须晚于当前时间')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => {
    const employee = getEmployeeUserById(id)
    return !employee || !canManageEmployeeUser(request.auth.user, employee)
  })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '信息收集只能选择管辖范围内的员工账号')
  const resolved = resolveFileDistributionRecipients(departmentIds, employeeIds)
  if (!resolved.userIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '选择范围内没有可用员工账号')
  const collection = createInformationCollection({
    title,
    description,
    fields,
    dueAt: dueAt ? dueAt.toISOString() : null,
    createdBy: request.auth.user.id,
    senderName: request.auth.user.displayName,
    employeeUserIds: resolved.userIds,
  })
  resolved.userIds.forEach((employeeUserId) => notifyEmployeePortal(employeeUserId, { type: 'information-collection-received', collectionId: collection.id, title }))
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_INFORMATION_COLLECTION', targetType: 'information_collection', targetId: collection.id, detail: { title, fields, recipientCount: resolved.userIds.length } })
  response.status(201).json({ data: collection })
})

app.delete('/api/information-collections/:id', requireRole('super_admin', 'admin'), requireMenu('toolbox', '信息收集'), (request, response) => {
  const collection = getInformationCollectionById(request.params.id)
  if (!collection) return errorResponse(response, 404, 'INFORMATION_COLLECTION_NOT_FOUND', '信息收集任务不存在')
  if (!collection.recipients.every((recipient) => canManageEmployeeUser(request.auth.user, getEmployeeUserById(recipient.employeeUserId)))) {
    return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该任务包含管辖范围外的员工，不能删除')
  }
  deleteInformationCollection(collection.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_INFORMATION_COLLECTION', targetType: 'information_collection', targetId: collection.id, detail: { title: collection.title } })
  response.json({ data: { id: collection.id, deleted: true } })
})

const QUESTIONNAIRE_TYPES = new Set(['single', 'multiple', 'text', 'rating'])

const filterQuestionnaireForUser = (questionnaire, user) => {
  const recipients = questionnaire.recipients.filter((recipient) => canManageEmployeeUser(user, getEmployeeUserById(recipient.employeeUserId)))
  if (!recipients.length) return null
  return {
    ...questionnaire,
    recipients,
    recipientCount: recipients.length,
    submittedCount: recipients.filter((recipient) => recipient.status === 'submitted').length,
    pendingCount: recipients.filter((recipient) => recipient.status !== 'submitted').length,
    questionStats: summarizeQuestionnaireQuestions(questionnaire.questions, recipients),
  }
}

const normalizeQuestionnaireQuestions = (rawQuestions) => {
  if (!Array.isArray(rawQuestions) || rawQuestions.length < 1) throw new Error('请至少添加一道题目')
  if (rawQuestions.length > 30) throw new Error('一份问卷最多添加 30 道题目')
  return rawQuestions.map((rawQuestion, index) => {
    const title = sanitizeText(rawQuestion?.title, 200)
    const type = QUESTIONNAIRE_TYPES.has(rawQuestion?.type) ? rawQuestion.type : 'single'
    const options = type === 'single' || type === 'multiple'
      ? [...new Set((Array.isArray(rawQuestion?.options) ? rawQuestion.options : []).map((option) => sanitizeText(option, 120)).filter(Boolean))].slice(0, 20)
      : []
    if (!title) throw new Error(`第 ${index + 1} 题缺少题目名称`)
    if ((type === 'single' || type === 'multiple') && options.length < 2) throw new Error(`第 ${index + 1} 题至少需要两个选项`)
    return { id: crypto.randomUUID(), title, type, required: Boolean(rawQuestion?.required), options }
  })
}

const validateQuestionnaireAnswers = (questions, rawAnswers) => {
  const source = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {}
  const answers = {}
  questions.forEach((question) => {
    const value = source[question.id]
    if (question.type === 'single' || question.type === 'multiple') {
      const selected = question.type === 'single'
        ? (value === undefined || value === null || value === '' ? '' : String(value))
        : [...new Set((Array.isArray(value) ? value : []).map(String))]
      if (selected && (question.type === 'single' ? !question.options.includes(selected) : selected.some((option) => !question.options.includes(option)))) {
        throw new Error(`「${question.title}」包含无效选项`)
      }
      if (question.required && (!selected || (Array.isArray(selected) && !selected.length))) throw new Error(`请回答「${question.title}」`)
      if (selected && (!Array.isArray(selected) || selected.length)) answers[question.id] = selected
      return
    }
    if (question.type === 'rating') {
      const rating = value === undefined || value === null || value === '' ? null : Number(value)
      if (question.required && rating === null) throw new Error(`请为「${question.title}」评分`)
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error(`「${question.title}」评分必须在 1 到 5 之间`)
      if (rating !== null) answers[question.id] = rating
      return
    }
    const text = sanitizeText(value, 2000, { multiline: true })
    if (question.required && !text) throw new Error(`请填写「${question.title}」`)
    if (text) answers[question.id] = text
  })
  return answers
}

app.get('/api/questionnaires', requireRole('super_admin', 'admin'), requireMenu('toolbox', '问卷调查'), (request, response) => {
  const items = listQuestionnaires({ limit: request.query.limit })
    .map((questionnaire) => filterQuestionnaireForUser(questionnaire, request.auth.user))
    .filter(Boolean)
  response.json({ data: { items } })
})

app.post('/api/questionnaires', requireRole('super_admin', 'admin'), requireMenu('toolbox', '问卷调查'), (request, response) => {
  const title = sanitizeText(request.body?.title, 100)
  const description = sanitizeText(request.body?.description, 2000, { multiline: true })
  const departmentIds = Array.isArray(request.body?.departmentIds) ? request.body.departmentIds.map(String) : []
  const employeeIds = Array.isArray(request.body?.employeeIds) ? request.body.employeeIds.map(String) : []
  const dueAtValue = String(request.body?.dueAt || '').trim()
  const dueAt = dueAtValue ? new Date(dueAtValue) : null
  if (!title) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写问卷名称')
  if (!departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个部门或员工')
  if (dueAt && Number.isNaN(dueAt.getTime())) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间格式不正确')
  if (dueAt && dueAt.getTime() <= Date.now()) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间必须晚于当前时间')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => {
    const employee = getEmployeeUserById(id)
    return !employee || !canManageEmployeeUser(request.auth.user, employee)
  })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '问卷调查只能选择管辖范围内的员工账号')
  let questions
  try { questions = normalizeQuestionnaireQuestions(request.body?.questions) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const resolved = resolveFileDistributionRecipients(departmentIds, employeeIds)
  if (!resolved.userIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '选择范围内没有可用员工账号')
  const questionnaire = createQuestionnaire({ title, description, questions, dueAt: dueAt ? dueAt.toISOString() : null, createdBy: request.auth.user.id, senderName: request.auth.user.displayName, employeeUserIds: resolved.userIds })
  resolved.userIds.forEach((employeeUserId) => notifyEmployeePortal(employeeUserId, { type: 'questionnaire-received', questionnaireId: questionnaire.id, title }))
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_QUESTIONNAIRE', targetType: 'questionnaire', targetId: questionnaire.id, detail: { title, questionCount: questions.length, recipientCount: resolved.userIds.length } })
  response.status(201).json({ data: questionnaire })
})

app.delete('/api/questionnaires/:id', requireRole('super_admin', 'admin'), requireMenu('toolbox', '问卷调查'), (request, response) => {
  const questionnaire = getQuestionnaireById(request.params.id)
  if (!questionnaire) return errorResponse(response, 404, 'QUESTIONNAIRE_NOT_FOUND', '问卷不存在')
  if (!questionnaire.recipients.every((recipient) => canManageEmployeeUser(request.auth.user, getEmployeeUserById(recipient.employeeUserId)))) {
    return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该问卷包含管辖范围外的员工，不能删除')
  }
  deleteQuestionnaire(questionnaire.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_QUESTIONNAIRE', targetType: 'questionnaire', targetId: questionnaire.id, detail: { title: questionnaire.title } })
  response.json({ data: { id: questionnaire.id, deleted: true } })
})

const filterTodoTaskForUser = (task, user) => {
  const recipients = task.recipients.filter((recipient) => canManageEmployeeUser(user, getEmployeeUserById(recipient.employeeUserId)))
  if (!recipients.length) return null
  return {
    ...task,
    recipients,
    recipientCount: recipients.length,
    completedCount: recipients.filter((recipient) => recipient.status === 'completed').length,
    pendingCount: recipients.filter((recipient) => recipient.status !== 'completed').length,
  }
}

app.get('/api/todo-tasks', requireRole('super_admin', 'admin'), requireMenu('toolbox', '待办任务'), (request, response) => {
  const items = listTodoTasks({ limit: request.query.limit }).map((task) => filterTodoTaskForUser(task, request.auth.user)).filter(Boolean)
  response.json({ data: { items } })
})

app.post('/api/todo-tasks', requireRole('super_admin', 'admin'), requireMenu('toolbox', '待办任务'), (request, response) => {
  const title = sanitizeText(request.body?.title, 100)
  const description = sanitizeText(request.body?.description, 2000, { multiline: true })
  const priority = ['normal', 'important', 'urgent'].includes(request.body?.priority) ? request.body.priority : 'normal'
  const departmentIds = Array.isArray(request.body?.departmentIds) ? request.body.departmentIds.map(String) : []
  const employeeIds = Array.isArray(request.body?.employeeIds) ? request.body.employeeIds.map(String) : []
  const dueAtValue = String(request.body?.dueAt || '').trim()
  const dueAt = dueAtValue ? new Date(dueAtValue) : null
  if (!title) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写待办任务名称')
  if (!departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个部门或员工')
  if (dueAt && Number.isNaN(dueAt.getTime())) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间格式不正确')
  if (dueAt && dueAt.getTime() <= Date.now()) return errorResponse(response, 400, 'VALIDATION_ERROR', '截止时间必须晚于当前时间')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => { const employee = getEmployeeUserById(id); return !employee || !canManageEmployeeUser(request.auth.user, employee) })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '待办任务只能选择管辖范围内的员工账号')
  const resolved = resolveFileDistributionRecipients(departmentIds, employeeIds)
  if (!resolved.userIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '选择范围内没有可用员工账号')
  const task = createTodoTask({ title, description, priority, dueAt: dueAt ? dueAt.toISOString() : null, createdBy: request.auth.user.id, senderName: request.auth.user.displayName, employeeUserIds: resolved.userIds })
  resolved.userIds.forEach((employeeUserId) => notifyEmployeePortal(employeeUserId, { type: 'todo-task-received', taskId: task.id, title }))
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_TODO_TASK', targetType: 'todo_task', targetId: task.id, detail: { title, priority, recipientCount: resolved.userIds.length } })
  response.status(201).json({ data: task })
})

app.get('/api/todo-tasks/:taskId/attachments/:attachmentId/download', requireRole('super_admin', 'admin'), requireMenu('toolbox', '待办任务'), (request, response) => {
  const attachment = getTodoTaskAttachment(request.params.attachmentId)
  if (!attachment || attachment.task_id !== request.params.taskId) return errorResponse(response, 404, 'TODO_ATTACHMENT_NOT_FOUND', '任务附件不存在')
  const employee = getEmployeeUserById(attachment.employee_user_id)
  if (!employee || !canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '无权下载该任务附件')
  if (!fs.existsSync(attachment.stored_path)) return errorResponse(response, 404, 'TODO_ATTACHMENT_NOT_FOUND', '任务附件文件已丢失')
  recordOperation({ userId: request.auth.user.id, action: 'DOWNLOAD_TODO_TASK_ATTACHMENT', targetType: 'todo_task', targetId: request.params.taskId, detail: { attachmentId: attachment.id, fileName: attachment.original_name } })
  response.download(attachment.stored_path, attachment.original_name)
})

app.delete('/api/todo-tasks/:id', requireRole('super_admin', 'admin'), requireMenu('toolbox', '待办任务'), (request, response) => {
  const task = getTodoTaskById(request.params.id)
  if (!task) return errorResponse(response, 404, 'TODO_TASK_NOT_FOUND', '待办任务不存在')
  if (!task.recipients.every((recipient) => canManageEmployeeUser(request.auth.user, getEmployeeUserById(recipient.employeeUserId)))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该任务包含管辖范围外的员工，不能删除')
  deleteTodoTask(task.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_TODO_TASK_ADMIN_VIEW', targetType: 'todo_task', targetId: task.id, detail: { title: task.title } })
  response.json({ data: { id: task.id, deleted: true } })
})

app.get('/api/usb-storage-rules', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', 'USB存储库'), (request, response) => {
  response.json({ data: listUsbStorageRules() })
})

app.post('/api/usb-storage-rules', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', 'USB存储库'), (request, response) => {
  const name = sanitizeText(request.body?.name, 100)
  const action = request.body?.action === 'block' ? 'block' : 'allow'
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写 USB 设备名称')
  const rule = createUsbStorageRule({
    name,
    vendorId: String(request.body?.vendorId || '').trim().slice(0, 20),
    productId: String(request.body?.productId || '').trim().slice(0, 20),
    serialNumber: String(request.body?.serialNumber || '').trim().slice(0, 120),
    capacity: String(request.body?.capacity || '').trim().slice(0, 50),
    action,
    enabled: request.body?.enabled !== false,
    note: sanitizeText(request.body?.note, 1000, { multiline: true }),
    createdBy: request.auth.user.id,
  })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_USB_STORAGE_RULE', targetType: 'usb_storage_rule', targetId: rule.id, detail: { name: rule.name, action: rule.action, vendorId: rule.vendorId, productId: rule.productId } })
  response.status(201).json({ data: rule })
})

app.patch('/api/usb-storage-rules/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', 'USB存储库'), (request, response) => {
  const existing = getUsbStorageRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'USB_STORAGE_RULE_NOT_FOUND', 'USB 存储规则不存在')
  const name = request.body?.name !== undefined ? String(request.body.name).trim().slice(0, 100) : existing.name
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写 USB 设备名称')
  const action = request.body?.action !== undefined ? (request.body.action === 'block' ? 'block' : 'allow') : existing.action
  const rule = updateUsbStorageRule(existing.id, {
    name,
    vendorId: request.body?.vendorId !== undefined ? String(request.body.vendorId).trim().slice(0, 20) : existing.vendorId,
    productId: request.body?.productId !== undefined ? String(request.body.productId).trim().slice(0, 20) : existing.productId,
    serialNumber: request.body?.serialNumber !== undefined ? String(request.body.serialNumber).trim().slice(0, 120) : existing.serialNumber,
    capacity: request.body?.capacity !== undefined ? String(request.body.capacity).trim().slice(0, 50) : existing.capacity,
    action,
    enabled: request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled,
    note: request.body?.note !== undefined ? sanitizeText(request.body.note, 1000, { multiline: true }) : existing.note,
  })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_USB_STORAGE_RULE', targetType: 'usb_storage_rule', targetId: rule.id, detail: { name: rule.name, action: rule.action } })
  response.json({ data: rule })
})

app.delete('/api/usb-storage-rules/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', 'USB存储库'), (request, response) => {
  const rule = deleteUsbStorageRule(request.params.id)
  if (!rule) return errorResponse(response, 404, 'USB_STORAGE_RULE_NOT_FOUND', 'USB 存储规则不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_USB_STORAGE_RULE', targetType: 'usb_storage_rule', targetId: rule.id, detail: { name: rule.name } })
  response.json({ data: { id: rule.id, deleted: true } })
})

const WEBSITE_LIBRARY_CATEGORIES = new Set(['office', 'development', 'design', 'ai', 'communication', 'browser', 'media', 'risk', 'other'])
const normalizeWebsiteLibraryDomains = (rawDomains) => {
  const values = (Array.isArray(rawDomains) ? rawDomains : []).flatMap((value) => String(value || '').split(/[\n,，;；]+/)).map((value) => value.trim()).filter(Boolean)
  const normalized = []
  values.forEach((value) => {
    try {
      const parsed = new URL(value.includes('://') ? value : `https://${value}`)
      const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '').slice(0, 200)
      if (!hostname || !/^[a-z0-9.-]+$/.test(hostname)) throw new Error('invalid')
      normalized.push(hostname)
    } catch {
      throw new Error(`网址格式不正确：${value}`)
    }
  })
  return [...new Set(normalized)].slice(0, 50)
}

app.get('/api/website-library-rules', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '网址库'), (request, response) => {
  response.json({ data: listWebsiteLibraryRules() })
})

app.post('/api/website-library-rules', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '网址库'), (request, response) => {
  const name = sanitizeText(request.body?.name, 100)
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写网址资源名称')
  let domains
  try { domains = normalizeWebsiteLibraryDomains(request.body?.domains) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  if (!domains.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少填写一个网址或域名')
  const category = WEBSITE_LIBRARY_CATEGORIES.has(request.body?.category) ? request.body.category : 'other'
  const action = ['allow', 'block', 'audit'].includes(request.body?.action) ? request.body.action : 'audit'
  const allEmployees = Boolean(request.body?.allEmployees)
  const departmentIds = [...new Set((Array.isArray(request.body?.departmentIds) ? request.body.departmentIds : []).map(String).filter(Boolean))]
  const employeeIds = [...new Set((Array.isArray(request.body?.employeeIds) ? request.body.employeeIds : []).map(String).filter(Boolean))]
  if (!allEmployees && !departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择全部员工、部门或具体员工')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => { const employee = getEmployeeUserById(id); return !employee || !canManageEmployeeUser(request.auth.user, employee) })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工')
  const rule = createWebsiteLibraryRule({ name, domains, category, action, enabled: request.body?.enabled !== false, note: sanitizeText(request.body?.note, 1000, { multiline: true }), allEmployees, departmentIds, employeeIds, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_WEBSITE_LIBRARY_RULE', targetType: 'website_library_rule', targetId: rule.id, detail: { name: rule.name, domains: rule.domains, action: rule.action, allEmployees, departmentIds, employeeIds } })
  response.status(201).json({ data: rule })
})

app.patch('/api/website-library-rules/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '网址库'), (request, response) => {
  const existing = getWebsiteLibraryRuleById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'WEBSITE_LIBRARY_RULE_NOT_FOUND', '网址资源不存在')
  const name = request.body?.name !== undefined ? String(request.body.name).trim().slice(0, 100) : existing.name
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写网址资源名称')
  let domains = existing.domains
  if (request.body?.domains !== undefined) {
    try { domains = normalizeWebsiteLibraryDomains(request.body.domains) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
    if (!domains.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少填写一个网址或域名')
  }
  const category = request.body?.category !== undefined ? (WEBSITE_LIBRARY_CATEGORIES.has(request.body.category) ? request.body.category : 'other') : existing.category
  const action = request.body?.action !== undefined ? (['allow', 'block', 'audit'].includes(request.body.action) ? request.body.action : 'audit') : existing.action
  const allEmployees = request.body?.allEmployees !== undefined ? Boolean(request.body.allEmployees) : existing.allEmployees
  const departmentIds = request.body?.departmentIds !== undefined ? [...new Set(request.body.departmentIds.map(String).filter(Boolean))] : existing.departmentIds
  const employeeIds = request.body?.employeeIds !== undefined ? [...new Set(request.body.employeeIds.map(String).filter(Boolean))] : existing.employeeIds
  if (!allEmployees && !departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择全部员工、部门或具体员工')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => { const employee = getEmployeeUserById(id); return !employee || !canManageEmployeeUser(request.auth.user, employee) })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工')
  const rule = updateWebsiteLibraryRule(existing.id, { name, domains, category, action, enabled: request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled, note: request.body?.note !== undefined ? sanitizeText(request.body.note, 1000, { multiline: true }) : existing.note, allEmployees, departmentIds, employeeIds })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_WEBSITE_LIBRARY_RULE', targetType: 'website_library_rule', targetId: rule.id, detail: { name: rule.name, action: rule.action, allEmployees, departmentIds, employeeIds } })
  response.json({ data: rule })
})

app.delete('/api/website-library-rules/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '网址库'), (request, response) => {
  const rule = deleteWebsiteLibraryRule(request.params.id)
  if (!rule) return errorResponse(response, 404, 'WEBSITE_LIBRARY_RULE_NOT_FOUND', '网址资源不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_WEBSITE_LIBRARY_RULE', targetType: 'website_library_rule', targetId: rule.id, detail: { name: rule.name } })
  response.json({ data: { id: rule.id, deleted: true } })
})

const INTERNAL_CONNECTION_TYPES = new Set(['web', 'share', 'remote', 'database', 'other'])
const normalizeInternalConnectionAddress = (value, resourceType) => {
  const address = sanitizeText(value, 500)
  if (!address) throw new Error('请填写内部资源地址')
  if (/[\r\n\t]/.test(address)) throw new Error('内部资源地址不能包含换行或制表符')
  if (resourceType === 'web') {
    try {
      const parsed = new URL(address.includes('://') ? address : `https://${address}`)
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) throw new Error('invalid')
    } catch {
      throw new Error(`网页资源地址格式不正确：${address}`)
    }
  }
  return address
}
const normalizeInternalConnectionIds = (value) => [...new Set((Array.isArray(value) ? value : []).map(String).filter(Boolean))]

app.get('/api/internal-connections', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '内部互联区'), (request, response) => {
  response.json({ data: listInternalConnections() })
})

app.post('/api/internal-connections', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '内部互联区'), (request, response) => {
  const name = sanitizeText(request.body?.name, 100)
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写内部资源名称')
  const resourceType = INTERNAL_CONNECTION_TYPES.has(request.body?.resourceType) ? request.body.resourceType : 'web'
  let address
  try { address = normalizeInternalConnectionAddress(request.body?.address, resourceType) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const allEmployees = request.body?.allEmployees !== false
  const departmentIds = normalizeInternalConnectionIds(request.body?.departmentIds)
  const employeeIds = normalizeInternalConnectionIds(request.body?.employeeIds)
  if (!allEmployees && !departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择全部员工、部门或具体员工')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => { const employee = getEmployeeUserById(id); return !employee || !canManageEmployeeUser(request.auth.user, employee) })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工')
  const resource = createInternalConnection({ name, resourceType, address, enabled: request.body?.enabled !== false, note: sanitizeText(request.body?.note, 1000, { multiline: true }), allEmployees, departmentIds, employeeIds, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_INTERNAL_CONNECTION', targetType: 'internal_connection', targetId: resource.id, detail: { name: resource.name, resourceType, address, allEmployees, departmentIds, employeeIds } })
  response.status(201).json({ data: resource })
})

app.patch('/api/internal-connections/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '内部互联区'), (request, response) => {
  const existing = getInternalConnectionById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'INTERNAL_CONNECTION_NOT_FOUND', '内部资源不存在')
  const name = request.body?.name !== undefined ? String(request.body.name).trim().slice(0, 100) : existing.name
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写内部资源名称')
  const resourceType = request.body?.resourceType !== undefined ? (INTERNAL_CONNECTION_TYPES.has(request.body.resourceType) ? request.body.resourceType : 'other') : existing.resourceType
  let address = existing.address
  if (request.body?.address !== undefined || resourceType !== existing.resourceType) {
    try { address = normalizeInternalConnectionAddress(request.body?.address !== undefined ? request.body.address : existing.address, resourceType) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  }
  const allEmployees = request.body?.allEmployees !== undefined ? Boolean(request.body.allEmployees) : existing.allEmployees
  const departmentIds = request.body?.departmentIds !== undefined ? normalizeInternalConnectionIds(request.body.departmentIds) : existing.departmentIds
  const employeeIds = request.body?.employeeIds !== undefined ? normalizeInternalConnectionIds(request.body.employeeIds) : existing.employeeIds
  if (!allEmployees && !departmentIds.length && !employeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择全部员工、部门或具体员工')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => { const employee = getEmployeeUserById(id); return !employee || !canManageEmployeeUser(request.auth.user, employee) })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工')
  const resource = updateInternalConnection(existing.id, { name, resourceType, address, enabled: request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled, note: request.body?.note !== undefined ? sanitizeText(request.body.note, 1000, { multiline: true }) : existing.note, allEmployees, departmentIds, employeeIds })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_INTERNAL_CONNECTION', targetType: 'internal_connection', targetId: resource.id, detail: { name: resource.name, resourceType, address, allEmployees, departmentIds, employeeIds } })
  response.json({ data: resource })
})

app.delete('/api/internal-connections/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '内部互联区'), (request, response) => {
  const resource = deleteInternalConnection(request.params.id)
  if (!resource) return errorResponse(response, 404, 'INTERNAL_CONNECTION_NOT_FOUND', '内部资源不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_INTERNAL_CONNECTION', targetType: 'internal_connection', targetId: resource.id, detail: { name: resource.name } })
  response.json({ data: { id: resource.id, deleted: true } })
})

const APPROVAL_WORKFLOW_CATEGORIES = new Set(['remote', 'device', 'software', 'network', 'data', 'other'])
const APPROVAL_STEP_TYPES = new Set(['department_head', 'super_admin', 'specified_admin'])
const isApprovalAdminAvailable = (admin) => Boolean(admin?.active && !admin?.locked && (!admin.validUntil || new Date(admin.validUntil).getTime() > Date.now()))
const approvalAdminMap = () => new Map(listAdminUsers().filter(isApprovalAdminAvailable).map((admin) => [admin.id, admin]))
const normalizeApprovalWorkflowSteps = (rawSteps) => {
  if (!Array.isArray(rawSteps) || !rawSteps.length) throw new Error('请至少添加一个审批节点')
  if (rawSteps.length > 8) throw new Error('一个审批流程最多配置 8 个节点')
  const activeAdmins = approvalAdminMap()
  const usedStepIds = new Set()
  return rawSteps.map((step, index) => {
    const name = sanitizeText(step?.name, 80)
    if (!name) throw new Error(`第 ${index + 1} 个审批节点名称不能为空`)
    if (step?.approverType !== undefined && !APPROVAL_STEP_TYPES.has(step.approverType)) throw new Error(`第 ${index + 1} 个审批节点的审批人类型不正确`)
    const approverType = APPROVAL_STEP_TYPES.has(step?.approverType) ? step.approverType : 'department_head'
    let approverId = null
    let approverName = approverType === 'super_admin' ? '超级管理员' : approverType === 'department_head' ? '直属部门负责人' : ''
    if (approverType === 'specified_admin') {
      approverId = String(step?.approverId || '')
      const approver = activeAdmins.get(approverId)
      if (!approver) throw new Error(`第 ${index + 1} 个审批节点的指定管理员无效、已锁定或已停用`)
      approverName = approver.displayName
    }
    const hoursValue = step?.slaHours === '' || step?.slaHours === undefined || step?.slaHours === null ? 24 : Number(step.slaHours)
    if (!Number.isInteger(hoursValue) || hoursValue < 1 || hoursValue > 168) throw new Error(`第 ${index + 1} 个审批节点的处理时限应为 1-168 小时`)
    const candidateId = String(step?.id || '').trim()
    const id = /^[a-zA-Z0-9_-]{1,100}$/.test(candidateId) && !usedStepIds.has(candidateId) ? candidateId : crypto.randomUUID()
    usedStepIds.add(id)
    return {
      id,
      name,
      approverType,
      approverId,
      approverName,
      slaHours: hoursValue,
    }
  })
}
const decorateApprovalWorkflowTemplate = (template, admins = approvalAdminMap()) => {
  if (!template) return template
  const steps = template.steps.map((step) => {
    if (step.approverType !== 'specified_admin') return { ...step, approverAvailable: true }
    const admin = admins.get(step.approverId)
    return { ...step, approverName: admin?.displayName || step.approverName, approverAvailable: Boolean(admin) }
  })
  return { ...template, steps, hasUnavailableApprover: steps.some((step) => step.approverAvailable === false) }
}
const decorateApprovalWorkflowLibrary = (result) => {
  const admins = approvalAdminMap()
  return { ...result, items: result.items.map((template) => decorateApprovalWorkflowTemplate(template, admins)) }
}
const visibleApprovalWorkflowApprovers = () => [...approvalAdminMap().values()].map((admin) => ({ id: admin.id, username: admin.username, displayName: admin.displayName, role: admin.role, roleName: admin.roleName }))

app.get('/api/approval-workflow-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '审批流程库'), (request, response) => {
  response.json({ data: decorateApprovalWorkflowLibrary(listApprovalWorkflowTemplates()) })
})

app.get('/api/approval-workflow-approvers', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '审批流程库'), (request, response) => {
  response.json({ data: visibleApprovalWorkflowApprovers() })
})

app.post('/api/approval-workflow-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '审批流程库'), (request, response) => {
  const name = sanitizeText(request.body?.name, 100)
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写审批流程名称')
  const category = APPROVAL_WORKFLOW_CATEGORIES.has(request.body?.category) ? request.body.category : 'other'
  let steps
  try { steps = normalizeApprovalWorkflowSteps(request.body?.steps) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const template = createApprovalWorkflowTemplate({ name, category, description: sanitizeText(request.body?.description, 1000, { multiline: true }), steps, enabled: request.body?.enabled !== false, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_APPROVAL_WORKFLOW_TEMPLATE', targetType: 'approval_workflow_template', targetId: template.id, detail: { name: template.name, category, stepCount: template.stepCount } })
  response.status(201).json({ data: decorateApprovalWorkflowTemplate(template) })
})

app.patch('/api/approval-workflow-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '审批流程库'), (request, response) => {
  const existing = getApprovalWorkflowTemplateById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'APPROVAL_WORKFLOW_TEMPLATE_NOT_FOUND', '审批流程模板不存在')
  const name = request.body?.name !== undefined ? String(request.body.name).trim().slice(0, 100) : existing.name
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写审批流程名称')
  const category = request.body?.category !== undefined ? (APPROVAL_WORKFLOW_CATEGORIES.has(request.body.category) ? request.body.category : 'other') : existing.category
  let steps = existing.steps
  if (request.body?.steps !== undefined) {
    try { steps = normalizeApprovalWorkflowSteps(request.body.steps) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  }
  const enabled = request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled
  if (enabled) {
    try { steps = normalizeApprovalWorkflowSteps(steps) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', `流程无法启用：${validationError.message}`) }
  }
  const template = updateApprovalWorkflowTemplate(existing.id, {
    name,
    category,
    description: request.body?.description !== undefined ? String(request.body.description).trim().slice(0, 1000) : existing.description,
    steps,
    enabled,
  })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_APPROVAL_WORKFLOW_TEMPLATE', targetType: 'approval_workflow_template', targetId: template.id, detail: { name: template.name, category, stepCount: template.stepCount, enabled: template.enabled } })
  response.json({ data: decorateApprovalWorkflowTemplate(template) })
})

app.delete('/api/approval-workflow-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '审批流程库'), (request, response) => {
  const template = deleteApprovalWorkflowTemplate(request.params.id)
  if (!template) return errorResponse(response, 404, 'APPROVAL_WORKFLOW_TEMPLATE_NOT_FOUND', '审批流程模板不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_APPROVAL_WORKFLOW_TEMPLATE', targetType: 'approval_workflow_template', targetId: template.id, detail: { name: template.name } })
  response.json({ data: { id: template.id, deleted: true } })
})

const WATERMARK_TYPES = new Set(['screen', 'document', 'print', 'all'])
const WATERMARK_LAYOUTS = new Set(['diagonal', 'tile', 'center'])
const boundedWatermarkInteger = (value, label, min, max) => {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`${label}应为 ${min}-${max} 的整数`)
  return parsed
}
const normalizeWatermarkTemplatePayload = (body, existing = null) => {
  const name = body?.name !== undefined ? sanitizeText(body.name, 100) : existing?.name || ''
  if (!name) throw new Error('请填写水印模板名称')
  const watermarkType = body?.watermarkType !== undefined ? String(body.watermarkType) : existing?.watermarkType || 'screen'
  if (!WATERMARK_TYPES.has(watermarkType)) throw new Error('水印类型不正确')
  const content = body?.content !== undefined ? sanitizeText(body.content, 500, { multiline: true }) : existing?.content || ''
  if (!content) throw new Error('请填写水印文字内容')
  const layout = body?.layout !== undefined ? String(body.layout) : existing?.layout || 'diagonal'
  if (!WATERMARK_LAYOUTS.has(layout)) throw new Error('水印排版方式不正确')
  const color = body?.color !== undefined ? String(body.color).trim().toLowerCase() : existing?.color || '#6b8eb5'
  if (!/^#[0-9a-f]{6}$/.test(color)) throw new Error('水印颜色格式不正确')
  return {
    name,
    watermarkType,
    content,
    layout,
    color,
    opacity: body?.opacity !== undefined ? boundedWatermarkInteger(body.opacity, '透明度', 5, 100) : existing?.opacity ?? 18,
    fontSize: body?.fontSize !== undefined ? boundedWatermarkInteger(body.fontSize, '字号', 12, 120) : existing?.fontSize ?? 22,
    rotation: body?.rotation !== undefined ? boundedWatermarkInteger(body.rotation, '旋转角度', -180, 180) : existing?.rotation ?? -28,
    density: body?.density !== undefined ? boundedWatermarkInteger(body.density, '密度', 1, 10) : existing?.density ?? 3,
    enabled: body?.enabled !== undefined ? Boolean(body.enabled) : existing?.enabled ?? true,
  }
}

app.get('/api/watermark-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '水印模板'), (request, response) => {
  response.json({ data: listWatermarkTemplates() })
})

app.post('/api/watermark-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '水印模板'), (request, response) => {
  let payload
  try { payload = normalizeWatermarkTemplatePayload(request.body) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const template = createWatermarkTemplate({ ...payload, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_WATERMARK_TEMPLATE', targetType: 'watermark_template', targetId: template.id, detail: { name: template.name, watermarkType: template.watermarkType, layout: template.layout } })
  response.status(201).json({ data: template })
})

app.patch('/api/watermark-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '水印模板'), (request, response) => {
  const existing = getWatermarkTemplateById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'WATERMARK_TEMPLATE_NOT_FOUND', '水印模板不存在')
  let payload
  try { payload = normalizeWatermarkTemplatePayload(request.body, existing) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const template = updateWatermarkTemplate(existing.id, payload)
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_WATERMARK_TEMPLATE', targetType: 'watermark_template', targetId: template.id, detail: { name: template.name, watermarkType: template.watermarkType, enabled: template.enabled } })
  response.json({ data: template })
})

app.delete('/api/watermark-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '水印模板'), (request, response) => {
  const template = deleteWatermarkTemplate(request.params.id)
  if (!template) return errorResponse(response, 404, 'WATERMARK_TEMPLATE_NOT_FOUND', '水印模板不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_WATERMARK_TEMPLATE', targetType: 'watermark_template', targetId: template.id, detail: { name: template.name } })
  response.json({ data: { id: template.id, deleted: true } })
})

const CONDITION_LIBRARY_CATEGORIES = new Set(['device', 'user', 'network', 'time', 'application', 'file', 'security', 'other'])
const CONDITION_FIELDS = new Set(['deviceOs', 'deviceModel', 'ipAddress', 'onlineStatus', 'department', 'employeeNo', 'appName', 'processName', 'windowTitle', 'websiteDomain', 'fileExtension', 'fileName', 'usbVendorId', 'weekday', 'timeRange'])
const CONDITION_OPERATORS = new Set(['equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with', 'in', 'not_in', 'greater_than', 'greater_than_or_equal', 'less_than', 'less_than_or_equal', 'between'])
const normalizeConditionLibraryConditions = (rawConditions) => {
  if (!Array.isArray(rawConditions) || !rawConditions.length) throw new Error('请至少添加一个条件')
  if (rawConditions.length > 20) throw new Error('一个条件模板最多配置 20 个条件')
  const usedIds = new Set()
  return rawConditions.map((condition, index) => {
    const field = String(condition?.field || '')
    const operator = String(condition?.operator || '')
    if (!CONDITION_FIELDS.has(field)) throw new Error(`第 ${index + 1} 个条件字段不正确`)
    if (!CONDITION_OPERATORS.has(operator)) throw new Error(`第 ${index + 1} 个条件运算符不正确`)
    const value = sanitizeText(condition?.value, 300, { multiline: true })
    if (!value) throw new Error(`第 ${index + 1} 个条件值不能为空`)
    const candidateId = String(condition?.id || '').trim()
    const id = /^[a-zA-Z0-9_-]{1,100}$/.test(candidateId) && !usedIds.has(candidateId) ? candidateId : crypto.randomUUID()
    usedIds.add(id)
    return { id, field, operator, value }
  })
}

app.get('/api/condition-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '条件库'), (request, response) => {
  response.json({ data: listConditionLibraryTemplates() })
})

app.post('/api/condition-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '条件库'), (request, response) => {
  const name = sanitizeText(request.body?.name, 100)
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写条件模板名称')
  const category = CONDITION_LIBRARY_CATEGORIES.has(request.body?.category) ? request.body.category : 'other'
  const matchMode = request.body?.matchMode === 'any' ? 'any' : 'all'
  let conditions
  try { conditions = normalizeConditionLibraryConditions(request.body?.conditions) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const template = createConditionLibraryTemplate({ name, category, description: sanitizeText(request.body?.description, 1000, { multiline: true }), matchMode, conditions, enabled: request.body?.enabled !== false, createdBy: request.auth.user.id })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_CONDITION_LIBRARY_TEMPLATE', targetType: 'condition_library_template', targetId: template.id, detail: { name: template.name, category, matchMode, conditionCount: template.conditionCount } })
  response.status(201).json({ data: template })
})

app.patch('/api/condition-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '条件库'), (request, response) => {
  const existing = getConditionLibraryTemplateById(request.params.id)
  if (!existing) return errorResponse(response, 404, 'CONDITION_TEMPLATE_NOT_FOUND', '条件模板不存在')
  const name = request.body?.name !== undefined ? sanitizeText(request.body.name, 100) : existing.name
  if (!name) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写条件模板名称')
  const category = request.body?.category !== undefined ? (CONDITION_LIBRARY_CATEGORIES.has(request.body.category) ? request.body.category : 'other') : existing.category
  const matchMode = request.body?.matchMode !== undefined ? (request.body.matchMode === 'any' ? 'any' : 'all') : existing.matchMode
  let conditions = existing.conditions
  if (request.body?.conditions !== undefined) {
    try { conditions = normalizeConditionLibraryConditions(request.body.conditions) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  }
  const template = updateConditionLibraryTemplate(existing.id, { name, category, description: request.body?.description !== undefined ? sanitizeText(request.body.description, 1000, { multiline: true }) : existing.description, matchMode, conditions, enabled: request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled })
  recordOperation({ userId: request.auth.user.id, action: 'UPDATE_CONDITION_LIBRARY_TEMPLATE', targetType: 'condition_library_template', targetId: template.id, detail: { name: template.name, matchMode, conditionCount: template.conditionCount, enabled: template.enabled } })
  response.json({ data: template })
})

app.delete('/api/condition-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '条件库'), (request, response) => {
  const template = deleteConditionLibraryTemplate(request.params.id)
  if (!template) return errorResponse(response, 404, 'CONDITION_TEMPLATE_NOT_FOUND', '条件模板不存在')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_CONDITION_LIBRARY_TEMPLATE', targetType: 'condition_library_template', targetId: template.id, detail: { name: template.name } })
  response.json({ data: { id: template.id, deleted: true } })
})

const FACE_IMAGE_TYPES = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']])
const FACE_IMAGE_MAX_BYTES = 8 * 1024 * 1024
const parseFaceImageDataUrl = (value) => {
  const match = String(value || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([a-zA-Z0-9+/=\s]+)$/)
  if (!match) throw new Error('请上传 JPG、PNG 或 WebP 格式的人脸照片')
  const mimeType = match[1]
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  if (!buffer.length || buffer.length > FACE_IMAGE_MAX_BYTES) throw new Error('人脸照片不能超过 8MB')
  const validSignature = mimeType === 'image/png'
    ? buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    : mimeType === 'image/jpeg'
      ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
      : buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validSignature) throw new Error('人脸照片文件内容与格式不匹配')
  return { buffer, mimeType, extension: FACE_IMAGE_TYPES.get(mimeType) }
}
const saveFaceImage = (image) => {
  fs.mkdirSync(faceLibraryDirectory, { recursive: true })
  const filename = `face-${crypto.randomUUID()}.${image.extension}`
  const storedPath = path.join(faceLibraryDirectory, filename)
  fs.writeFileSync(storedPath, image.buffer)
  return { storedPath, mimeType: image.mimeType, imageSize: image.buffer.length }
}
const filterFaceForUser = (face, user) => {
  if (!face.employeeId) return null
  const employee = getEmployeeUserById(face.employeeId)
  return employee && canManageEmployeeUser(user, employee) ? face : null
}
const faceStats = (items) => ({
  total: items.length,
  enabled: items.filter((item) => item.enabled).length,
  employees: new Set(items.map((item) => item.employeeId).filter(Boolean)).size,
  disabled: items.filter((item) => !item.enabled).length,
})

app.get('/api/face-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '人脸库'), (request, response) => {
  const items = listFaceLibraryTemplates().items.map((face) => filterFaceForUser(face, request.auth.user)).filter(Boolean)
  response.json({ data: { items, stats: faceStats(items) } })
})

app.get('/api/face-templates/:id/image', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '人脸库'), (request, response) => {
  const record = getFaceLibraryImageRecord(request.params.id)
  if (!record) return errorResponse(response, 404, 'FACE_TEMPLATE_NOT_FOUND', '人脸样本不存在')
  const employee = record.employee_user_id ? getEmployeeUserById(record.employee_user_id) : null
  if (!employee || !canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '无权查看该人脸样本')
  if (!fs.existsSync(record.stored_path)) return errorResponse(response, 404, 'FACE_IMAGE_NOT_FOUND', '人脸照片文件已丢失')
  response.type(record.mime_type)
  response.sendFile(path.resolve(record.stored_path))
})

app.post('/api/face-templates', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '人脸库'), (request, response) => {
  const employeeId = String(request.body?.employeeId || '')
  const employee = getEmployeeUserById(employeeId)
  if (!employee) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const name = sanitizeText(request.body?.name, 100) || `${employee.displayName}人脸样本`
  let image
  try { image = parseFaceImageDataUrl(request.body?.imageDataUrl) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const saved = saveFaceImage(image)
  try {
    const face = createFaceLibraryTemplate({ employeeUserId: employee.id, employeeName: employee.displayName, name, ...saved, note: sanitizeText(request.body?.note, 1000, { multiline: true }), enabled: request.body?.enabled !== false, createdBy: request.auth.user.id })
    recordOperation({ userId: request.auth.user.id, action: 'CREATE_FACE_LIBRARY_TEMPLATE', targetType: 'face_library_template', targetId: face.id, detail: { employeeId: employee.id, employeeName: employee.displayName, name: face.name, imageSize: face.imageSize } })
    response.status(201).json({ data: face })
  } catch (error) {
    try { fs.unlinkSync(saved.storedPath) } catch {}
    throw error
  }
})

app.patch('/api/face-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '人脸库'), (request, response) => {
  const existing = getFaceLibraryTemplateById(request.params.id)
  if (!existing || !filterFaceForUser(existing, request.auth.user)) return errorResponse(response, 404, 'FACE_TEMPLATE_NOT_FOUND', '人脸样本不存在或不在管辖范围内')
  const employeeId = request.body?.employeeId !== undefined ? String(request.body.employeeId || '') : existing.employeeId
  const employee = getEmployeeUserById(employeeId)
  if (!employee) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  let savedImage = null
  if (request.body?.imageDataUrl) {
    try { savedImage = saveFaceImage(parseFaceImageDataUrl(request.body.imageDataUrl)) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  }
  const oldImageRecord = getFaceLibraryImageRecord(existing.id)
  try {
    const face = updateFaceLibraryTemplate(existing.id, {
      employeeId: employee.id,
      employeeName: employee.displayName,
      name: request.body?.name !== undefined ? sanitizeText(request.body.name, 100) || `${employee.displayName}人脸样本` : existing.name,
      storedPath: savedImage?.storedPath || oldImageRecord?.stored_path,
      mimeType: savedImage?.mimeType || existing.mimeType,
      imageSize: savedImage?.imageSize || existing.imageSize,
      note: request.body?.note !== undefined ? sanitizeText(request.body.note, 1000, { multiline: true }) : existing.note,
      enabled: request.body?.enabled !== undefined ? Boolean(request.body.enabled) : existing.enabled,
    })
    if (savedImage && oldImageRecord?.stored_path) { try { fs.unlinkSync(oldImageRecord.stored_path) } catch {} }
    recordOperation({ userId: request.auth.user.id, action: 'UPDATE_FACE_LIBRARY_TEMPLATE', targetType: 'face_library_template', targetId: face.id, detail: { employeeId: employee.id, employeeName: employee.displayName, name: face.name, enabled: face.enabled, imageReplaced: Boolean(savedImage) } })
    response.json({ data: face })
  } catch (error) {
    if (savedImage?.storedPath) { try { fs.unlinkSync(savedImage.storedPath) } catch {} }
    throw error
  }
})

app.delete('/api/face-templates/:id', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('toolbox', '人脸库'), (request, response) => {
  const existing = getFaceLibraryTemplateById(request.params.id)
  if (!existing || !filterFaceForUser(existing, request.auth.user)) return errorResponse(response, 404, 'FACE_TEMPLATE_NOT_FOUND', '人脸样本不存在或不在管辖范围内')
  const face = deleteFaceLibraryTemplate(existing.id)
  if (face?.storedPath) { try { fs.unlinkSync(face.storedPath) } catch {} }
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_FACE_LIBRARY_TEMPLATE', targetType: 'face_library_template', targetId: existing.id, detail: { employeeId: existing.employeeId, employeeName: existing.employeeName, name: existing.name } })
  response.json({ data: { id: existing.id, deleted: true } })
})

const canApproveApprovalStep = (requestRecord, user) => {
  if (!requestRecord || requestRecord.status !== 'pending' || !requestRecord.currentStep) return false
  if (user.role === 'super_admin') return true
  const step = requestRecord.currentStep
  if (step.approverType === 'specified_admin') return step.approverId === user.id
  if (step.approverType === 'department_head') return canManageDepartment(user, requestRecord.departmentId)
  return false
}
const canViewApprovalRequest = (requestRecord, user) => user.role === 'super_admin' || canManageDepartment(user, requestRecord.departmentId)

app.get('/api/approval-requests', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('home', '待审批事务'), (request, response) => {
  const scope = ['pending', 'history', 'all'].includes(request.query.scope) ? request.query.scope : 'pending'
  const all = listAllApprovalRequests()
  const items = all.filter((item) => {
    if (scope === 'pending') return canApproveApprovalStep(item, request.auth.user)
    if (!canViewApprovalRequest(item, request.auth.user)) return false
    return scope === 'all' || item.status !== 'pending'
  })
  const visible = all.filter((item) => canViewApprovalRequest(item, request.auth.user) || canApproveApprovalStep(item, request.auth.user))
  response.json({ data: { items, stats: { pending: all.filter((item) => canApproveApprovalStep(item, request.auth.user)).length, approved: visible.filter((item) => item.status === 'approved').length, rejected: visible.filter((item) => item.status === 'rejected').length, total: visible.length } } })
})

app.get('/api/application-logs', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('system', '申请日志'), (request, response) => {
  response.json({ data: queryApplicationLogs({ query: request.query, canView: (item) => canViewApprovalRequest(item, request.auth.user) }) })
})

app.post('/api/approval-requests/:id/decision', requireRole('super_admin', 'admin'), requirePermission('client:manage'), requireMenu('home', '待审批事务'), (request, response) => {
  const requestRecord = getApprovalRequestById(request.params.id)
  if (!requestRecord) return errorResponse(response, 404, 'APPROVAL_REQUEST_NOT_FOUND', '审批事务不存在')
  if (!canApproveApprovalStep(requestRecord, request.auth.user)) return errorResponse(response, 403, 'APPROVAL_ACTION_DENIED', '当前账号无权处理该审批节点')
  const decision = request.body?.decision === 'reject' ? 'reject' : request.body?.decision === 'approve' ? 'approve' : ''
  if (!decision) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择通过或驳回')
  const result = decideApprovalRequest({ requestId: requestRecord.id, decision, approver: request.auth.user, note: sanitizeText(request.body?.note, 1000, { multiline: true }) })
  if (result.conflict) return errorResponse(response, 409, 'APPROVAL_CONFLICT', '该审批节点已被其他管理员处理，请刷新后重试')
  recordOperation({ userId: request.auth.user.id, action: decision === 'approve' ? 'APPROVE_APPROVAL_REQUEST' : 'REJECT_APPROVAL_REQUEST', targetType: 'approval_request', targetId: requestRecord.id, detail: { title: requestRecord.title, workflowName: requestRecord.workflowName, note: result.request?.steps?.find((step) => step.stepIndex === requestRecord.currentStepIndex)?.decisionNote || '' } })
  response.json({ data: result.request })
})

app.get('/api/portal/approval-workflows', requireRole('employee'), (request, response) => {
  const data = listApprovalWorkflowTemplates()
  response.json({ data: { items: data.items.filter((template) => template.enabled && template.steps?.length) } })
})

app.get('/api/portal/approval-requests', requireRole('employee'), (request, response) => {
  response.json({ data: { items: listApprovalRequestsForEmployee(request.auth.user.id) } })
})

app.post('/api/portal/approval-requests', requireRole('employee'), (request, response) => {
  const templateId = String(request.body?.workflowTemplateId || '')
  const template = getApprovalWorkflowTemplateById(templateId)
  if (!template || !template.enabled || !template.steps?.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择有效的审批流程')
  const title = sanitizeText(request.body?.title, 200)
  const reason = sanitizeText(request.body?.reason, 2000, { multiline: true })
  if (!title) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写申请标题')
  if (!reason) return errorResponse(response, 400, 'VALIDATION_ERROR', '请填写申请事由')
  const department = request.auth.user.departmentId ? getDepartmentById(request.auth.user.departmentId) : null
  const approvalRequest = createApprovalRequest({ template, requester: request.auth.user, departmentName: department?.name || '未分组', title, reason })
  notifyEmployeePortal(request.auth.user.id, { type: 'approval-request-updated', requestId: approvalRequest.id, title: approvalRequest.title, status: approvalRequest.status })
  recordOperation({ userId: request.auth.user.id, action: 'CREATE_APPROVAL_REQUEST', targetType: 'approval_request', targetId: approvalRequest.id, detail: { title: approvalRequest.title, workflowName: approvalRequest.workflowName, stepCount: approvalRequest.stepCount } })
  response.status(201).json({ data: approvalRequest })
})

app.post('/api/portal/approval-requests/:id/cancel', requireRole('employee'), (request, response) => {
  const approvalRequest = cancelApprovalRequest(request.params.id, request.auth.user.id)
  if (!approvalRequest) return errorResponse(response, 409, 'APPROVAL_CANCEL_FAILED', '申请不存在、已处理或不能取消')
  recordOperation({ userId: request.auth.user.id, action: 'CANCEL_APPROVAL_REQUEST', targetType: 'approval_request', targetId: approvalRequest.id, detail: { title: approvalRequest.title, status: approvalRequest.status } })
  response.json({ data: approvalRequest })
})

app.get('/api/notifications', requireRole('super_admin', 'admin'), requireMenu('toolbox', '通知消息'), (request, response) => {
  const rows = listNotifications({ limit: request.query.limit }).filter((notification) => canManageNotification(request.auth.user, notification))
  response.json({ data: rows })
})

app.post('/api/notifications', requireRole('super_admin', 'admin'), requireMenu('toolbox', '通知消息'), (request, response) => {
  const title = sanitizeText(request.body?.title, 100)
  const content = sanitizeText(request.body?.content, 2000, { multiline: true })
  const priority = ['normal', 'important', 'urgent'].includes(request.body?.priority) ? request.body.priority : 'normal'
  const departmentIds = Array.isArray(request.body?.departmentIds) ? request.body.departmentIds.map(String) : []
  const employeeIds = Array.isArray(request.body?.employeeIds) ? request.body.employeeIds.map(String) : []
  if (!title) return errorResponse(response, 400, 'VALIDATION_ERROR', '通知标题不能为空')
  if (!content) return errorResponse(response, 400, 'VALIDATION_ERROR', '通知内容不能为空')
  if (departmentIds.some((id) => !canManageDepartment(request.auth.user, id))) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的部门')
  if (employeeIds.some((id) => {
    const account = getEmployeeUserById(id)
    const device = getDeviceById(id)
    return !(account ? canManageEmployeeUser(request.auth.user, account) : device ? canManageDevice(request.auth.user, device) : false)
  })) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '包含管辖范围外的员工或电脑')
  const resolved = resolveFileDistributionRecipients(departmentIds, employeeIds)
  const recipients = []
  const recipientKeys = new Set()
  resolved.userIds.forEach((employeeUserId) => {
    const devices = listRecentDevicesForEmployee(employeeUserId)
    const device = devices.find((item) => item.online) || devices[0] || null
    const key = `employee:${employeeUserId}`
    if (!recipientKeys.has(key)) {
      recipientKeys.add(key)
      recipients.push({ employeeUserId, deviceId: device?.id || null })
    }
  })
  resolved.deviceIds.forEach((deviceId) => {
    const device = getDeviceById(deviceId)
    if (!device) return
    const presence = getDevicePresence(deviceId)
    const employeeUserId = presence?.userId || null
    const key = employeeUserId ? `employee:${employeeUserId}` : `device:${deviceId}`
    if (!recipientKeys.has(key)) {
      recipientKeys.add(key)
      recipients.push({ employeeUserId, deviceId })
    }
  })
  if (!recipients.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一个部门、员工或电脑')
  let notification = createNotification({ title, content, priority, createdBy: request.auth.user.id, senderName: request.auth.user.displayName, recipients })
  let pushed = 0
  recipients.forEach((recipient) => {
    const stored = notification.recipients.find((item) => (item.employeeUserId || null) === (recipient.employeeUserId || null) && (item.deviceId || null) === (recipient.deviceId || null))
    if (!stored || !recipient.deviceId) return
    const agent = db.prepare('SELECT agent_token_hash FROM devices WHERE id = ?').get(recipient.deviceId)
    const device = getDeviceById(recipient.deviceId)
    if (!device?.online || !agent?.agent_token_hash) return
    const command = createAgentCommand({
      deviceId: recipient.deviceId,
      type: 'notify',
      payload: { title, message: content, priority },
      createdBy: request.auth.user.id,
      expiresAt: new Date(Date.now() + agentCommandTtlMs('notify')).toISOString(),
    })
    setNotificationRecipientCommand(stored.id, command.id, 'delivered')
    pushed += notifyAgent(recipient.deviceId, { type: 'command', commandId: command.id, commandType: 'notify' })
  })
  notification.recipients.forEach((recipient) => {
    if (recipient.employeeUserId) notifyEmployeePortal(recipient.employeeUserId, { type: 'notification-received', notificationId: notification.id })
  })
  notification = getNotificationById(notification.id)
  recordOperation({ userId: request.auth.user.id, action: 'SEND_NOTIFICATION', targetType: 'notification', targetId: notification.id, detail: { title, priority, recipientCount: notification.recipientCount, pushed } })
  response.status(201).json({ data: notification, meta: { pushed } })
})

app.post('/api/notifications/:id/revoke', requireRole('super_admin', 'admin'), requireMenu('toolbox', '通知消息'), (request, response) => {
  const notification = getNotificationById(request.params.id)
  if (!notification) return errorResponse(response, 404, 'NOTIFICATION_NOT_FOUND', '通知消息不存在')
  if (!canManageNotification(request.auth.user, notification)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该通知不在当前管理员管辖范围内')
  if (notification.revokedAt) return errorResponse(response, 409, 'NOTIFICATION_ALREADY_REVOKED', '该通知已经撤回，不能重复操作')
  const sentAt = new Date(notification.createdAt).getTime()
  if (!Number.isFinite(sentAt) || Date.now() - sentAt > 3 * 60 * 1000) {
    return errorResponse(response, 409, 'REVOKE_WINDOW_EXPIRED', '通知发送超过 3 分钟，已经无法撤回')
  }
  const revoked = revokeNotification(notification.id, request.auth.user.id)
  notification.recipients.forEach((recipient) => {
    if (recipient.employeeUserId) notifyEmployeePortal(recipient.employeeUserId, { type: 'notification-revoked', notificationId: notification.id })
  })
  recordOperation({ userId: request.auth.user.id, action: 'REVOKE_NOTIFICATION', targetType: 'notification', targetId: notification.id, detail: { title: notification.title, recipientCount: notification.recipientCount } })
  response.json({ data: revoked })
})

app.delete('/api/notifications/:id', requireRole('super_admin', 'admin'), requireMenu('toolbox', '通知消息'), (request, response) => {
  const notification = getNotificationById(request.params.id)
  if (!notification) return errorResponse(response, 404, 'NOTIFICATION_NOT_FOUND', '通知消息不存在或已删除')
  if (!canManageNotification(request.auth.user, notification)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该通知不在当前管理员管辖范围内')
  deleteNotificationForAdmin(notification.id)
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_NOTIFICATION_ADMIN_VIEW', targetType: 'notification', targetId: notification.id, detail: { title: notification.title, recipientCount: notification.recipientCount } })
  response.json({ data: { id: notification.id, deleted: true } })
})

const normalizeChatIds = (value, max = 100) => [...new Set((Array.isArray(value) ? value : []).map(String).filter(Boolean))].slice(0, max)
const chatAttachmentFromRecord = (record) => record?.attachment_name ? {
  name: record.attachment_name,
  path: record.attachment_path,
  size: record.attachment_size,
  mimeType: record.attachment_mime || 'application/octet-stream',
} : null

app.get('/api/admin/communication/forward-targets', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employees = listEmployeeUsers()
    .filter((employee) => employee.active !== false && canManageEmployeeUser(request.auth.user, employee))
    .map((employee) => ({
      id: employee.id,
      name: employee.displayName,
      username: employee.username,
      employeeNo: employee.employeeNo || '',
      departmentId: employee.departmentId || '',
      departmentName: employee.departmentName || '未分组',
    }))
  response.json({ data: { employees } })
})

app.post('/api/admin/communication/:targetId/messages/delete', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const messageIds = normalizeChatIds(request.body?.messageIds, 200)
  if (!messageIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的消息')
  const result = deleteCommunicationMessages({ employeeUserId: employee.id, conversationAdminId: request.auth.user.id, messageIds, audience: 'admin' })
  broadcastChatMessagesDeleted(employee.id, request.auth.user.id, result.deletedIds, 'admin')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_CHAT_MESSAGES_ADMIN_VIEW', targetType: 'user', targetId: employee.id, detail: { messageIds: result.deletedIds, count: result.deletedIds.length } })
  response.json({ data: { ...result, count: result.deletedIds.length } })
})

app.post('/api/admin/communication/:targetId/messages/:messageId/recall', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const result = recallCommunicationMessage({
    id: request.params.messageId,
    employeeUserId: employee.id,
    conversationAdminId: request.auth.user.id,
    senderType: 'admin',
    senderUserId: request.auth.user.id,
  })
  if (result.error) return errorResponse(response, result.error.status, result.error.code, result.error.message)
  broadcastChatMessageUpdate(employee.id, result.message)
  recordOperation({ userId: request.auth.user.id, action: 'RECALL_CHAT_MESSAGE', targetType: 'user', targetId: employee.id, detail: { messageId: result.message.id } })
  response.json({ data: result.message })
})

app.post('/api/admin/communication/:targetId/messages/forward', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const messageIds = normalizeChatIds(request.body?.messageIds, 100)
  const targetEmployeeIds = normalizeChatIds(request.body?.employeeIds, 50).filter((id) => id !== employee.id)
  if (!messageIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要转发的消息')
  if (!targetEmployeeIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一名其他员工')
  const targets = targetEmployeeIds.map((id) => getEmployeeUserById(id))
  if (targets.some((target) => !target || target.active === false || !canManageEmployeeUser(request.auth.user, target))) {
    return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '转发对象包含无效或管辖范围外的员工')
  }
  const sourceRecords = messageIds.map((id) => getCommunicationMessageRecordById(id))
  const invalidSource = sourceRecords.find((record) => !record || record.employee_user_id !== employee.id || record.conversation_admin_id !== request.auth.user.id || record.admin_deleted_at || record.recalled_at)
  if (invalidSource || sourceRecords.some((record) => !record)) return errorResponse(response, 409, 'CHAT_FORWARD_SOURCE_INVALID', '部分消息不存在、已删除或已撤回，无法转发')
  const forwarded = []
  targets.forEach((target) => {
    sourceRecords.forEach((source) => {
      const message = createCommunicationMessage({
        employeeUserId: target.id,
        conversationAdminId: request.auth.user.id,
        senderType: 'admin',
        senderUserId: request.auth.user.id,
        senderName: request.auth.user.displayName,
        content: source.content,
        attachment: chatAttachmentFromRecord(source),
        forwardedFromId: source.id,
      })
      forwarded.push(message)
      broadcastChatMessage(target.id, message)
    })
  })
  recordOperation({ userId: request.auth.user.id, action: 'FORWARD_CHAT_MESSAGES', targetType: 'user', targetId: employee.id, detail: { messageIds, employeeIds: targetEmployeeIds, forwardedCount: forwarded.length } })
  response.status(201).json({ data: { messages: forwarded, count: forwarded.length, recipientCount: targets.length } })
})

app.post('/api/admin/communication/:targetId/messages/:messageId/translate', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), async (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const record = getCommunicationMessageRecordById(request.params.messageId)
  if (!record || record.employee_user_id !== employee.id || record.conversation_admin_id !== request.auth.user.id || record.admin_deleted_at || record.recalled_at) {
    return errorResponse(response, 404, 'CHAT_MESSAGE_NOT_FOUND', '消息不存在、已删除或已撤回')
  }
  const sourceText = String(record.content || '').trim() || (record.attachment_name ? `[附件] ${record.attachment_name}` : '')
  try {
    const result = await translateMessageText(sourceText, request.body?.targetLanguage)
    recordOperation({ userId: request.auth.user.id, action: 'TRANSLATE_CHAT_MESSAGE', targetType: 'user', targetId: employee.id, detail: { messageId: record.id, targetLanguage: result.targetLanguage, engine: result.engine } })
    response.json({ data: { ...result, sourceText } })
  } catch (translationError) {
    return errorResponse(response, 400, 'CHAT_TRANSLATION_FAILED', translationError.message || '消息翻译失败')
  }
})

app.post('/api/admin/communication/:targetId/attachments', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  try {
    const message = saveCommunicationAttachment({
      employeeUserId: employee.id,
      conversationAdminId: request.auth.user.id,
      senderType: 'admin',
      senderUserId: request.auth.user.id,
      senderName: request.auth.user.displayName,
      fileName: request.body?.fileName,
      mimeType: request.body?.mimeType,
      contentBase64: request.body?.contentBase64,
      content: request.body?.content,
    })
    recordOperation({ userId: request.auth.user.id, action: 'SEND_CHAT_ATTACHMENT', targetType: 'user', targetId: employee.id, detail: { messageId: message.id, fileName: message.attachment?.name, size: message.attachment?.size } })
    response.status(201).json({ data: message })
  } catch (error) {
    return errorResponse(response, 400, 'CHAT_ATTACHMENT_FAILED', error.message || '附件发送失败')
  }
})

app.get('/api/admin/communication/:messageId/attachment', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const record = getCommunicationMessageRecordById(request.params.messageId)
  if (!record || record.admin_deleted_at || record.recalled_at || !record.attachment_name) return errorResponse(response, 404, 'CHAT_ATTACHMENT_NOT_FOUND', '聊天附件不存在')
  const employee = getEmployeeUserById(record.employee_user_id)
  if (!employee || !canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '无权下载该聊天附件')
  if (!record.attachment_path || !fs.existsSync(record.attachment_path)) return errorResponse(response, 404, 'CHAT_ATTACHMENT_NOT_FOUND', '聊天附件文件已丢失')
  response.download(record.attachment_path, record.attachment_name)
})

app.get('/api/admin/communication/:targetId/messages', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  response.json({ data: { employee: { id: employee.id, name: employee.displayName, departmentName: employee.departmentName || '未分组' }, messages: listCommunicationMessages(employee.id, { conversationAdminId: request.auth.user.id, limit: request.query.limit }) } })
})

app.patch('/api/admin/communication/:targetId/read', requireRole('super_admin', 'admin'), requireMenu('toolbox', '实时沟通'), (request, response) => {
  const employee = resolveCommunicationEmployee(request.params.targetId)
  if (!employee) return errorResponse(response, 404, 'COMMUNICATION_EMPLOYEE_NOT_FOUND', '未找到可沟通的员工账号')
  if (!canManageEmployeeUser(request.auth.user, employee)) return errorResponse(response, 403, 'DATA_SCOPE_DENIED', '该员工不在当前管理员管辖范围内')
  const readAt = markCommunicationMessagesRead(employee.id, request.auth.user.id, 'admin')
  const sockets = employeeChatSockets.get(employee.id)
  sockets?.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'chat-read', employeeUserId: employee.id, adminUserId: request.auth.user.id, readerType: 'admin', readAt }))
  })
  response.json({ data: { readAt } })
})
app.get('/api/admin/communication-logs', requireRole('super_admin', 'admin'), requireMenu('toolbox', '沟通日志'), (request, response) => {
  const scope = ['employee', 'department', 'all'].includes(request.query.scope) ? request.query.scope : 'all'
  const targetId = String(request.query.targetId || '')
  let employees = listEmployeeUsers().filter((employee) => canManageEmployeeUser(request.auth.user, employee))
  if (scope === 'employee') {
    const employee = resolveCommunicationEmployee(targetId)
    employees = employee && canManageEmployeeUser(request.auth.user, employee) ? [employee] : []
  } else if (scope === 'department') {
    const departments = listDepartments()
    const departmentIds = new Set()
    const addDepartment = (id) => {
      if (!id || departmentIds.has(id)) return
      departmentIds.add(id)
      departments.filter((department) => department.parentId === id).forEach((department) => addDepartment(department.id))
    }
    addDepartment(targetId)
    employees = employees.filter((employee) => departmentIds.has(employee.departmentId))
  }
  const result = listCommunicationLogs({
    employeeUserIds: employees.map((employee) => employee.id),
    q: request.query.q,
    direction: request.query.direction,
    limit: request.query.limit,
    offset: request.query.offset,
  })
  response.json({ data: { ...result, scope, targetId, employeeIds: employees.map((employee) => employee.id) } })
})

app.get('/api/portal/information-collections', requireRole('employee'), (request, response) => {
  const items = listEmployeeInformationCollections(request.auth.user.id, { limit: request.query.limit })
  response.json({ data: { items, pendingCount: items.filter((item) => item.recipient.status === 'pending' && item.status === 'active').length } })
})

app.post('/api/portal/information-collections/:id/submit', requireRole('employee'), (request, response) => {
  const collection = listEmployeeInformationCollections(request.auth.user.id, { limit: 300 }).find((item) => item.id === request.params.id)
  if (!collection) return errorResponse(response, 404, 'INFORMATION_COLLECTION_NOT_FOUND', '信息收集任务不存在或已被撤回')
  if (collection.status !== 'active') return errorResponse(response, 409, 'INFORMATION_COLLECTION_CLOSED', '该信息收集任务已结束')
  if (collection.recipient.status === 'submitted') return errorResponse(response, 409, 'INFORMATION_COLLECTION_SUBMITTED', '该信息收集任务已经提交')
  if (collection.dueAt && new Date(collection.dueAt).getTime() <= Date.now()) return errorResponse(response, 409, 'INFORMATION_COLLECTION_EXPIRED', '该信息收集任务已截止')
  const devices = listRecentDevicesForEmployee(request.auth.user.id)
  const requestedDeviceId = String(request.body?.deviceId || '')
  const device = devices.find((item) => item.id === requestedDeviceId) || devices[0] || null
  const department = request.auth.user.departmentId ? getDepartmentById(request.auth.user.departmentId) : null
  const submittedData = buildInformationCollectionSnapshot({
    employee: request.auth.user,
    departmentName: department?.name || '未分组',
    device,
    fields: collection.fields,
  })
  const submitted = submitInformationCollection({
    collectionId: collection.id,
    employeeUserId: request.auth.user.id,
    deviceId: device?.id || null,
    submittedData,
    employeeNote: sanitizeText(request.body?.note, 1000, { multiline: true }),
  })
  if (!submitted) return errorResponse(response, 409, 'INFORMATION_COLLECTION_SUBMIT_FAILED', '提交失败，请刷新后重试')
  recordOperation({ userId: request.auth.user.id, action: 'SUBMIT_INFORMATION_COLLECTION', targetType: 'information_collection', targetId: collection.id, detail: { title: collection.title, deviceId: device?.id || null } })
  response.json({ data: submitted })
})

app.get('/api/portal/questionnaires', requireRole('employee'), (request, response) => {
  const items = listEmployeeQuestionnaires(request.auth.user.id, { limit: request.query.limit })
  response.json({ data: { items, pendingCount: items.filter((item) => item.recipient.status === 'pending' && item.status === 'active').length } })
})

app.post('/api/portal/questionnaires/:id/submit', requireRole('employee'), (request, response) => {
  const questionnaire = listEmployeeQuestionnaires(request.auth.user.id, { limit: 300 }).find((item) => item.id === request.params.id)
  if (!questionnaire) return errorResponse(response, 404, 'QUESTIONNAIRE_NOT_FOUND', '问卷不存在或已删除')
  if (questionnaire.status !== 'active') return errorResponse(response, 409, 'QUESTIONNAIRE_CLOSED', '该问卷已结束')
  if (questionnaire.recipient.status === 'submitted') return errorResponse(response, 409, 'QUESTIONNAIRE_SUBMITTED', '该问卷已经提交')
  if (questionnaire.dueAt && new Date(questionnaire.dueAt).getTime() <= Date.now()) return errorResponse(response, 409, 'QUESTIONNAIRE_EXPIRED', '该问卷已截止')
  let answers
  try { answers = validateQuestionnaireAnswers(questionnaire.questions, request.body?.answers) } catch (validationError) { return errorResponse(response, 400, 'VALIDATION_ERROR', validationError.message) }
  const submitted = submitQuestionnaire({ questionnaireId: questionnaire.id, employeeUserId: request.auth.user.id, answers })
  if (!submitted) return errorResponse(response, 409, 'QUESTIONNAIRE_SUBMIT_FAILED', '提交失败，请刷新后重试')
  recordOperation({ userId: request.auth.user.id, action: 'SUBMIT_QUESTIONNAIRE', targetType: 'questionnaire', targetId: questionnaire.id, detail: { title: questionnaire.title, questionCount: questionnaire.questionCount } })
  response.json({ data: submitted })
})

app.get('/api/portal/todo-tasks', requireRole('employee'), (request, response) => {
  const items = listEmployeeTodoTasks(request.auth.user.id, { limit: request.query.limit })
  response.json({ data: { items, pendingCount: items.filter((item) => item.recipient.status === 'pending' && item.status === 'active').length } })
})

app.post('/api/portal/todo-tasks/:id/complete', requireRole('employee'), (request, response) => {
  const task = listEmployeeTodoTasks(request.auth.user.id, { limit: 300 }).find((item) => item.id === request.params.id)
  if (!task) return errorResponse(response, 404, 'TODO_TASK_NOT_FOUND', '待办任务不存在或已删除')
  if (task.status !== 'active') return errorResponse(response, 409, 'TODO_TASK_CLOSED', '该待办任务已结束')
  if (task.recipient.status === 'completed') return errorResponse(response, 409, 'TODO_TASK_COMPLETED', '该待办任务已经完成')
  if (task.dueAt && new Date(task.dueAt).getTime() <= Date.now()) return errorResponse(response, 409, 'TODO_TASK_EXPIRED', '该待办任务已截止')
  let attachments = []
  try {
    attachments = saveTodoTaskAttachments(request.body?.attachments)
    const completed = completeTodoTask({ taskId: task.id, employeeUserId: request.auth.user.id, completionNote: sanitizeText(request.body?.note, 1000, { multiline: true }), attachments })
    if (!completed) { cleanupTodoAttachmentFiles(attachments); return errorResponse(response, 409, 'TODO_TASK_COMPLETE_FAILED', '完成任务失败，请刷新后重试') }
    recordOperation({ userId: request.auth.user.id, action: 'COMPLETE_TODO_TASK', targetType: 'todo_task', targetId: task.id, detail: { title: task.title, attachmentCount: attachments.length } })
    response.json({ data: completed })
  } catch (error) {
    cleanupTodoAttachmentFiles(attachments)
    return errorResponse(response, 400, 'TODO_ATTACHMENT_FAILED', error.message || '任务附件上传失败')
  }
})

app.get('/api/portal/todo-tasks/:taskId/attachments/:attachmentId/download', requireRole('employee'), (request, response) => {
  const attachment = getTodoTaskAttachment(request.params.attachmentId)
  if (!attachment || attachment.task_id !== request.params.taskId || attachment.employee_user_id !== request.auth.user.id) return errorResponse(response, 404, 'TODO_ATTACHMENT_NOT_FOUND', '任务附件不存在')
  if (!fs.existsSync(attachment.stored_path)) return errorResponse(response, 404, 'TODO_ATTACHMENT_NOT_FOUND', '任务附件文件已丢失')
  response.download(attachment.stored_path, attachment.original_name)
})

app.delete('/api/portal/todo-tasks/:id', requireRole('employee'), (request, response) => {
  const deleted = deleteEmployeeTodoTask(request.params.id, request.auth.user.id)
  if (!deleted) return errorResponse(response, 404, 'TODO_TASK_NOT_FOUND', '待办任务不存在或已删除')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_RECEIVED_TODO_TASK', targetType: 'todo_task', targetId: request.params.id })
  response.json({ data: { id: request.params.id, deleted: true } })
})


app.get('/api/portal/internal-connections', requireRole('employee'), (request, response) => {
  const items = listEmployeeInternalConnections(request.auth.user.id, request.auth.user.departmentId)
  response.json({ data: { items, count: items.length } })
})

app.get('/api/portal/notifications', requireRole('employee'), (request, response) => {
  response.json({ data: { items: listEmployeeNotifications(request.auth.user.id, { limit: request.query.limit }), unreadCount: countEmployeeUnreadNotifications(request.auth.user.id) } })
})

app.patch('/api/portal/notifications/:id/read', requireRole('employee'), (request, response) => {
  const updated = markEmployeeNotificationRead(request.params.id, request.auth.user.id)
  if (!updated) return errorResponse(response, 404, 'NOTIFICATION_NOT_FOUND', '通知消息不存在')
  response.json({ data: { id: request.params.id, read: true } })
})

app.delete('/api/portal/notifications/:id', requireRole('employee'), (request, response) => {
  const deleted = deleteEmployeeNotification(request.params.id, request.auth.user.id)
  if (!deleted) return errorResponse(response, 404, 'NOTIFICATION_NOT_FOUND', '通知消息不存在或已删除')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_RECEIVED_NOTIFICATION', targetType: 'notification', targetId: request.params.id })
  response.json({ data: { id: request.params.id, deleted: true } })
})

app.post('/api/portal/communication/:adminUserId/messages/delete', requireRole('employee'), (request, response) => {
  const adminUser = getAdminUserById(request.params.adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 404, 'COMMUNICATION_ADMIN_NOT_FOUND', '管理员会话不存在')
  const messageIds = normalizeChatIds(request.body?.messageIds, 200)
  if (!messageIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要删除的消息')
  const result = deleteCommunicationMessages({ employeeUserId: request.auth.user.id, conversationAdminId: adminUser.id, messageIds, audience: 'employee' })
  broadcastChatMessagesDeleted(request.auth.user.id, adminUser.id, result.deletedIds, 'employee')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_CHAT_MESSAGES_EMPLOYEE_VIEW', targetType: 'user', targetId: adminUser.id, detail: { messageIds: result.deletedIds, count: result.deletedIds.length } })
  response.json({ data: { ...result, count: result.deletedIds.length } })
})

app.post('/api/portal/communication/:adminUserId/messages/:messageId/recall', requireRole('employee'), (request, response) => {
  const adminUser = getAdminUserById(request.params.adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 404, 'COMMUNICATION_ADMIN_NOT_FOUND', '管理员会话不存在')
  const result = recallCommunicationMessage({
    id: request.params.messageId,
    employeeUserId: request.auth.user.id,
    conversationAdminId: adminUser.id,
    senderType: 'employee',
    senderUserId: request.auth.user.id,
  })
  if (result.error) return errorResponse(response, result.error.status, result.error.code, result.error.message)
  broadcastChatMessageUpdate(request.auth.user.id, result.message)
  recordOperation({ userId: request.auth.user.id, action: 'RECALL_CHAT_MESSAGE', targetType: 'user', targetId: adminUser.id, detail: { messageId: result.message.id } })
  response.json({ data: result.message })
})

app.post('/api/portal/communication/:adminUserId/messages/forward', requireRole('employee'), (request, response) => {
  const adminUser = getAdminUserById(request.params.adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 404, 'COMMUNICATION_ADMIN_NOT_FOUND', '管理员会话不存在')
  const messageIds = normalizeChatIds(request.body?.messageIds, 100)
  const targetAdminIds = normalizeChatIds(request.body?.adminUserIds, 30).filter((id) => id !== adminUser.id)
  if (!messageIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要转发的消息')
  if (!targetAdminIds.length) return errorResponse(response, 400, 'VALIDATION_ERROR', '请至少选择一位其他管理员')
  const existingAdminIds = new Set(listCommunicationConversationsForEmployee(request.auth.user.id).map((item) => item.adminUserId))
  const targets = targetAdminIds.map((id) => getAdminUserById(id))
  if (targets.some((target) => !target || target.role === 'employee' || target.active === false || !existingAdminIds.has(target.id))) {
    return errorResponse(response, 403, 'CHAT_FORWARD_TARGET_DENIED', '只能转发给已有沟通会话的管理员')
  }
  const sourceRecords = messageIds.map((id) => getCommunicationMessageRecordById(id))
  const invalidSource = sourceRecords.find((record) => !record || record.employee_user_id !== request.auth.user.id || record.conversation_admin_id !== adminUser.id || record.employee_deleted_at || record.recalled_at)
  if (invalidSource || sourceRecords.some((record) => !record)) return errorResponse(response, 409, 'CHAT_FORWARD_SOURCE_INVALID', '部分消息不存在、已删除或已撤回，无法转发')
  const forwarded = []
  targets.forEach((target) => {
    sourceRecords.forEach((source) => {
      const message = createCommunicationMessage({
        employeeUserId: request.auth.user.id,
        conversationAdminId: target.id,
        senderType: 'employee',
        senderUserId: request.auth.user.id,
        senderName: request.auth.user.displayName,
        content: source.content,
        attachment: chatAttachmentFromRecord(source),
        forwardedFromId: source.id,
      })
      forwarded.push(message)
      broadcastChatMessage(request.auth.user.id, message)
    })
  })
  recordOperation({ userId: request.auth.user.id, action: 'FORWARD_CHAT_MESSAGES', targetType: 'user', targetId: adminUser.id, detail: { messageIds, adminUserIds: targetAdminIds, forwardedCount: forwarded.length } })
  response.status(201).json({ data: { messages: forwarded, count: forwarded.length, recipientCount: targets.length } })
})

app.post('/api/portal/communication/:adminUserId/messages/:messageId/translate', requireRole('employee'), async (request, response) => {
  const adminUser = getAdminUserById(request.params.adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 404, 'COMMUNICATION_ADMIN_NOT_FOUND', '管理员会话不存在')
  const record = getCommunicationMessageRecordById(request.params.messageId)
  if (!record || record.employee_user_id !== request.auth.user.id || record.conversation_admin_id !== adminUser.id || record.employee_deleted_at || record.recalled_at) {
    return errorResponse(response, 404, 'CHAT_MESSAGE_NOT_FOUND', '消息不存在、已删除或已撤回')
  }
  const sourceText = String(record.content || '').trim() || (record.attachment_name ? `[附件] ${record.attachment_name}` : '')
  try {
    const result = await translateMessageText(sourceText, request.body?.targetLanguage)
    recordOperation({ userId: request.auth.user.id, action: 'TRANSLATE_CHAT_MESSAGE', targetType: 'user', targetId: adminUser.id, detail: { messageId: record.id, targetLanguage: result.targetLanguage, engine: result.engine } })
    response.json({ data: { ...result, sourceText } })
  } catch (translationError) {
    return errorResponse(response, 400, 'CHAT_TRANSLATION_FAILED', translationError.message || '消息翻译失败')
  }
})

app.post('/api/portal/communication/attachments', requireRole('employee'), (request, response) => {
  const adminUserId = String(request.body?.adminUserId || '')
  const adminUser = getAdminUserById(adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 400, 'VALIDATION_ERROR', '请选择要回复的管理员会话')
  try {
    const message = saveCommunicationAttachment({
      employeeUserId: request.auth.user.id,
      conversationAdminId: adminUserId,
      senderType: 'employee',
      senderUserId: request.auth.user.id,
      senderName: request.auth.user.displayName,
      fileName: request.body?.fileName,
      mimeType: request.body?.mimeType,
      contentBase64: request.body?.contentBase64,
      content: request.body?.content,
    })
    response.status(201).json({ data: message })
  } catch (error) {
    return errorResponse(response, 400, 'CHAT_ATTACHMENT_FAILED', error.message || '附件发送失败')
  }
})

app.get('/api/portal/communication/:messageId/attachment', requireRole('employee'), (request, response) => {
  const record = getCommunicationMessageRecordById(request.params.messageId)
  if (!record || record.employee_user_id !== request.auth.user.id || record.employee_deleted_at || record.recalled_at || !record.attachment_name) return errorResponse(response, 404, 'CHAT_ATTACHMENT_NOT_FOUND', '聊天附件不存在')
  if (!record.attachment_path || !fs.existsSync(record.attachment_path)) return errorResponse(response, 404, 'CHAT_ATTACHMENT_NOT_FOUND', '聊天附件文件已丢失')
  response.download(record.attachment_path, record.attachment_name)
})

app.get('/api/portal/communication/conversations', requireRole('employee'), (request, response) => {
  response.json({ data: { conversations: listCommunicationConversationsForEmployee(request.auth.user.id) } })
})
app.patch('/api/portal/communication/:adminUserId/read', requireRole('employee'), (request, response) => {
  const adminUser = getAdminUserById(request.params.adminUserId)
  if (!adminUser || adminUser.role === 'employee') return errorResponse(response, 404, 'COMMUNICATION_ADMIN_NOT_FOUND', '管理员会话不存在')
  const readAt = markCommunicationMessagesRead(request.auth.user.id, adminUser.id, 'employee')
  const sockets = adminChatSockets.get(request.auth.user.id)
  sockets?.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'chat-read', employeeUserId: request.auth.user.id, adminUserId: adminUser.id, readerType: 'employee', readAt }))
  })
  response.json({ data: { readAt } })
})
app.get('/api/portal/communication/messages', requireRole('employee'), (request, response) => {
  const adminUserId = String(request.query.adminUserId || '')
  if (!adminUserId) return response.json({ data: { messages: [] } })
  response.json({ data: { messages: listCommunicationMessages(request.auth.user.id, { conversationAdminId: adminUserId, limit: request.query.limit, audience: 'employee' }) } })
})

app.get('/api/portal/overview', requireRole('employee'), (request, response) => {
  const department = request.auth.user.departmentId ? getDepartmentById(request.auth.user.departmentId) : null
  const devices = listRecentDevicesForEmployee(request.auth.user.id).map((device) => ({
    ...clientView(device),
    computerName: device.computerName,
    presence: getDevicePresence(device.id),
  }))
  response.json({
    data: {
      user: { ...request.auth.user, departmentName: department?.name || '未分组' },
      devices,
      receivedFiles: listEmployeeFileDistributions(request.auth.user.id),
      informationCollections: listEmployeeInformationCollections(request.auth.user.id, { limit: 100 }),
      pendingInformationCollections: countPendingInformationCollections(request.auth.user.id),
      questionnaires: listEmployeeQuestionnaires(request.auth.user.id, { limit: 100 }),
      pendingQuestionnaires: countPendingQuestionnaires(request.auth.user.id),
      todoTasks: listEmployeeTodoTasks(request.auth.user.id, { limit: 100 }),
      pendingTodoTasks: countPendingTodoTasks(request.auth.user.id),
      internalConnections: listEmployeeInternalConnections(request.auth.user.id, request.auth.user.departmentId),
      collectedFields: ['应用名称', '前台窗口标题', '使用时长', '活跃/空闲状态', '硬件资产信息'],
    },
  })
})

app.post('/api/portal/current-device', requireRole('employee'), (request, response) => {
  const deviceId = String(request.body?.deviceId || '')
  const device = getDeviceById(deviceId)
  if (!device) return errorResponse(response, 404, 'DEVICE_NOT_FOUND', '当前电脑尚未在管理端注册')
  const presence = upsertDevicePresence(request.auth.user.id, device.id)
  response.json({ data: { device: { ...clientView(device), computerName: device.computerName, presence } } })
})

app.get('/api/portal/earnings', requireRole('employee'), (request, response) => {
  const deviceId = String(request.query.deviceId || '').trim()
  const data = getPortalEarnings(request.auth.user.id, deviceId)
  if (!data) return errorResponse(response, 404, 'PORTAL_EARNINGS_DEVICE_NOT_FOUND', '当前员工没有可用设备')
  response.json({ data })
})

app.post('/api/presence/heartbeat', requireRole('employee'), (request, response) => {
  const presence = upsertDevicePresence(request.auth.user.id, String(request.body?.deviceId || ''))
  if (!presence) return errorResponse(response, 403, 'DEVICE_NOT_BOUND', '该设备未绑定到当前员工账号')
  response.json({ data: presence })
})

app.post('/api/presence/offline', requireRole('employee'), (request, response) => {
  const deviceId = String(request.body?.deviceId || '')
  const presence = deactivateDevicePresence(request.auth.user.id, deviceId)
  if (!presence || presence.userId !== request.auth.user.id) return errorResponse(response, 403, 'DEVICE_NOT_BOUND', '该设备未绑定到当前员工账号')
  response.json({ data: presence })
})


app.get('/api/portal/files/:id/download', requireRole('employee'), (request, response) => {
  const distribution = getEmployeeFileDistribution(request.params.id, request.auth.user.id)
  if (!distribution) return errorResponse(response, 404, 'FILE_NOT_FOUND', '文件不存在或已删除')
  if (!fs.existsSync(distribution.storedPath)) return errorResponse(response, 404, 'FILE_NOT_FOUND', '文件已丢失')
  markFileDistributionDownloaded(distribution.id, request.auth.user.id)
  recordOperation({ userId: request.auth.user.id, action: 'DOWNLOAD_RECEIVED_FILE', targetType: 'file_distribution', targetId: distribution.id, detail: { fileName: distribution.fileName } })
  response.download(distribution.storedPath, distribution.fileName)
})

app.delete('/api/portal/files/:id', requireRole('employee'), (request, response) => {
  const deleted = deleteEmployeeFileDistribution(request.params.id, request.auth.user.id)
  if (!deleted) return errorResponse(response, 404, 'FILE_NOT_FOUND', '文件不存在或已删除')
  recordOperation({ userId: request.auth.user.id, action: 'DELETE_RECEIVED_FILE', targetType: 'file_distribution', targetId: request.params.id })
  response.json({ data: { id: request.params.id, deleted: true } })
})
app.get('/api/audit/logs', requirePermission('audit:view'), requireMenu('system', '操作日志'), (request, response) => {
  const params = {
    type: String(request.query.type || 'all'),
    q: String(request.query.q || '').trim(),
    action: String(request.query.action || '').trim(),
    from: String(request.query.from || '').trim(),
    to: String(request.query.to || '').trim(),
    limit: request.query.limit,
    offset: request.query.offset,
  }
  if (getDepartmentScope(request.auth.user).all) {
    return response.json({ data: queryAuditLogs(params) })
  }
  const raw = queryAuditLogs({ ...params, limit: 5000, offset: 0, maxLimit: 5000 })
  const scopedItems = raw.items.filter((item) => canViewAuditItem(request.auth.user, item))
  const limit = Math.min(Math.max(Number(request.query.limit || 30), 1), 100)
  const offset = Math.max(Number(request.query.offset || 0), 0)
  const stats = {
    total: scopedItems.length,
    loginTotal: scopedItems.filter((item) => item.type === 'login').length,
    loginFailed: scopedItems.filter((item) => item.type === 'login' && item.success === false).length,
    operationTotal: scopedItems.filter((item) => item.type === 'operation').length,
  }
  response.json({ data: { items: scopedItems.slice(offset, offset + limit), total: scopedItems.length, limit, offset, stats } })
})
app.use('/api', (request, response) => {
  response.status(404).json({ error: { code: 'API_NOT_FOUND', message: `接口不存在：${request.method} ${request.path}` } })
})

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error)
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return errorResponse(response, 400, 'INVALID_JSON', '请求内容不是有效的 JSON')
  }
  if (error?.type === 'entity.too.large') {
    return errorResponse(response, 413, 'PAYLOAD_TOO_LARGE', '请求内容超过允许大小')
  }
  console.error(error)
  response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '服务端处理失败' } })
})

let lastActivityCleanupDay = ''
const cleanupTimer = setInterval(() => {
  deleteExpiredSessions()
  refreshAgentOnlineStatuses()
  expireAgentCommands()
  const today = new Date().toISOString().slice(0, 10)
  if (lastActivityCleanupDay !== today) {
    const result = cleanupSystemData('activity')
    lastActivityCleanupDay = today
    if (result.activityEvents || result.agentHeartbeats) {
      console.log(`[cleanup] activity=${result.activityEvents} heartbeats=${result.agentHeartbeats}`)
    }
  }
}, 30 * 1000)
cleanupTimer.unref()

const httpServer = http.createServer(app)
const agentWebSocketServer = new WebSocketServer({ noServer: true })
const screenWebSocketServer = new WebSocketServer({ noServer: true })
const chatWebSocketServer = new WebSocketServer({ noServer: true })
httpServer.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', 'http://127.0.0.1')
  const deviceId = String(url.searchParams.get('deviceId') || '')
  if (url.pathname === '/agent-ws') {
    const authorization = String(request.headers.authorization || '')
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
    const device = token && deviceId ? findAgentDevice(deviceId, hashToken(token)) : null
    if (!device) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return }
    agentWebSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocket.agentDeviceId = deviceId
      agentWebSocketServer.emit('connection', webSocket, request)
    })
    return
  }
  if (url.pathname === '/admin-chat-ws' || url.pathname === '/portal-chat-ws') {
    const auth = getAuth(request)
    if (!auth) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return }
    if (url.pathname === '/portal-chat-ws') {
      if (auth.user.role !== 'employee') { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return }
      chatWebSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
        webSocket.chatEmployeeId = auth.user.id
        webSocket.chatSenderType = 'employee'
        webSocket.chatUser = auth.user
        chatWebSocketServer.emit('connection', webSocket, request)
      })
      return
    }
    if (auth.user.role === 'employee' || !userHasMenu(auth.user, 'toolbox', '实时沟通')) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return
    }
    const employee = resolveCommunicationEmployee(String(url.searchParams.get('employeeId') || ''))
    if (!employee || !canManageEmployeeUser(auth.user, employee)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return
    }
    chatWebSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocket.chatEmployeeId = employee.id
      webSocket.chatSenderType = 'admin'
      webSocket.chatUser = auth.user
      chatWebSocketServer.emit('connection', webSocket, request)
    })
    return
  }
  if (url.pathname === '/screen-ws' || url.pathname === '/remote-assist-ws') {
    const auth = getAuth(request)
    const device = deviceId ? getDeviceById(deviceId) : null
    const remoteAssist = url.pathname === '/remote-assist-ws'
    const menuItem = remoteAssist ? '远程协助' : '实时屏幕'
    if (!auth) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return }
    if (!device || auth.user.role === 'employee' || !userHasMenu(auth.user, 'toolbox', menuItem) || !canManageDevice(auth.user, device)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return
    }
    if (!isWithinWorkHours()) { socket.write('HTTP/1.1 409 Conflict\r\n\r\n'); socket.destroy(); return }
    const presence = getDevicePresence(deviceId)
    if (presence?.onBreak) { socket.write('HTTP/1.1 409 Conflict\r\n\r\n'); socket.destroy(); return }
    screenWebSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocket.screenDeviceId = deviceId
      webSocket.screenUserId = auth.user.id
      webSocket.screenUser = auth.user
      webSocket.remoteAssist = remoteAssist
      screenWebSocketServer.emit('connection', webSocket, request)
    })
    return
  }
  socket.destroy()
})
screenWebSocketServer.on('connection', (socket, request) => {
  const deviceId = socket.screenDeviceId || ''
  if (!deviceId) { socket.close(); return }
  const fps = Math.min(15, Math.max(1, Number(new URL(request.url || '/', 'http://127.0.0.1').searchParams.get('fps') || 5)))
  socket.streamId = crypto.randomUUID()
  socket.streamPaused = false
  socket.fps = fps
  socket.controlEnabled = false
  socket.remoteInputTimes = []
  addScreenViewer(deviceId, socket)
  socket.send(JSON.stringify({ type: 'screen-stream-ready', streamId: socket.streamId, fps, canControl: Boolean(socket.remoteAssist) }))
  notifyAgent(deviceId, { type: 'screen-stream-start', streamId: socket.streamId, fps })
  socket.on('message', (data) => {
    let event = null
    try { event = JSON.parse(data.toString()) } catch {}
    if (event?.type === 'screen-stream-stop') {
      socket.streamPaused = true
      notifyAgent(deviceId, { type: 'screen-stream-stop', streamId: socket.streamId })
      socket.send(JSON.stringify({ type: 'screen-stream-paused', streamId: socket.streamId }))
    }
    if (event?.type === 'screen-stream-start') {
      const nextFPS = Math.min(15, Math.max(1, Number(event.fps || fps)))
      socket.streamId = crypto.randomUUID()
      socket.streamPaused = false
      socket.fps = nextFPS
      notifyAgent(deviceId, { type: 'screen-stream-start', streamId: socket.streamId, fps: nextFPS })
      socket.send(JSON.stringify({ type: 'screen-stream-ready', streamId: socket.streamId, fps: nextFPS, canControl: Boolean(socket.remoteAssist) }))
    }
    if (event?.type === 'remote-control-start' && socket.remoteAssist) {
      socket.controlEnabled = true
      recordOperation({ userId: socket.screenUserId, action: 'REMOTE_ASSIST_START', targetType: 'device', targetId: deviceId, detail: { socket: 'remote-assist-ws' } })
      socket.send(JSON.stringify({ type: 'remote-control-enabled' }))
    }
    if (event?.type === 'remote-control-stop' && socket.remoteAssist) {
      if (socket.controlEnabled) recordOperation({ userId: socket.screenUserId, action: 'REMOTE_ASSIST_STOP', targetType: 'device', targetId: deviceId, detail: { socket: 'remote-assist-ws' } })
      socket.controlEnabled = false
      socket.send(JSON.stringify({ type: 'remote-control-stopped' }))
    }
    if (event?.type === 'remote-input' && socket.remoteAssist) {
      if (!socket.controlEnabled) {
        socket.send(JSON.stringify({ type: 'remote-control-error', message: '请先开启远程控制' }))
        return
      }
      const now = Date.now()
      socket.remoteInputTimes = socket.remoteInputTimes.filter((time) => now - time < 1000)
      if (socket.remoteInputTimes.length >= 30) {
        socket.send(JSON.stringify({ type: 'remote-input-result', requestId: event.requestId || '', delivered: false, message: '操作过于频繁，请稍后再试' }))
        return
      }
      socket.remoteInputTimes.push(now)
      const normalized = normalizeRemoteInput(event.input)
      if (normalized.error) {
        socket.send(JSON.stringify({ type: 'remote-control-error', message: normalized.error }))
        return
      }
      const delivered = notifyAgent(deviceId, { type: 'remote-input', input: normalized.input })
      socket.send(JSON.stringify({ type: 'remote-input-result', requestId: event.requestId || '', delivered: delivered > 0 }))
    }
  })
  socket.on('close', () => {
    if (socket.controlEnabled && socket.remoteAssist) {
      recordOperation({ userId: socket.screenUserId, action: 'REMOTE_ASSIST_STOP', targetType: 'device', targetId: deviceId, detail: { reason: 'connection_closed' } })
    }
    const remaining = removeScreenViewer(deviceId, socket)
    if (remaining === 0) notifyAgent(deviceId, { type: 'screen-stream-stop', streamId: socket.streamId })
  })
  socket.on('error', () => removeScreenViewer(deviceId, socket))
})
chatWebSocketServer.on('connection', (socket) => {
  const employeeUserId = socket.chatEmployeeId || ''
  if (!employeeUserId) { socket.close(); return }
  const socketMap = socket.chatSenderType === 'admin' ? adminChatSockets : employeeChatSockets
  addChatSocket(socketMap, employeeUserId, socket)
  socket.chatMessageTimes = []
  socket.send(JSON.stringify({ type: 'chat-ready', employeeUserId, senderType: socket.chatSenderType, adminUserId: socket.chatSenderType === 'admin' ? socket.chatUser.id : null }))
  socket.on('message', (data) => {
    let event = null
    try { event = JSON.parse(data.toString()) } catch {}
    if (event?.type === 'chat-read') {
      if (socket.chatSenderType === 'admin') {
        const readAt = markCommunicationMessagesRead(employeeUserId, socket.chatUser.id, 'admin')
        employeeChatSockets.get(employeeUserId)?.forEach((target) => {
          if (target.readyState === WebSocket.OPEN) target.send(JSON.stringify({ type: 'chat-read', employeeUserId, adminUserId: socket.chatUser.id, readerType: 'admin', readAt }))
        })
      } else {
        const adminUserId = String(event.adminUserId || '')
        const adminUser = getAdminUserById(adminUserId)
        if (adminUser && adminUser.role !== 'employee') {
          const readAt = markCommunicationMessagesRead(employeeUserId, adminUserId, 'employee')
          adminChatSockets.get(employeeUserId)?.forEach((target) => {
            if (target.readyState === WebSocket.OPEN && target.chatUser?.id === adminUserId) target.send(JSON.stringify({ type: 'chat-read', employeeUserId, adminUserId, readerType: 'employee', readAt }))
          })
        }
      }
      return
    }
    if (event?.type !== 'chat-send') return
    const now = Date.now()
    socket.chatMessageTimes = socket.chatMessageTimes.filter((time) => now - time < 5000)
    if (socket.chatMessageTimes.length >= 15) {
      socket.send(JSON.stringify({ type: 'chat-error', message: '消息发送过于频繁，请稍后再试' }))
      return
    }
    socket.chatMessageTimes.push(now)
    const content = String(event.content || '').trim()
    if (!content) {
      socket.send(JSON.stringify({ type: 'chat-error', message: '消息内容不能为空' }))
      return
    }
    if (content.length > 2000) {
      socket.send(JSON.stringify({ type: 'chat-error', message: '消息不能超过 2000 个字符' }))
      return
    }
    const conversationAdminId = socket.chatSenderType === 'admin' ? socket.chatUser.id : String(event.adminUserId || '')
    const conversationAdmin = getAdminUserById(conversationAdminId)
    if (!conversationAdmin || conversationAdmin.role === 'employee') {
      socket.send(JSON.stringify({ type: 'chat-error', message: '请选择要发送的管理员会话' }))
      return
    }
    const message = createCommunicationMessage({
      employeeUserId,
      conversationAdminId,
      senderType: socket.chatSenderType,
      senderUserId: socket.chatUser.id,
      senderName: socket.chatUser.displayName,
      content,
    })
    if (socket.chatSenderType === 'admin') {
      recordOperation({ userId: socket.chatUser.id, action: 'SEND_EMPLOYEE_CHAT_MESSAGE', targetType: 'user', targetId: employeeUserId, detail: { messageId: message.id } })
    }
    broadcastChatMessage(employeeUserId, message)
  })
  socket.on('close', () => removeChatSocket(socketMap, employeeUserId, socket))
  socket.on('error', () => removeChatSocket(socketMap, employeeUserId, socket))
})
agentWebSocketServer.on('connection', (socket, request) => {
  const deviceId = socket.agentDeviceId || ''
  if (!deviceId) { socket.close(); return }
  addAgentSocket(deviceId, socket)
  socket.send(JSON.stringify({ type: 'connected', deviceId, serverTime: new Date().toISOString() }))
  const viewers = screenViewers.get(deviceId)
  viewers?.forEach((viewer) => {
    if (viewer.readyState === WebSocket.OPEN && !viewer.streamPaused) {
      notifyAgent(deviceId, { type: 'screen-stream-start', streamId: viewer.streamId, fps: viewer.fps || 5 })
    }
  })
  socket.on('message', (data) => {
    const text = data.toString()
    let event = null
    try { event = JSON.parse(text) } catch {}
    if (event?.type === 'screen-frame' && String(event.streamId || '').startsWith('screen-recording:')) { try { recordScreenRecordingFrame(String(event.streamId).slice('screen-recording:'.length), event, deviceId) } catch (error) { console.error('[screen-recording] save stream frame failed', error) } }
    if (event?.type === 'screen-frame' || event?.type === 'screen-stream-error') forwardScreenEvent(deviceId, text)
  })
  socket.on('close', () => removeAgentSocket(deviceId, socket))
  socket.on('error', () => removeAgentSocket(deviceId, socket))
})
const agentWebSocketPing = setInterval(() => {
  agentSockets.forEach((sockets) => sockets.forEach((socket) => {
    if (socket.readyState === WebSocket.OPEN) socket.ping()
  }))
}, 30000)
agentWebSocketPing.unref()
if (process.env.NODE_ENV !== 'test') startScreenRecordingScheduler({ notifyAgent })
if (process.env.NODE_ENV !== 'test') {
  const cleanupTimer = setInterval(() => {
    try {
      const result = cleanupScreenRecordings()
      if (result.deleted) console.log('[screen-recording] auto cleaned', result.deleted)
    } catch (error) {
      console.error('[screen-recording] cleanup failed', error.message)
    }
  }, 60 * 60 * 1000)
  cleanupTimer.unref()
}
if (process.env.NODE_ENV !== 'test') startSecurityAlertScheduler({ intervalMs: 60000, hours: 1 })

const desktopUpdateDirectory = path.resolve(serverDirectory, '../apps/admin-desktop/release')
if (fs.existsSync(desktopUpdateDirectory)) app.use('/desktop-updates', express.static(desktopUpdateDirectory))
const employeeDesktopUpdateDirectory = path.resolve(serverDirectory, '../apps/employee-desktop/release')
if (fs.existsSync(employeeDesktopUpdateDirectory)) app.use('/employee-desktop-updates', express.static(employeeDesktopUpdateDirectory))

const clientDistDirectory = path.resolve(serverDirectory, '../dist')
if (fs.existsSync(clientDistDirectory)) {
  app.use(express.static(clientDistDirectory))
  app.use((request, response, next) => {
    if (request.method !== 'GET' || request.path.startsWith('/api')) return next()
    response.sendFile(path.join(clientDistDirectory, 'index.html'))
  })
}

export default app
export { httpServer, agentSockets }

if (process.env.NODE_ENV !== 'test') {
  httpServer.listen(PORT, HOST, () => {
    console.log(`[api] listening on http://${HOST}:${PORT}`)
    console.log(`[api] local access: http://127.0.0.1:${PORT}`)
    for (const address of getLanServerAddresses({ socket: { localPort: PORT }, headers: {} })) console.log(`[api] LAN access: ${address}`)
    console.log(`[api] database ${databaseFile}`)
  })
}
