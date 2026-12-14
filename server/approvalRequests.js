import crypto from 'node:crypto'
import { db } from './database.js'

const mapStep = (row) => ({
  id: row.id,
  requestId: row.request_id,
  stepIndex: Number(row.step_index),
  name: row.name,
  approverType: row.approver_type,
  approverId: row.approver_id || null,
  approverName: row.approver_name,
  status: row.status,
  decidedBy: row.decided_by || null,
  decidedByName: row.decided_by_name || '',
  decisionNote: row.decision_note || '',
  decidedAt: row.decided_at || null,
  createdAt: row.created_at,
})

const mapRequest = (row, steps = []) => {
  const currentStep = steps.find((step) => step.stepIndex === Number(row.current_step_index)) || null
  return {
    id: row.id,
    workflowTemplateId: row.workflow_template_id || null,
    workflowName: row.workflow_name,
    category: row.category,
    requesterUserId: row.requester_user_id,
    requesterName: row.requester_name,
    departmentId: row.department_id || null,
    departmentName: row.department_name || '未分组',
    title: row.title,
    reason: row.reason || '',
    status: row.status,
    currentStepIndex: Number(row.current_step_index),
    currentStep,
    steps,
    stepCount: steps.length,
    approvedStepCount: steps.filter((step) => step.status === 'approved').length,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
  }
}

export function getApprovalRequestById(id) {
  const row = db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id)
  if (!row) return null
  const steps = db.prepare('SELECT * FROM approval_request_steps WHERE request_id = ? ORDER BY step_index').all(id).map(mapStep)
  return mapRequest(row, steps)
}

export function listApprovalRequestsForEmployee(employeeUserId) {
  return db.prepare('SELECT * FROM approval_requests WHERE requester_user_id = ? ORDER BY created_at DESC').all(employeeUserId).map((row) => getApprovalRequestById(row.id))
}

export function listAllApprovalRequests() {
  return db.prepare('SELECT * FROM approval_requests ORDER BY created_at DESC').all().map((row) => getApprovalRequestById(row.id))
}

export function createApprovalRequest({ template, requester, departmentName, title, reason = '' }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO approval_requests (id, tenant_id, workflow_template_id, workflow_name, category, requester_user_id, requester_name, department_id, department_name, title, reason, status, current_step_index, created_at, updated_at)
      VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`).run(id, template.id, template.name, template.category, requester.id, requester.displayName, requester.departmentId || null, departmentName, title, reason, timestamp, timestamp)
    const insertStep = db.prepare(`INSERT INTO approval_request_steps (id, request_id, step_index, name, approver_type, approver_id, approver_name, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
    template.steps.forEach((step, index) => insertStep.run(crypto.randomUUID(), id, index, step.name, step.approverType, step.approverId || null, step.approverName, timestamp))
    db.exec('COMMIT')
    return getApprovalRequestById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function decideApprovalRequest({ requestId, decision, approver, note = '' }) {
  const existing = getApprovalRequestById(requestId)
  if (!existing || existing.status !== 'pending' || !existing.currentStep) return { request: existing, conflict: true }
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    const stepStatus = decision === 'approve' ? 'approved' : 'rejected'
    const result = db.prepare(`UPDATE approval_request_steps SET status = ?, decided_by = ?, decided_by_name = ?, decision_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'`)
      .run(stepStatus, approver.id, approver.displayName, String(note || '').trim().slice(0, 1000), timestamp, existing.currentStep.id)
    if (!result.changes) { db.exec('ROLLBACK'); return { request: getApprovalRequestById(requestId), conflict: true } }
    const nextStepIndex = existing.currentStepIndex + 1
    if (decision === 'reject') {
      db.prepare(`UPDATE approval_requests SET status = 'rejected', updated_at = ?, completed_at = ? WHERE id = ?`).run(timestamp, timestamp, requestId)
      db.prepare(`UPDATE approval_request_steps SET status = 'cancelled' WHERE request_id = ? AND step_index > ? AND status = 'pending'`).run(requestId, existing.currentStepIndex)
    } else if (nextStepIndex < existing.stepCount) {
      db.prepare(`UPDATE approval_requests SET current_step_index = ?, updated_at = ? WHERE id = ?`).run(nextStepIndex, timestamp, requestId)
    } else {
      db.prepare(`UPDATE approval_requests SET status = 'approved', updated_at = ?, completed_at = ? WHERE id = ?`).run(timestamp, timestamp, requestId)
    }
    db.exec('COMMIT')
    return { request: getApprovalRequestById(requestId), conflict: false }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function cancelApprovalRequest(requestId, employeeUserId) {
  const existing = getApprovalRequestById(requestId)
  if (!existing || existing.requesterUserId !== employeeUserId || existing.status !== 'pending') return null
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`UPDATE approval_requests SET status = 'cancelled', updated_at = ?, completed_at = ? WHERE id = ? AND status = 'pending'`).run(timestamp, timestamp, requestId)
    db.prepare(`UPDATE approval_request_steps SET status = 'cancelled' WHERE request_id = ? AND status = 'pending'`).run(requestId)
    db.exec('COMMIT')
    return getApprovalRequestById(requestId)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}