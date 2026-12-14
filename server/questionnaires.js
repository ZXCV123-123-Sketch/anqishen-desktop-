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
  FROM questionnaire_recipients r
  LEFT JOIN users u ON u.id = r.employee_user_id
  LEFT JOIN departments d ON d.id = u.department_id`

const mapRecipient = (row) => ({
  id: row.id,
  questionnaireId: row.questionnaire_id,
  employeeUserId: row.employee_user_id,
  employeeName: row.display_name || '已删除员工',
  username: row.username || '',
  employeeNo: row.employee_no || '',
  departmentName: row.department_name || '未分组',
  active: Boolean(row.employee_active),
  status: row.status,
  answers: row.answers ? parseJson(row.answers, {}) : null,
  submittedAt: row.submitted_at || null,
  createdAt: row.created_at,
})

export function summarizeQuestionnaireQuestions(questions, recipients) {
  return questions.map((question) => {
  const submitted = recipients.filter((recipient) => recipient.status === 'submitted' && recipient.answers)
  const values = submitted.map((recipient) => recipient.answers[question.id]).filter((value) => value !== undefined && value !== null && value !== '')
  if (question.type === 'single') {
    return { questionId: question.id, answeredCount: values.length, options: question.options.map((option) => ({ label: option, count: values.filter((value) => value === option).length })) }
  }
  if (question.type === 'multiple') {
    return { questionId: question.id, answeredCount: values.length, options: question.options.map((option) => ({ label: option, count: values.filter((value) => Array.isArray(value) && value.includes(option)).length })) }
  }
  if (question.type === 'rating') {
    const numeric = values.map(Number).filter((value) => Number.isFinite(value) && value >= 1 && value <= 5)
    const average = numeric.length ? numeric.reduce((total, value) => total + value, 0) / numeric.length : 0
    return { questionId: question.id, answeredCount: numeric.length, average: Number(average.toFixed(1)), options: [1, 2, 3, 4, 5].map((rating) => ({ label: `${rating} 分`, count: numeric.filter((value) => value === rating).length })) }
  }
    return {
      questionId: question.id,
      answeredCount: values.length,
      textAnswers: submitted
        .filter((recipient) => String(recipient.answers[question.id] || '').trim())
        .slice(0, 20)
        .map((recipient) => ({ employeeName: recipient.employeeName, departmentName: recipient.departmentName, answer: String(recipient.answers[question.id]).slice(0, 2000) })),
    }
  })
}

const mapQuestionnaire = (row, recipients = []) => {
  const questions = parseJson(row.questions, [])
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    questions,
    questionCount: questions.length,
    dueAt: row.due_at || null,
    status: row.status,
    adminDeletedAt: row.admin_deleted_at || null,
    createdBy: row.created_by || null,
    senderName: row.sender_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    recipients,
    recipientCount: recipients.length,
    submittedCount: recipients.filter((recipient) => recipient.status === 'submitted').length,
    pendingCount: recipients.filter((recipient) => recipient.status !== 'submitted').length,
    questionStats: summarizeQuestionnaireQuestions(questions, recipients),
  }
}

export function getQuestionnaireById(id) {
  const row = db.prepare('SELECT * FROM questionnaires WHERE id = ?').get(id)
  if (!row) return null
  const recipients = db.prepare(`${recipientSelect} WHERE r.questionnaire_id = ? ORDER BY r.created_at, u.display_name`).all(id).map(mapRecipient)
  return mapQuestionnaire(row, recipients)
}

export function listQuestionnaires({ limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  return db.prepare('SELECT * FROM questionnaires WHERE admin_deleted_at IS NULL ORDER BY created_at DESC LIMIT ?').all(safeLimit)
    .map((row) => getQuestionnaireById(row.id))
    .filter((questionnaire) => questionnaire && questionnaire.recipientCount > 0)
}

export function createQuestionnaire({ title, description = '', questions = [], dueAt = null, createdBy = null, senderName, employeeUserIds = [] }) {
  const id = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  const uniqueEmployeeIds = [...new Set(employeeUserIds.map(String).filter(Boolean))]
  if (!uniqueEmployeeIds.length) throw new Error('请至少选择一名员工')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO questionnaires
      (id, tenant_id, title, description, questions, due_at, status, created_by, sender_name, created_at, updated_at)
      VALUES (?, 'company', ?, ?, ?, ?, 'active', ?, ?, ?, ?)`)
      .run(id, title, description, JSON.stringify(questions), dueAt || null, createdBy || null, senderName, timestamp, timestamp)
    const insertRecipient = db.prepare(`INSERT INTO questionnaire_recipients
      (id, questionnaire_id, employee_user_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
    uniqueEmployeeIds.forEach((employeeUserId) => insertRecipient.run(crypto.randomUUID(), id, employeeUserId, timestamp))
    db.exec('COMMIT')
    return getQuestionnaireById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function listEmployeeQuestionnaires(employeeUserId, { limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300)
  const rows = db.prepare(`SELECT q.*, r.id AS recipient_id, r.status AS recipient_status,
      r.answers, r.submitted_at, r.created_at AS recipient_created_at
    FROM questionnaire_recipients r
    JOIN questionnaires q ON q.id = r.questionnaire_id
    WHERE r.employee_user_id = ? AND r.deleted_at IS NULL AND q.admin_deleted_at IS NULL
    ORDER BY q.created_at DESC LIMIT ?`).all(employeeUserId, safeLimit)
  return rows.map((row) => ({
    ...mapQuestionnaire(row, []),
    recipient: {
      id: row.recipient_id,
      status: row.recipient_status,
      answers: row.answers ? parseJson(row.answers, {}) : null,
      submittedAt: row.submitted_at || null,
      createdAt: row.recipient_created_at,
    },
  }))
}

export function countPendingQuestionnaires(employeeUserId) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM questionnaire_recipients r
    JOIN questionnaires q ON q.id = r.questionnaire_id
    WHERE r.employee_user_id = ? AND r.status = 'pending' AND r.deleted_at IS NULL AND q.status = 'active' AND q.admin_deleted_at IS NULL AND (q.due_at IS NULL OR q.due_at > ?)`).get(employeeUserId, new Date().toISOString())?.count || 0)
}

export function submitQuestionnaire({ questionnaireId, employeeUserId, answers = {} }) {
  const timestamp = new Date().toISOString()
  const result = db.prepare(`UPDATE questionnaire_recipients
    SET status = 'submitted', answers = ?, submitted_at = ?
    WHERE questionnaire_id = ? AND employee_user_id = ? AND status = 'pending' AND deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM questionnaires WHERE id = ? AND status = 'active' AND admin_deleted_at IS NULL AND (due_at IS NULL OR due_at > ?)
    )`).run(JSON.stringify(answers), timestamp, questionnaireId, employeeUserId, questionnaireId, timestamp)
  if (!result.changes) return null
  return listEmployeeQuestionnaires(employeeUserId, { limit: 300 }).find((item) => item.id === questionnaireId) || null
}

export function deleteQuestionnaire(id) {
  const existing = getQuestionnaireById(id)
  if (!existing) return null
  const timestamp = new Date().toISOString()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('UPDATE questionnaires SET admin_deleted_at = ?, updated_at = ? WHERE id = ?').run(timestamp, timestamp, id)
    db.prepare('UPDATE questionnaire_recipients SET deleted_at = COALESCE(deleted_at, ?) WHERE questionnaire_id = ?').run(timestamp, id)
    db.exec('COMMIT')
    return existing
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
