import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { orgTree, employeeIndex, parentIndex } from '../src/data.js'
import { hashPassword } from './security.js'
import { domainFromTitle, isLikelySearchTitle } from '../src/networkSearch.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, 'data')
fs.mkdirSync(dataDir, { recursive: true })
const databasePath = process.env.DB_PATH || path.join(dataDir, 'anqishen.db')

export const db = new DatabaseSync(databasePath)
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
db.exec(`
  CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    employee_no TEXT,
    department_id TEXT,
    all_departments INTEGER NOT NULL DEFAULT 1,
    managed_departments TEXT NOT NULL DEFAULT '[]',
    managed_devices TEXT NOT NULL DEFAULT '[]',
    all_menus INTEGER NOT NULL DEFAULT 1,
    menu_permissions TEXT NOT NULL DEFAULT '[]',
    must_change_password INTEGER NOT NULL DEFAULT 0,
    valid_until TEXT,
    password_changed_at TEXT,
    locked_until TEXT,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS roles (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    permissions TEXT NOT NULL DEFAULT '[]',
    builtin INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'department',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'employee',
    ip TEXT,
    online INTEGER NOT NULL DEFAULT 0,
    client_id TEXT,
    mac TEXT,
    access_ip TEXT,
    computer_name TEXT,
    os TEXT,
    client_version TEXT NOT NULL DEFAULT '5.1.20.2610',
    model TEXT,
    processor TEXT,
    processor_cores TEXT NOT NULL DEFAULT '[]',
    memory TEXT,
    graphics TEXT,
    storage TEXT,
    audio_devices TEXT NOT NULL DEFAULT '[]',
    network_type TEXT,
    last_seen_at TEXT,
    agent_revoked_at TEXT,
    agent_revoked_reason TEXT,
    capabilities TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_device_bindings (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, device_id)
  );

  CREATE TABLE IF NOT EXISTS device_presence (
    device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    logged_out_at TEXT
  );

  CREATE TABLE IF NOT EXISTS agent_enrollments (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_by TEXT,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    revoked_at TEXT,
    revoked_by TEXT,
    revoked_reason TEXT,
    created_at TEXT NOT NULL
  );


  CREATE TABLE IF NOT EXISTS agent_heartbeats (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    ip TEXT,
    idle_seconds INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    received_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_events (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    app_name TEXT NOT NULL,
    process_name TEXT,
    window_title TEXT,
    category TEXT NOT NULL DEFAULT 'other',
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL,
    idle_seconds INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS agent_commands (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    command_type TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    delivered_at TEXT,
    completed_at TEXT,
    result TEXT,
    error_message TEXT
  );

  CREATE TABLE IF NOT EXISTS policies (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company',
    name TEXT NOT NULL,
    description TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    priority INTEGER NOT NULL DEFAULT 100,
    scope_department_ids TEXT NOT NULL DEFAULT '[]',
    scope_employee_ids TEXT NOT NULL DEFAULT '[]',
    rules TEXT NOT NULL DEFAULT '{}',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS policy_sync_logs (
    id TEXT PRIMARY KEY,
    policy_id TEXT REFERENCES policies(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    command_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    error_message TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS policy_events (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    policy_id TEXT REFERENCES policies(id) ON DELETE SET NULL,
    rule_type TEXT NOT NULL,
    event_type TEXT NOT NULL,
    action TEXT,
    target TEXT,
    detail TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_application_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    patterns TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'other',
    standard INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_url_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    domains TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'other',
    standard INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS file_distributions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    mime_type TEXT,
    file_size INTEGER NOT NULL,
    uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS file_distribution_recipients (
    distribution_id TEXT NOT NULL REFERENCES file_distributions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    downloaded_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (distribution_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS file_distribution_device_recipients (
    distribution_id TEXT NOT NULL REFERENCES file_distributions(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    command_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    error_message TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    PRIMARY KEY (distribution_id, device_id)
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    revoked_at TEXT,
    revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    admin_deleted_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_recipients (
    id TEXT PRIMARY KEY,
    notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    employee_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'waiting',
    command_id TEXT,
    delivered_at TEXT,
    read_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notification_time ON notifications(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notification_recipient_user ON notification_recipients(employee_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notification_recipient_command ON notification_recipients(command_id);

  CREATE TABLE IF NOT EXISTS information_collections (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    fields TEXT NOT NULL DEFAULT '[]',
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    admin_deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS information_collection_recipients (
    id TEXT PRIMARY KEY,
    collection_id TEXT NOT NULL REFERENCES information_collections(id) ON DELETE CASCADE,
    employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
    submitted_data TEXT,
    employee_note TEXT,
    submitted_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(collection_id, employee_user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_information_collections_time ON information_collections(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_information_collection_recipient_user ON information_collection_recipients(employee_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_information_collection_recipient_collection ON information_collection_recipients(collection_id, status);

  CREATE TABLE IF NOT EXISTS questionnaires (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    questions TEXT NOT NULL DEFAULT '[]',
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    admin_deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS questionnaire_recipients (
    id TEXT PRIMARY KEY,
    questionnaire_id TEXT NOT NULL REFERENCES questionnaires(id) ON DELETE CASCADE,
    employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    answers TEXT,
    submitted_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(questionnaire_id, employee_user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_questionnaires_time ON questionnaires(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_questionnaire_recipient_user ON questionnaire_recipients(employee_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_questionnaire_recipient_questionnaire ON questionnaire_recipients(questionnaire_id, status);

  CREATE TABLE IF NOT EXISTS todo_tasks (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL DEFAULT 'normal',
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS todo_task_recipients (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES todo_tasks(id) ON DELETE CASCADE,
    employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    completion_note TEXT,
    completed_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(task_id, employee_user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_todo_tasks_time ON todo_tasks(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_todo_task_recipient_user ON todo_task_recipients(employee_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_todo_task_recipient_task ON todo_task_recipients(task_id, status);

  CREATE TABLE IF NOT EXISTS todo_task_attachments (
    id TEXT PRIMARY KEY,
    recipient_id TEXT NOT NULL REFERENCES todo_task_recipients(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    mime_type TEXT,
    file_size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_todo_task_attachment_recipient ON todo_task_attachments(recipient_id, created_at);

  CREATE TABLE IF NOT EXISTS usb_storage_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    vendor_id TEXT,
    product_id TEXT,
    serial_number TEXT,
    capacity TEXT,
    action TEXT NOT NULL DEFAULT 'allow',
    enabled INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_usb_storage_rules_time ON usb_storage_rules(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_usb_storage_rules_action ON usb_storage_rules(action, enabled);

  CREATE TABLE IF NOT EXISTS website_library_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    domains TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'other',
    action TEXT NOT NULL DEFAULT 'audit',
    enabled INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    all_employees INTEGER NOT NULL DEFAULT 0,
    department_ids TEXT NOT NULL DEFAULT '[]',
    employee_ids TEXT NOT NULL DEFAULT '[]',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_website_library_rules_time ON website_library_rules(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_website_library_rules_action ON website_library_rules(action, enabled);

  CREATE TABLE IF NOT EXISTS internal_connection_resources (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    resource_type TEXT NOT NULL DEFAULT 'web',
    address TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    all_employees INTEGER NOT NULL DEFAULT 0,
    department_ids TEXT NOT NULL DEFAULT '[]',
    employee_ids TEXT NOT NULL DEFAULT '[]',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_internal_connection_resources_time ON internal_connection_resources(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_internal_connection_resources_type ON internal_connection_resources(resource_type, enabled);

  CREATE TABLE IF NOT EXISTS approval_workflow_templates (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    description TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '[]',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_approval_workflow_templates_time ON approval_workflow_templates(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_approval_workflow_templates_category ON approval_workflow_templates(category, enabled);

  CREATE TABLE IF NOT EXISTS watermark_templates (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    watermark_type TEXT NOT NULL DEFAULT 'screen',
    content TEXT NOT NULL,
    layout TEXT NOT NULL DEFAULT 'diagonal',
    color TEXT NOT NULL DEFAULT '#6b8eb5',
    opacity INTEGER NOT NULL DEFAULT 18,
    font_size INTEGER NOT NULL DEFAULT 22,
    rotation INTEGER NOT NULL DEFAULT -28,
    density INTEGER NOT NULL DEFAULT 3,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_watermark_templates_time ON watermark_templates(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_watermark_templates_type ON watermark_templates(watermark_type, enabled);

  CREATE TABLE IF NOT EXISTS condition_library_templates (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    description TEXT NOT NULL DEFAULT '',
    match_mode TEXT NOT NULL DEFAULT 'all',
    conditions TEXT NOT NULL DEFAULT '[]',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_condition_library_templates_time ON condition_library_templates(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_condition_library_templates_category ON condition_library_templates(category, enabled);

  CREATE TABLE IF NOT EXISTS face_library_templates (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    employee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    employee_name TEXT NOT NULL,
    name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    image_size INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_face_library_templates_time ON face_library_templates(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_face_library_templates_employee ON face_library_templates(employee_user_id, enabled);

  CREATE TABLE IF NOT EXISTS approval_requests (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'company' REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_template_id TEXT REFERENCES approval_workflow_templates(id) ON DELETE SET NULL,
    workflow_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    requester_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requester_name TEXT NOT NULL,
    department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
    department_name TEXT NOT NULL DEFAULT '未分组',
    title TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    current_step_index INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_approval_requests_requester ON approval_requests(requester_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON approval_requests(status, current_step_index, created_at DESC);

  CREATE TABLE IF NOT EXISTS approval_request_steps (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
    step_index INTEGER NOT NULL,
    name TEXT NOT NULL,
    approver_type TEXT NOT NULL,
    approver_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    approver_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    decided_by_name TEXT,
    decision_note TEXT NOT NULL DEFAULT '',
    decided_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(request_id, step_index)
  );

  CREATE INDEX IF NOT EXISTS idx_approval_request_steps_request ON approval_request_steps(request_id, step_index);

  CREATE TABLE IF NOT EXISTS communication_messages (
    id TEXT PRIMARY KEY,
    employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_type TEXT NOT NULL CHECK (sender_type IN ('admin', 'employee')),
    sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_communication_employee_time
    ON communication_messages(employee_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_communication_time
    ON communication_messages(created_at DESC);

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    remember INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS login_audits (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    success INTEGER NOT NULL,
    reason TEXT,
    ip TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    id TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS operation_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    detail TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_departments_tenant ON departments(tenant_id);
  CREATE INDEX IF NOT EXISTS idx_departments_parent ON departments(parent_id);
  CREATE INDEX IF NOT EXISTS idx_devices_department ON devices(department_id);
  CREATE INDEX IF NOT EXISTS idx_user_device_bindings_device ON user_device_bindings(device_id);
  CREATE INDEX IF NOT EXISTS idx_device_presence_expires ON device_presence(expires_at);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_agent_enrollments_hash ON agent_enrollments(token_hash);
  CREATE INDEX IF NOT EXISTS idx_heartbeats_device_time ON agent_heartbeats(device_id, received_at);
  CREATE INDEX IF NOT EXISTS idx_activity_device_time ON activity_events(device_id, started_at);
  CREATE INDEX IF NOT EXISTS idx_agent_commands_device_status ON agent_commands(device_id, status, created_at);
  CREATE INDEX IF NOT EXISTS idx_agent_commands_expiry ON agent_commands(status, expires_at);
  CREATE INDEX IF NOT EXISTS idx_file_distributions_time ON file_distributions(created_at);
  CREATE INDEX IF NOT EXISTS idx_custom_application_rules_enabled ON custom_application_rules(enabled, updated_at);
  CREATE INDEX IF NOT EXISTS idx_custom_url_rules_enabled ON custom_url_rules(enabled, updated_at);
  CREATE INDEX IF NOT EXISTS idx_policies_priority ON policies(enabled, priority, updated_at);
  CREATE INDEX IF NOT EXISTS idx_policy_sync_device ON policy_sync_logs(device_id, status, created_at);
  CREATE INDEX IF NOT EXISTS idx_policy_events_rule_time ON policy_events(rule_type, created_at);
  CREATE INDEX IF NOT EXISTS idx_file_recipients_user ON file_distribution_recipients(user_id, deleted_at, created_at);
  CREATE INDEX IF NOT EXISTS idx_file_device_recipients ON file_distribution_device_recipients(device_id, status, created_at);  CREATE INDEX IF NOT EXISTS idx_login_audits_time ON login_audits(created_at);
`)

const existingPresenceColumns = new Set(db.prepare('PRAGMA table_info(device_presence)').all().map((column) => column.name))
if (!existingPresenceColumns.has('logged_out_at')) db.exec('ALTER TABLE device_presence ADD COLUMN logged_out_at TEXT')
if (!existingPresenceColumns.has('break_started_at')) db.exec('ALTER TABLE device_presence ADD COLUMN break_started_at TEXT')

const existingDepartmentColumns = new Set(db.prepare('PRAGMA table_info(departments)').all().map((column) => column.name))
if (!existingDepartmentColumns.has('description')) db.exec("ALTER TABLE departments ADD COLUMN description TEXT NOT NULL DEFAULT ''")

const existingDeviceColumns = new Set(db.prepare('PRAGMA table_info(devices)').all().map((column) => column.name))
const ensureDeviceColumn = (name, definition) => {
  if (!existingDeviceColumns.has(name)) db.exec(`ALTER TABLE devices ADD COLUMN ${name} ${definition}`)
}
ensureDeviceColumn('agent_token_hash', 'TEXT')
ensureDeviceColumn('agent_version', 'TEXT')
ensureDeviceColumn('enrollment_id', 'TEXT')
ensureDeviceColumn('device_key', 'TEXT')
ensureDeviceColumn('agent_enrolled_at', 'TEXT')
ensureDeviceColumn('agent_token_rotated_at', 'TEXT')
ensureDeviceColumn('last_boot_at', 'TEXT')
ensureDeviceColumn('architecture', 'TEXT')
ensureDeviceColumn('processor_physical_cores', 'INTEGER')

const existingCommunicationColumns = new Set(db.prepare('PRAGMA table_info(communication_messages)').all().map((column) => column.name))
const ensureCommunicationColumn = (name, definition) => {
  if (!existingCommunicationColumns.has(name)) db.exec(`ALTER TABLE communication_messages ADD COLUMN ${name} ${definition}`)
}
ensureCommunicationColumn('attachment_name', 'TEXT')
ensureCommunicationColumn('attachment_path', 'TEXT')
ensureCommunicationColumn('attachment_size', 'INTEGER')
ensureCommunicationColumn('attachment_mime', 'TEXT')
ensureCommunicationColumn('conversation_admin_id', 'TEXT')
ensureCommunicationColumn('employee_read_at', 'TEXT')
ensureCommunicationColumn('admin_read_at', 'TEXT')
ensureCommunicationColumn('employee_deleted_at', 'TEXT')
ensureCommunicationColumn('admin_deleted_at', 'TEXT')
ensureCommunicationColumn('recalled_at', 'TEXT')
ensureCommunicationColumn('recalled_by', 'TEXT')
ensureCommunicationColumn('forwarded_from_id', 'TEXT')
const existingNotificationRecipientColumns = new Set(db.prepare('PRAGMA table_info(notification_recipients)').all().map((column) => column.name))
if (!existingNotificationRecipientColumns.has('deleted_at')) db.exec('ALTER TABLE notification_recipients ADD COLUMN deleted_at TEXT')
const existingNotificationColumns = new Set(db.prepare('PRAGMA table_info(notifications)').all().map((column) => column.name))
if (!existingNotificationColumns.has('revoked_at')) db.exec('ALTER TABLE notifications ADD COLUMN revoked_at TEXT')
if (!existingNotificationColumns.has('revoked_by')) db.exec('ALTER TABLE notifications ADD COLUMN revoked_by TEXT')
if (!existingNotificationColumns.has('admin_deleted_at')) db.exec('ALTER TABLE notifications ADD COLUMN admin_deleted_at TEXT')
const existingInformationCollectionColumns = new Set(db.prepare('PRAGMA table_info(information_collections)').all().map((column) => column.name))
if (!existingInformationCollectionColumns.has('admin_deleted_at')) db.exec('ALTER TABLE information_collections ADD COLUMN admin_deleted_at TEXT')
const existingInformationRecipientColumns = new Set(db.prepare('PRAGMA table_info(information_collection_recipients)').all().map((column) => column.name))
if (!existingInformationRecipientColumns.has('deleted_at')) db.exec('ALTER TABLE information_collection_recipients ADD COLUMN deleted_at TEXT')
const existingQuestionnaireColumns = new Set(db.prepare('PRAGMA table_info(questionnaires)').all().map((column) => column.name))
if (!existingQuestionnaireColumns.has('admin_deleted_at')) db.exec('ALTER TABLE questionnaires ADD COLUMN admin_deleted_at TEXT')
const existingQuestionnaireRecipientColumns = new Set(db.prepare('PRAGMA table_info(questionnaire_recipients)').all().map((column) => column.name))
if (!existingQuestionnaireRecipientColumns.has('deleted_at')) db.exec('ALTER TABLE questionnaire_recipients ADD COLUMN deleted_at TEXT')
const existingTodoTaskColumns = new Set(db.prepare('PRAGMA table_info(todo_tasks)').all().map((column) => column.name))
if (!existingTodoTaskColumns.has('admin_deleted_at')) db.exec('ALTER TABLE todo_tasks ADD COLUMN admin_deleted_at TEXT')
const existingTodoRecipientColumns = new Set(db.prepare('PRAGMA table_info(todo_task_recipients)').all().map((column) => column.name))
if (!existingTodoRecipientColumns.has('deleted_at')) db.exec('ALTER TABLE todo_task_recipients ADD COLUMN deleted_at TEXT')
const existingWebsiteLibraryColumns = new Set(db.prepare('PRAGMA table_info(website_library_rules)').all().map((column) => column.name))
if (!existingWebsiteLibraryColumns.has('all_employees')) db.exec('ALTER TABLE website_library_rules ADD COLUMN all_employees INTEGER NOT NULL DEFAULT 0')
if (!existingWebsiteLibraryColumns.has('department_ids')) db.exec("ALTER TABLE website_library_rules ADD COLUMN department_ids TEXT NOT NULL DEFAULT '[]'")
if (!existingWebsiteLibraryColumns.has('employee_ids')) db.exec("ALTER TABLE website_library_rules ADD COLUMN employee_ids TEXT NOT NULL DEFAULT '[]'")
db.prepare(`UPDATE communication_messages SET conversation_admin_id = (
  SELECT id FROM users WHERE role IN ('super_admin', 'admin') ORDER BY created_at LIMIT 1
) WHERE conversation_admin_id IS NULL AND EXISTS (
  SELECT 1 FROM users WHERE role IN ('super_admin', 'admin')
)`).run()
db.exec('CREATE INDEX IF NOT EXISTS idx_communication_conversation ON communication_messages(employee_user_id, conversation_admin_id, created_at DESC)')
ensureDeviceColumn('processor_logical_processors', 'INTEGER')
ensureDeviceColumn('manufacturer', 'TEXT')
ensureDeviceColumn('motherboard', 'TEXT')
ensureDeviceColumn('optical_drives', "TEXT NOT NULL DEFAULT '[]'")
ensureDeviceColumn('auxiliary_devices', "TEXT NOT NULL DEFAULT '[]'")
ensureDeviceColumn('external_identity', 'TEXT')
ensureDeviceColumn('external_identity_type', 'TEXT')
ensureDeviceColumn('agent_revoked_at', 'TEXT')
ensureDeviceColumn('agent_revoked_reason', 'TEXT')
ensureDeviceColumn('capabilities', "TEXT NOT NULL DEFAULT '[]'")

const existingEnrollmentColumns = new Set(db.prepare('PRAGMA table_info(agent_enrollments)').all().map((column) => column.name))
const ensureEnrollmentColumn = (name, definition) => {
  if (!existingEnrollmentColumns.has(name)) db.exec(`ALTER TABLE agent_enrollments ADD COLUMN ${name} ${definition}`)
}
ensureEnrollmentColumn('revoked_at', 'TEXT')
ensureEnrollmentColumn('revoked_by', 'TEXT')
ensureEnrollmentColumn('revoked_reason', 'TEXT')

const existingUserColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((column) => column.name))
const ensureUserColumn = (name, definition) => {
  if (!existingUserColumns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`)
}
ensureUserColumn('employee_no', 'TEXT')
ensureUserColumn('department_id', 'TEXT')
ensureUserColumn('all_departments', 'INTEGER NOT NULL DEFAULT 1')
ensureUserColumn('managed_departments', "TEXT NOT NULL DEFAULT '[]'")
ensureUserColumn('managed_employees', "TEXT NOT NULL DEFAULT '[]'")
ensureUserColumn('managed_devices', "TEXT NOT NULL DEFAULT '[]'")
ensureUserColumn('all_menus', 'INTEGER NOT NULL DEFAULT 1')
ensureUserColumn('menu_permissions', "TEXT NOT NULL DEFAULT '[]'")
ensureUserColumn('must_change_password', 'INTEGER NOT NULL DEFAULT 0')
ensureUserColumn('valid_until', 'TEXT')
ensureUserColumn('password_changed_at', 'TEXT')
ensureUserColumn('locked_until', 'TEXT')
ensureUserColumn('monthly_salary', 'REAL NOT NULL DEFAULT 0')

const activityCleanupMarker = db.prepare("SELECT value FROM system_settings WHERE id = 'session0-activity-cleanup-v1'").get()
if (!activityCleanupMarker) {
  const cleanupTimestamp = new Date().toISOString()
  db.prepare('DELETE FROM activity_events WHERE idle_seconds >= 86400').run()
  db.prepare('DELETE FROM agent_heartbeats WHERE idle_seconds >= 86400').run()
  db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?)')
    .run('session0-activity-cleanup-v1', JSON.stringify({ cleanedAt: cleanupTimestamp, thresholdSeconds: 86400 }), cleanupTimestamp)
}
const now = () => new Date().toISOString()
const hashText = (value) => [...value].reduce((total, char) => total + char.charCodeAt(0), 0)
const makeHexId = (value) => {
  const source = [...value].map((char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return `${source}00b7e`.slice(0, 16).padEnd(16, '8')
}
const makeMac = (value) => {
  const seed = hashText(value)
  return Array.from({ length: 6 }, (_, index) => ((seed >> (index % 7)) + index * 23 + 11).toString(16).slice(-2).padStart(2, '0')).join('-')
}
const makeAccessIp = (value) => {
  const seed = hashText(value)
  return `120.${(seed % 170) + 20}.${(seed >> 3) % 240}.${(seed >> 7) % 240}`
}
const isMacLike = (node) => node.id === 'xiaoma' || node.name.includes('MacBook') || node.id === 'debbie'

function buildSeedDevice(node) {
  const department = parentIndex[node.id]
  const exactXiaoma = node.id === 'xiaoma'
  const exactHuangying = node.id === 'huangying'
  const macLike = isMacLike(node)
  const seed = hashText(`${node.name}${node.ip}`)
  const os = exactXiaoma
    ? 'macOS 26.6.2 (arm64)'
    : exactHuangying
      ? 'Windows 11 26H2 Home China Edition 64-bit'
      : macLike
        ? 'macOS 26.6.2 (arm64)'
        : ['Windows 11 26H2 Professional Edition 64-bit', 'Windows 11 24H2 Home China Edition 64-bit', 'Windows 10 22H2 Professional Edition 64-bit'][seed % 3]
  const processor = macLike ? 'Apple M4' : (seed % 2 ? 'Intel Core i7-1360P' : 'AMD Ryzen 7 7840HS')
  return {
    id: node.id,
    tenantId: 'company',
    departmentId: department?.id || null,
    name: node.name,
    kind: node.kind,
    ip: node.ip,
    online: Boolean(node.online),
    clientId: exactXiaoma ? 'b72352fc91c5bb7e' : makeHexId(`${node.name}${node.ip}`),
    mac: exactXiaoma ? 'a2-77-93-de-2d-38' : exactHuangying ? 'f0-68-e3-59-59-26' : makeMac(`${node.name}${node.ip}`),
    accessIp: exactHuangying ? '120.239.212.45' : makeAccessIp(`${node.name}${node.ip}`),
    computerName: exactXiaoma ? 'Jelena的MacBook Air' : node.kind === 'device' ? node.name : `${node.name}的${macLike ? 'MacBook Air' : '工作电脑'}`,
    os,
    clientVersion: '5.1.20.2610',
    model: macLike ? 'MacBook Air Mac16,12' : 'ThinkPad X1 Carbon Gen 12',
    processor,
    processorCores: Array.from({ length: macLike ? 10 : 8 }, () => processor),
    memory: macLike ? '16.0GB' : `${seed % 2 ? 16 : 32}.0GB`,
    graphics: macLike ? 'Apple M4' : 'Intel Iris Xe Graphics',
    storage: macLike ? '466 GB APPLE SSD AP0512Z' : `${seed % 2 ? 512 : 1024} GB NVMe SSD`,
    audioDevices: exactXiaoma ? ['“小马的快乐记录仪”的麦克风', 'Mi Monitor', 'MacBook Air麦克风', 'MacBook Air扬声器'] : ['Realtek High Definition Audio', `${node.name}的麦克风`, '系统扬声器'],
    networkType: macLike ? 'Wi-Fi 6E' : '以太网',
    lastSeenAt: new Date(Date.now() - (node.online ? 12000 : 18 * 60 * 1000)).toISOString(),
  }
}

function seedDatabase() {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM tenants').get()
  if (existing.count > 0) return
  const timestamp = now()
  const { salt, hash } = hashPassword(process.env.ADMIN_PASSWORD || 'admin123')
  db.exec('BEGIN')
  try {
    db.prepare('INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)').run('company', orgTree[0].name, timestamp)
    db.prepare(`INSERT INTO users (id, tenant_id, username, display_name, role, password_hash, password_salt, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .run('admin-001', 'company', 'admin', '系统管理员', 'super_admin', hash, salt, timestamp, timestamp)

    const insertDepartment = db.prepare(`INSERT INTO departments (id, tenant_id, parent_id, name, kind, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    orgTree[0].children.forEach((department, index) => {
      insertDepartment.run(department.id, 'company', null, department.name, 'department', index, timestamp, timestamp)
    })

    const insertDevice = db.prepare(`INSERT INTO devices (
      id, tenant_id, department_id, name, kind, ip, online, client_id, mac, access_ip, computer_name, os,
      client_version, model, processor, processor_cores, memory, graphics, storage, audio_devices,
      network_type, last_seen_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    Object.values(employeeIndex).forEach((node) => {
      const device = buildSeedDevice(node)
      insertDevice.run(
        device.id, device.tenantId, device.departmentId, device.name, device.kind, device.ip, device.online ? 1 : 0,
        device.clientId, device.mac, device.accessIp, device.computerName, device.os, device.clientVersion,
        device.model, device.processor, JSON.stringify(device.processorCores), device.memory, device.graphics,
        device.storage, JSON.stringify(device.audioDevices), device.networkType, device.lastSeenAt, timestamp, timestamp,
      )
    })
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

seedDatabase()

export const PERMISSION_CATALOG = [
  { key: 'organization:manage', label: '组织架构管理', description: '新增、修改、移动和删除岗位' },
  { key: 'client:manage', label: '客户端管理', description: '新增、修改、移动、批量操作和删除客户端' },
  { key: 'agent:manage', label: 'Agent 接入', description: '生成 Agent 注册令牌并接入终端' },
  { key: 'employee:manage', label: '员工账号管理', description: '创建员工账号并绑定其使用设备' },
  { key: 'audit:view', label: '审计日志查看', description: '查看登录审计和操作日志' },
  { key: 'audit:delete', label: '审计数据删除', description: '删除网络访问等审计记录' },
]

function seedRoles() {
  const timestamp = now()
  const roles = [
    {
      code: 'super_admin',
      name: '超级管理员',
      description: '拥有系统全部权限，可管理管理员账号和角色',
      permissions: ['*'],
    },
    {
      code: 'admin',
      name: '管理员',
      description: '负责组织、客户端、Agent、员工账号与审计的日常管理',
      permissions: PERMISSION_CATALOG.map((permission) => permission.key),
    },
    {
      code: 'employee',
      name: '员工',
      description: '只能查看自己的设备和自己的数据',
      permissions: [],
    },
  ]
  const insert = db.prepare(`INSERT OR IGNORE INTO roles
    (code, name, description, permissions, builtin, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?)`)
  roles.forEach((role) => insert.run(role.code, role.name, role.description, JSON.stringify(role.permissions), timestamp, timestamp))
}
seedRoles()

export const DEFAULT_SECURITY_POLICY = {
  complexityEnabled: false,
  maxFailedAttempts: 5,
  lockMinutes: 5,
  passwordExpiryDays: 0,
  allowedIps: '',
  allowlistEnabled: false,
  blockBrowserLogin: false,
}
db.prepare('INSERT OR IGNORE INTO system_settings (id, value, updated_at) VALUES (?, ?, ?)')
  .run('security-policy', JSON.stringify(DEFAULT_SECURITY_POLICY), now())

export function getSecurityPolicy() {
  const row = db.prepare('SELECT value FROM system_settings WHERE id = ?').get('security-policy')
  try { return { ...DEFAULT_SECURITY_POLICY, ...JSON.parse(row?.value || '{}') } } catch { return { ...DEFAULT_SECURITY_POLICY } }
}

export function updateSecurityPolicy(payload) {
  const current = getSecurityPolicy()
  const next = {
    complexityEnabled: payload.complexityEnabled !== undefined ? Boolean(payload.complexityEnabled) : current.complexityEnabled,
    maxFailedAttempts: Math.min(Math.max(Number(payload.maxFailedAttempts ?? current.maxFailedAttempts), 0), 999),
    lockMinutes: Math.min(Math.max(Number(payload.lockMinutes ?? current.lockMinutes), 1), 999),
    passwordExpiryDays: Math.min(Math.max(Number(payload.passwordExpiryDays ?? current.passwordExpiryDays), 0), 999),
    allowedIps: String(payload.allowedIps ?? current.allowedIps).trim(),
    allowlistEnabled: payload.allowlistEnabled !== undefined ? Boolean(payload.allowlistEnabled) : current.allowlistEnabled,
    blockBrowserLogin: payload.blockBrowserLogin !== undefined ? Boolean(payload.blockBrowserLogin) : current.blockBrowserLogin,
  }
  db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run('security-policy', JSON.stringify(next), now())
  return next
}

export function validatePasswordComplexity(password) {
  const policy = getSecurityPolicy()
  if (!policy.complexityEnabled) return null
  if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return '密码必须至少 8 位，并包含大小写字母、数字和特殊字符'
  }
  return null
}

export const DEFAULT_OFFICE_APPLICATION_STANDARD = {
  threshold: 70,
  standardCategories: ['office', 'development', 'design', 'ai'],
}

export function getOfficeApplicationStandard() {
  const row = db.prepare('SELECT value FROM system_settings WHERE id = ?').get('office-application-standard')
  if (!row) return { ...DEFAULT_OFFICE_APPLICATION_STANDARD, standardCategories: [...DEFAULT_OFFICE_APPLICATION_STANDARD.standardCategories] }
  try {
    const parsed = JSON.parse(row.value || '{}')
    return {
      threshold: Math.min(Math.max(Number(parsed.threshold ?? 70), 0), 100),
      standardCategories: Array.isArray(parsed.standardCategories) ? [...new Set(parsed.standardCategories.map(String))] : [...DEFAULT_OFFICE_APPLICATION_STANDARD.standardCategories],
    }
  } catch {
    return { ...DEFAULT_OFFICE_APPLICATION_STANDARD, standardCategories: [...DEFAULT_OFFICE_APPLICATION_STANDARD.standardCategories] }
  }
}

export function updateOfficeApplicationStandard(payload = {}) {
  const next = {
    threshold: Math.min(Math.max(Number(payload.threshold ?? 70), 0), 100),
    standardCategories: Array.isArray(payload.standardCategories) ? [...new Set(payload.standardCategories.map(String))] : [...DEFAULT_OFFICE_APPLICATION_STANDARD.standardCategories],
  }
  db.prepare('INSERT INTO system_settings (id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run('office-application-standard', JSON.stringify(next), now())
  return next
}

export const databaseFile = databasePath

const parseJsonArray = (value) => {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const managedDeviceIds = new Set(db.prepare('SELECT id FROM devices').all().map((row) => String(row.id)))
const managedUserIds = new Set(db.prepare('SELECT id FROM users').all().map((row) => String(row.id)))
db.prepare('SELECT id, managed_employees, managed_devices FROM users').all().forEach((row) => {
  const previousEmployees = parseJsonArray(row.managed_employees).map(String).filter(Boolean)
  const previousDevices = parseJsonArray(row.managed_devices).map(String).filter(Boolean)
  const employeeIds = [...new Set(previousEmployees)]
  const deviceIds = new Set(previousDevices)
  const nextEmployeeIds = []
  employeeIds.forEach((id) => {
    if (managedDeviceIds.has(id) && !managedUserIds.has(id)) deviceIds.add(id)
    else nextEmployeeIds.push(id)
  })
  const nextDeviceIds = [...deviceIds]
  if (JSON.stringify(previousEmployees) !== JSON.stringify(nextEmployeeIds) || JSON.stringify(previousDevices) !== JSON.stringify(nextDeviceIds)) {
    db.prepare('UPDATE users SET managed_employees = ?, managed_devices = ? WHERE id = ?')
      .run(JSON.stringify(nextEmployeeIds), JSON.stringify(nextDeviceIds), row.id)
  }
})

const parseJsonObject = (value) => {
  try {
    const parsed = JSON.parse(value || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function findUserByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username) || null
}

export function findUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(id) || null
}

export function publicUser(user) {
  if (!user) return null
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name ?? user.displayName,
    role: user.role,
    permissions: user.role === 'super_admin' ? ['*'] : getRolePermissions(user.role),
    employeeNo: user.employee_no ?? user.employeeNo ?? null,
    departmentId: user.department_id ?? user.departmentId ?? null,
    allDepartments: user.all_departments === undefined ? true : Boolean(user.all_departments),
    managedDepartments: parseJsonArray(user.managed_departments),
    managedEmployees: parseJsonArray(user.managed_employees),
    managedDevices: parseJsonArray(user.managed_devices),
    allMenus: user.all_menus === undefined ? true : Boolean(user.all_menus),
    menuPermissions: parseJsonArray(user.menu_permissions),
    mustChangePassword: Boolean(user.must_change_password),
    validUntil: user.valid_until || null,
    locked: Boolean(user.locked_until && new Date(user.locked_until).getTime() > Date.now()),
    tenantId: user.tenant_id ?? user.tenantId,
  }
}

const mapRole = (row) => row ? {
  code: row.code,
  name: row.name,
  description: row.description,
  permissions: parseJsonArray(row.permissions),
  builtin: Boolean(row.builtin),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null

export function getRoleByCode(code) {
  return mapRole(db.prepare('SELECT * FROM roles WHERE code = ?').get(code))
}

export function getRolePermissions(code) {
  return getRoleByCode(code)?.permissions || []
}

export function listRoles() {
  return db.prepare('SELECT * FROM roles ORDER BY builtin DESC, created_at').all().map(mapRole)
}

export function updateRolePermissions(code, permissions) {
  if (code === 'super_admin') return null
  const role = getRoleByCode(code)
  if (!role) return null
  db.prepare('UPDATE roles SET permissions = ?, updated_at = ? WHERE code = ?')
    .run(JSON.stringify(permissions), now(), code)
  return getRoleByCode(code)
}

const mapAdminUser = (row) => row ? {
  id: row.id,
  username: row.username,
  displayName: row.display_name,
  role: row.role,
  roleName: row.role_name || row.role,
  employeeNo: row.employee_no || null,
  monthlySalary: Number(row.monthly_salary || 0),
  departmentId: row.department_id || null,
  department: row.department_name || null,
  allDepartments: row.all_departments === undefined ? true : Boolean(row.all_departments),
  managedDepartments: parseJsonArray(row.managed_departments),
  managedEmployees: parseJsonArray(row.managed_employees),
  managedDevices: parseJsonArray(row.managed_devices),
  allMenus: row.all_menus === undefined ? true : Boolean(row.all_menus),
  menuPermissions: parseJsonArray(row.menu_permissions),
  mustChangePassword: Boolean(row.must_change_password),
  validUntil: row.valid_until || null,
  lockedUntil: row.locked_until || null,
  locked: Boolean(row.locked_until && new Date(row.locked_until).getTime() > Date.now()),
  passwordChangedAt: row.password_changed_at || null,
  active: Boolean(row.active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null

export function listAdminUsers() {
  return db.prepare(`SELECT u.*, r.name AS role_name
    FROM users u LEFT JOIN roles r ON r.code = u.role
    WHERE u.role <> 'employee' ORDER BY u.created_at`).all().map(mapAdminUser)
}

export function getAdminUserById(id) {
  return mapAdminUser(db.prepare(`SELECT u.*, r.name AS role_name
    FROM users u LEFT JOIN roles r ON r.code = u.role WHERE u.id = ?`).get(id))
}

export function countActiveSuperAdmins() {
  return Number(db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'super_admin' AND active = 1").get().count)
}

export function createAdminUser({ username, displayName, role, password, allDepartments = true, managedDepartments = [], managedEmployees = [], managedDevices = [], allMenus = true, menuPermissions = [], mustChangePassword = false, validUntil = null }) {
  const id = `admin-${crypto.randomUUID()}`
  const timestamp = now()
  const { salt, hash } = hashPassword(password)
  db.prepare(`INSERT INTO users
    (id, tenant_id, username, display_name, role, all_departments, managed_departments, managed_employees, managed_devices, all_menus, menu_permissions,
      must_change_password, valid_until, password_changed_at, password_hash, password_salt, active, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(id, username, displayName, role, allDepartments ? 1 : 0, JSON.stringify(managedDepartments || []), JSON.stringify(managedEmployees || []), JSON.stringify(managedDevices || []),
      allMenus ? 1 : 0, JSON.stringify(menuPermissions || []), mustChangePassword ? 1 : 0,
      validUntil || null, timestamp, hash, salt, timestamp, timestamp)
  return getAdminUserById(id)
}

export function updateAdminUser(id, payload) {
  const existing = getAdminUserById(id)
  if (!existing) return null
  const updates = []
  const values = []
  const simple = { displayName: 'display_name', role: 'role', validUntil: 'valid_until' }
  Object.entries(simple).forEach(([key, column]) => {
    if (payload[key] !== undefined) { updates.push(`${column} = ?`); values.push(payload[key] || null) }
  })
  if (payload.active !== undefined) { updates.push('active = ?'); values.push(payload.active ? 1 : 0) }
  if (payload.allDepartments !== undefined) { updates.push('all_departments = ?'); values.push(payload.allDepartments ? 1 : 0) }
  if (payload.managedDepartments !== undefined) { updates.push('managed_departments = ?'); values.push(JSON.stringify(payload.managedDepartments || [])) }
  if (payload.managedEmployees !== undefined) { updates.push('managed_employees = ?'); values.push(JSON.stringify(payload.managedEmployees || [])) }
  if (payload.managedDevices !== undefined) { updates.push('managed_devices = ?'); values.push(JSON.stringify(payload.managedDevices || [])) }
  if (payload.allMenus !== undefined) { updates.push('all_menus = ?'); values.push(payload.allMenus ? 1 : 0) }
  if (payload.menuPermissions !== undefined) { updates.push('menu_permissions = ?'); values.push(JSON.stringify(payload.menuPermissions || [])) }
  if (payload.mustChangePassword !== undefined) { updates.push('must_change_password = ?'); values.push(payload.mustChangePassword ? 1 : 0) }
  if (!updates.length) return existing
  updates.push('updated_at = ?')
  values.push(now(), id)
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values)
  if (payload.active === false) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  return getAdminUserById(id)
}

export function setAdminUserLock(id, lockedUntil) {
  const existing = getAdminUserById(id)
  if (!existing) return null
  db.prepare('UPDATE users SET locked_until = ?, updated_at = ? WHERE id = ?').run(lockedUntil || null, now(), id)
  if (lockedUntil) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  return getAdminUserById(id)
}

export function resetAdminUserPassword(id, password) {
  const existing = getAdminUserById(id)
  if (!existing) return null
  const { salt, hash } = hashPassword(password)
  const timestamp = now()
  db.exec('BEGIN')
  try {
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1,
      password_changed_at = ?, locked_until = NULL, updated_at = ? WHERE id = ?`)
      .run(hash, salt, timestamp, timestamp, id)
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
    db.exec('COMMIT')
    return existing
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function changeUserPassword(id, password) {
  const existing = getAdminUserById(id) || getEmployeeUserById(id)
  if (!existing) return null
  const { salt, hash } = hashPassword(password)
  const timestamp = now()
  db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0,
    password_changed_at = ?, locked_until = NULL, updated_at = ? WHERE id = ?`)
    .run(hash, salt, timestamp, timestamp, id)
  return getAdminUserById(id) || getEmployeeUserById(id)
}

export function deleteAdminUser(id) {
  const existing = getAdminUserById(id)
  if (!existing) return null
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
  return existing
}

export function listRecentDevicesForEmployee(userId) {
  return db.prepare(`SELECT d.*, dep.name AS department_name
    FROM device_presence p
    JOIN devices d ON d.id = p.device_id
    LEFT JOIN departments dep ON dep.id = d.department_id
    WHERE p.user_id = ? ORDER BY p.last_seen_at DESC LIMIT 5`).all(userId).map(mapDevice)
}

export function listEmployeeUsers() {
  const rows = db.prepare(`SELECT u.id, u.username, u.display_name, u.role, u.employee_no, u.monthly_salary, u.department_id,
      u.active, u.created_at, u.updated_at, r.name AS role_name, d.name AS department_name
    FROM users u LEFT JOIN roles r ON r.code = u.role LEFT JOIN departments d ON d.id = u.department_id
    WHERE u.role = 'employee' ORDER BY u.created_at`).all()
  return rows.map((row) => mapAdminUser(row))
}

export function getEmployeeUserById(id) {
  const row = db.prepare(`SELECT u.id, u.username, u.display_name, u.role, u.employee_no, u.monthly_salary, u.department_id,
      u.active, u.created_at, u.updated_at, r.name AS role_name, d.name AS department_name
    FROM users u LEFT JOIN roles r ON r.code = u.role LEFT JOIN departments d ON d.id = u.department_id
    WHERE u.id = ? AND u.role = 'employee'`).get(id)
  if (!row) return null
  return mapAdminUser(row)
}

export function createEmployeeUser({ username, displayName, employeeNo, departmentId, password, monthlySalary = 0 }) {
  const id = `employee-${crypto.randomUUID()}`
  const timestamp = now()
  const { salt, hash } = hashPassword(password)
  db.prepare(`INSERT INTO users
    (id, tenant_id, username, display_name, role, employee_no, department_id, monthly_salary, password_hash, password_salt, active, created_at, updated_at)
    VALUES (?, 'company', ?, ?, 'employee', ?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(id, username, displayName, employeeNo || null, departmentId || null, Number(monthlySalary) || 0, hash, salt, timestamp, timestamp)
  return getEmployeeUserById(id)
}

export function updateEmployeeUser(id, payload) {
  const existing = getEmployeeUserById(id)
  if (!existing) return null
  const updates = []
  const values = []
  if (payload.displayName !== undefined) { updates.push('display_name = ?'); values.push(payload.displayName) }
  if (payload.employeeNo !== undefined) { updates.push('employee_no = ?'); values.push(payload.employeeNo || null) }
  if (payload.departmentId !== undefined) { updates.push('department_id = ?'); values.push(payload.departmentId || null) }
  if (payload.monthlySalary !== undefined) { updates.push('monthly_salary = ?'); values.push(Number(payload.monthlySalary) || 0) }
  if (payload.active !== undefined) { updates.push('active = ?'); values.push(payload.active ? 1 : 0) }
  if (!updates.length) return existing
  updates.push('updated_at = ?')
  values.push(now(), id)
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values)
  if (payload.active === false) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  return getEmployeeUserById(id)
}

export function deleteEmployeeUser(id) {
  const existing = getEmployeeUserById(id)
  if (!existing) return null
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
  return existing
}

export function getDevicePresence(deviceId) {
  const row = db.prepare(`SELECT p.device_id AS deviceId, p.user_id AS userId, u.display_name AS displayName,
      p.last_seen_at AS lastSeenAt, p.expires_at AS expiresAt, p.logged_out_at AS loggedOutAt, p.break_started_at AS breakStartedAt
    FROM device_presence p LEFT JOIN users u ON u.id = p.user_id WHERE p.device_id = ?`).get(deviceId)
  if (!row) return null
  const active = new Date(row.expiresAt).getTime() > Date.now()
  return { ...row, active, onBreak: Boolean(row.breakStartedAt) && active && !row.loggedOutAt }
}

export function setDeviceBreak(userId, deviceId, onBreak) {
  const existing = db.prepare('SELECT device_id FROM device_presence WHERE device_id = ? AND user_id = ?').get(deviceId, userId)
  if (!existing) return null
  db.prepare('UPDATE device_presence SET expires_at = ? WHERE device_id = ? AND user_id = ?').run(new Date(Date.now() + 60 * 1000).toISOString(), deviceId, userId)
  if (onBreak) {
    db.prepare('UPDATE device_presence SET break_started_at = ? WHERE device_id = ? AND user_id = ?').run(now(), deviceId, userId)
  } else {
    db.prepare('UPDATE device_presence SET break_started_at = NULL WHERE device_id = ? AND user_id = ?').run(deviceId, userId)
  }
  return getDevicePresence(deviceId)
}

export function deactivateDevicePresence(userId, deviceId) {
  const timestamp = now()
  db.prepare(`UPDATE device_presence SET expires_at = ?, logged_out_at = ?, break_started_at = NULL
    WHERE device_id = ? AND user_id = ?`).run(timestamp, timestamp, deviceId, userId)
  return getDevicePresence(deviceId)
}

export function upsertDevicePresence(userId, deviceId) {
  if (!getDeviceById(deviceId)) return null
  const timestamp = now()
  const configRow = db.prepare("SELECT value FROM system_settings WHERE id = 'system-config'").get()
  let timeoutSeconds = 60
  try {
    const config = JSON.parse(configRow?.value || '{}')
    timeoutSeconds = Math.min(Math.max(Number(config.presenceTimeoutSeconds) || 60, 30), 600)
  } catch {}
  const expiresAt = new Date(Date.now() + timeoutSeconds * 1000).toISOString()
  db.prepare(`INSERT INTO device_presence (device_id, user_id, last_seen_at, expires_at, logged_out_at, break_started_at)
    VALUES (?, ?, ?, ?, NULL, NULL) ON CONFLICT(device_id) DO UPDATE SET user_id = excluded.user_id,
      last_seen_at = excluded.last_seen_at, expires_at = excluded.expires_at, logged_out_at = NULL,
      break_started_at = device_presence.break_started_at`)
    .run(deviceId, userId, timestamp, expiresAt)
  return getDevicePresence(deviceId)
}

export function createSessionRecord({ id, userId, tokenHash, remember, expiresAt }) {
  const timestamp = now()
  db.prepare(`INSERT INTO sessions (id, user_id, token_hash, remember, expires_at, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, userId, tokenHash, remember ? 1 : 0, expiresAt, timestamp, timestamp)
}

export function findSessionByHash(tokenHash) {
  return db.prepare(`SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
      u.id, u.username, u.display_name, u.role, u.employee_no, u.department_id, u.all_departments, u.managed_departments, u.managed_employees, u.managed_devices, u.all_menus, u.menu_permissions, u.must_change_password, u.valid_until, u.locked_until, u.tenant_id
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND u.active = 1`).get(tokenHash) || null
}

export function touchSession(sessionId) {
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now(), sessionId)
}

export function deleteSessionByHash(tokenHash) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
}

export function deleteExpiredSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now())
}

export function recordLoginAudit({ username, success, reason = null, ip = null, userAgent = null }) {
  db.prepare(`INSERT INTO login_audits (id, username, success, reason, ip, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), username, success ? 1 : 0, reason, ip, userAgent, now())
}

export function recordOperation({ userId, action, targetType = null, targetId = null, detail = null }) {
  db.prepare(`INSERT INTO operation_logs (id, user_id, action, target_type, target_id, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), userId || null, action, targetType, targetId, detail ? JSON.stringify(detail) : null, now())
}

const mapDevice = (row) => {
  if (!row) return null
  return {
    id: row.id,
    tenantId: row.tenant_id,
    departmentId: row.department_id,
    department: row.department_name || null,
    name: row.name,
    kind: row.kind,
    ip: row.ip,
    online: Boolean(row.online),
    status: row.online ? '当前在线' : '当前离线',
    clientId: row.client_id,
    mac: row.mac,
    accessIp: row.access_ip,
    computerName: row.computer_name,
    os: row.os,
    clientVersion: row.client_version,
    model: row.model,
    processor: row.processor,
    processorCores: parseJsonArray(row.processor_cores),
    memory: row.memory,
    graphics: row.graphics,
    storage: row.storage,
    audioDevices: parseJsonArray(row.audio_devices),
    networkType: row.network_type,
    lastSeenAt: row.last_seen_at,
    agentVersion: row.agent_version || null,
    capabilities: parseJsonArray(row.capabilities),
    deviceKey: row.device_key || null,
    agentEnrolledAt: row.agent_enrolled_at || null,
    agentRevokedAt: row.agent_revoked_at || null,
    agentRevokedReason: row.agent_revoked_reason || null,
    lastBootAt: row.last_boot_at || null,
    architecture: row.architecture || null,
    processorPhysicalCores: row.processor_physical_cores || null,
    processorLogicalProcessors: row.processor_logical_processors || null,
    manufacturer: row.manufacturer || null,
    motherboard: row.motherboard || null,
    opticalDrives: parseJsonArray(row.optical_drives),
    auxiliaryDevices: parseJsonArray(row.auxiliary_devices),
    externalIdentity: row.external_identity || null,
    externalIdentityType: row.external_identity_type || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const deviceSelect = `SELECT d.*, dep.name AS department_name FROM devices d
  LEFT JOIN departments dep ON dep.id = d.department_id`

export function getDeviceById(id) {
  return mapDevice(db.prepare(`${deviceSelect} WHERE d.id = ?`).get(id))
}

export function listDevices({ q = '', departmentId = '', online } = {}) {
  const rows = db.prepare(`${deviceSelect} ORDER BY d.name COLLATE NOCASE`).all()
  const normalized = String(q).trim().toLowerCase()
  return rows.map(mapDevice).filter((device) => {
    if (departmentId && device.departmentId !== departmentId) return false
    if (online === true && !device.online) return false
    if (online === false && device.online) return false
    if (!normalized) return true
    return [device.name, device.ip, device.mac, device.os, device.department]
      .some((value) => String(value || '').toLowerCase().includes(normalized))
  })
}

export function getDepartmentById(id) {
  if (id === 'company') {
    const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get('company')
    return tenant ? { id: tenant.id, name: tenant.name, description: '', kind: 'company', parentId: null } : null
  }
  const row = db.prepare('SELECT * FROM departments WHERE id = ?').get(id)
  if (!row) return null
  return { id: row.id, tenantId: row.tenant_id, parentId: row.parent_id, name: row.name, description: row.description || '', kind: row.kind, sortOrder: row.sort_order }
}

export function listDepartments() {
  return db.prepare('SELECT * FROM departments ORDER BY sort_order, name COLLATE NOCASE').all().map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    parentId: row.parent_id,
    name: row.name,
    description: row.description || '',
    kind: row.kind,
    sortOrder: row.sort_order,
  }))
}

function descendantDepartmentIds(departmentId) {
  const departments = listDepartments()
  const result = new Set([departmentId])
  let changed = true
  while (changed) {
    changed = false
    departments.forEach((department) => {
      if (department.parentId && result.has(department.parentId) && !result.has(department.id)) {
        result.add(department.id)
        changed = true
      }
    })
  }
  return [...result]
}

export function getDepartmentMembers(departmentId) {
  if (departmentId === 'company') return listDevices()
  const ids = new Set(descendantDepartmentIds(departmentId))
  return listDevices().filter((device) => ids.has(device.departmentId))
}

export function buildOrganizationTree() {
  const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get('company')
  const departments = listDepartments()
  const devices = listDevices()
  const departmentMap = new Map()
  departments.forEach((department) => {
    departmentMap.set(department.id, { id: department.id, name: department.name, description: department.description || '', kind: 'department', parentId: department.parentId, children: [] })
  })
  const toDeviceNode = (device) => ({
    id: device.id, name: device.name, ip: device.ip, online: device.online, kind: device.kind, os: device.os,
    computerName: device.computerName, capabilities: device.capabilities || [], agentVersion: device.agentVersion || null, externalIdentity: device.externalIdentity,
    externalIdentityType: device.externalIdentityType, parentId: device.departmentId,
  })
  const latestPresenceByUser = new Map()
  db.prepare(`SELECT p.user_id, p.last_seen_at, p.expires_at, p.device_id
    FROM device_presence p ORDER BY p.last_seen_at DESC`).all().forEach((row) => {
    if (!latestPresenceByUser.has(row.user_id)) latestPresenceByUser.set(row.user_id, row)
  })
  const claimedDeviceIds = new Set()
  const deviceById = new Map(devices.map((device) => [device.id, device]))
  const unlinkedAccountsByDepartment = new Map()
  const attachDeviceToAccount = (accountNode, device) => {
    Object.assign(accountNode, {
      ip: device.ip || null,
      os: device.os || null,
      capabilities: device.capabilities || [],
      agentVersion: device.agentVersion || null,
      currentDeviceId: device.id,
      currentDeviceName: device.name || device.computerName || null,
      deviceCount: 1,
    })
  }
  listEmployeeUsers().forEach((account) => {
    const parent = departmentMap.get(account.departmentId)
    if (!parent) return
    const current = latestPresenceByUser.get(account.id)
    const presenceActive = current ? new Date(current.expires_at).getTime() > Date.now() : false
    const currentDevice = current ? deviceById.get(current.device_id) : null
    if (currentDevice) claimedDeviceIds.add(currentDevice.id)
    const accountNode = {
      id: account.id, name: account.displayName, kind: 'account', parentId: account.departmentId,
      departmentName: account.department, account: account.username, employeeNo: account.employeeNo,
      online: presenceActive && Boolean(currentDevice?.online), ip: currentDevice?.ip || null, os: currentDevice?.os || null,
      capabilities: currentDevice?.capabilities || [], agentVersion: currentDevice?.agentVersion || null,
      currentDeviceId: currentDevice?.id || null, currentDeviceName: currentDevice?.name || null,
      presenceLastSeenAt: current?.last_seen_at || null, presenceActive, deviceCount: currentDevice ? 1 : 0,
      children: [],
    }
    parent.children.push(accountNode)
    if (!currentDevice) {
      if (!unlinkedAccountsByDepartment.has(account.departmentId)) unlinkedAccountsByDepartment.set(account.departmentId, [])
      unlinkedAccountsByDepartment.get(account.departmentId).push(accountNode)
    }
  })
  const unclaimedDevicesByDepartment = new Map()
  devices.forEach((device) => {
    if (claimedDeviceIds.has(device.id)) return
    if (!unclaimedDevicesByDepartment.has(device.departmentId)) unclaimedDevicesByDepartment.set(device.departmentId, [])
    unclaimedDevicesByDepartment.get(device.departmentId).push(device)
  })
  unlinkedAccountsByDepartment.forEach((accountNodes, departmentId) => {
    const departmentDevices = [...(unclaimedDevicesByDepartment.get(departmentId) || [])]
      .sort((left, right) => String(left.createdAt || left.created_at || '').localeCompare(String(right.createdAt || right.created_at || '')))
    if (!accountNodes.length || !departmentDevices.length) return
    if (accountNodes.length === departmentDevices.length) {
      accountNodes.forEach((accountNode, index) => {
        const device = departmentDevices[index]
        attachDeviceToAccount(accountNode, device)
        claimedDeviceIds.add(device.id)
      })
      return
    }
    if (accountNodes.length === 1) {
      const [accountNode] = accountNodes
      const [primaryDevice] = departmentDevices
      attachDeviceToAccount(accountNode, primaryDevice)
      departmentDevices.forEach((device) => claimedDeviceIds.add(device.id))
    }
  })
  devices.forEach((device) => {
    if (claimedDeviceIds.has(device.id)) return
    const parent = departmentMap.get(device.departmentId)
    if (parent) parent.children.push(toDeviceNode(device))
  })
  const root = { id: tenant.id, name: tenant.name, kind: 'company', children: [] }
  departments.forEach((department) => {
    const node = departmentMap.get(department.id)
    if (department.parentId && departmentMap.has(department.parentId)) departmentMap.get(department.parentId).children.push(node)
    else root.children.push(node)
  })
  const decorate = (node) => {
    if (node.kind === 'employee' || node.kind === 'device') return { total: 1, online: node.online ? 1 : 0 }
    if (node.kind === 'account') { node.count = null; return node.currentDeviceId ? { total: 1, online: node.online ? 1 : 0 } : { total: 0, online: 0 } }
    const totals = (node.children || []).reduce((total, child) => {
      const childCount = decorate(child)
      return { total: total.total + childCount.total, online: total.online + childCount.online }
    }, { total: 0, online: 0 })
    node.count = `${totals.online}/${totals.total}`
    return totals
  }
  decorate(root)
  return [root]
}

export function createDepartment({ name, description = '', parentId = null, tenantId = 'company' }) {
  const id = `dept-${crypto.randomUUID()}`
  const timestamp = now()
  const sortOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM departments WHERE tenant_id = ?').get(tenantId).next
  db.prepare(`INSERT INTO departments (id, tenant_id, parent_id, name, description, kind, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'department', ?, ?, ?)`).run(id, tenantId, parentId, name.trim(), String(description || '').trim().slice(0, 2000), sortOrder, timestamp, timestamp)
  return getDepartmentById(id)
}

export function createDevice(payload) {
  const id = payload.id || crypto.randomUUID()
  const timestamp = now()
  const processorCores = Array.isArray(payload.processorCores) ? payload.processorCores : []
  const audioDevices = Array.isArray(payload.audioDevices) ? payload.audioDevices : []
  db.prepare(`INSERT INTO devices (
    id, tenant_id, department_id, name, kind, ip, online, client_id, mac, access_ip, computer_name, os,
    client_version, model, processor, processor_cores, memory, graphics, storage, audio_devices,
    network_type, last_seen_at, created_at, updated_at
  ) VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, payload.departmentId || null, payload.name.trim(), payload.kind || 'employee', payload.ip || null,
    payload.online ? 1 : 0, payload.clientId || null, payload.mac || null, payload.accessIp || null,
    payload.computerName || null, payload.os || null, payload.clientVersion || '5.1.20.2610',
    payload.model || null, payload.processor || null, JSON.stringify(processorCores), payload.memory || null,
    payload.graphics || null, payload.storage || null, JSON.stringify(audioDevices), payload.networkType || null,
    payload.lastSeenAt || (payload.online ? timestamp : null), timestamp, timestamp,
  )
  return getDeviceById(id)
}

export function updateDevice(id, payload) {
  const existing = getDeviceById(id)
  if (!existing) return null
  const allowed = ['name', 'ip', 'online', 'os', 'clientVersion', 'departmentId', 'computerName', 'mac', 'accessIp', 'externalIdentity', 'externalIdentityType']
  const updates = []
  const values = []
  allowed.forEach((key) => {
    if (payload[key] !== undefined) {
      updates.push(`${key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)} = ?`)
      values.push(key === 'online' ? (payload[key] ? 1 : 0) : payload[key])
    }
  })
  if (!updates.length) return existing
  updates.push('updated_at = ?')
  values.push(now(), id)
  db.prepare(`UPDATE devices SET ${updates.join(', ')} WHERE id = ?`).run(...values)
  return getDeviceById(id)
}

export function renameDepartment(id, name) {
  if (id === 'company' || id === 'ungrouped') return null
  const department = getDepartmentById(id)
  if (!department) return null
  db.prepare('UPDATE departments SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), now(), id)
  return getDepartmentById(id)
}

export function updateDepartmentDescription(id, description) {
  if (id === 'company' || id === 'ungrouped') return null
  const department = getDepartmentById(id)
  if (!department) return null
  db.prepare('UPDATE departments SET description = ?, updated_at = ? WHERE id = ?').run(String(description || '').trim().slice(0, 2000), now(), id)
  return getDepartmentById(id)
}

export function moveDepartment(id, parentId) {
  if (id === 'company' || id === 'ungrouped') return null
  const department = getDepartmentById(id)
  if (!department) return null
  const normalizedParent = parentId === 'company' ? null : parentId
  if (normalizedParent) {
    const parent = getDepartmentById(normalizedParent)
    if (!parent || parent.kind !== 'department') return null
    const departments = listDepartments()
    let cursor = parent
    while (cursor) {
      if (cursor.id === id) return { cycle: true }
      cursor = cursor.parentId ? departments.find((item) => item.id === cursor.parentId) : null
    }
  }
  db.prepare('UPDATE departments SET parent_id = ?, updated_at = ? WHERE id = ?').run(normalizedParent, now(), id)
  return getDepartmentById(id)
}

export function deleteDevice(id) {
  const device = getDeviceById(id)
  if (!device) return null
  db.prepare('DELETE FROM devices WHERE id = ?').run(id)
  return { id: device.id, name: device.name, departmentId: device.departmentId }
}

export function deleteDepartmentAndReassign(id) {
  if (id === 'company' || id === 'ungrouped') return { protected: true }
  const department = getDepartmentById(id)
  if (!department) return null
  const timestamp = now()
  let ungrouped = getDepartmentById('ungrouped')
  db.exec('BEGIN')
  try {
    if (!ungrouped) ungrouped = createDepartment({ name: '未分组', parentId: null })
    const movedEmployees = db.prepare('UPDATE devices SET department_id = ?, updated_at = ? WHERE department_id = ?').run(ungrouped.id, timestamp, id)
    const movedEmployeeAccounts = db.prepare("UPDATE users SET department_id = ?, updated_at = ? WHERE department_id = ? AND role = 'employee'").run(ungrouped.id, timestamp, id)
    const movedDepartments = db.prepare('UPDATE departments SET parent_id = ?, updated_at = ? WHERE parent_id = ?').run(ungrouped.id, timestamp, id)
    db.prepare('DELETE FROM departments WHERE id = ?').run(id)
    db.exec('COMMIT')
    return {
      id,
      name: department.name,
      movedEmployeeCount: Number(movedEmployees.changes) + Number(movedEmployeeAccounts.changes),
      movedEmployeeAccountCount: Number(movedEmployeeAccounts.changes),
      movedDepartmentCount: Number(movedDepartments.changes),
      ungroupedId: ungrouped.id,
    }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function bulkMoveDevices(ids, departmentId) {
  const deviceIds = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))]
  if (!deviceIds.length) return { updatedCount: 0, ids: [] }
  const department = getDepartmentById(departmentId)
  if (!department || department.kind !== 'department') throw new Error('请选择有效的目标岗位')
  const placeholders = deviceIds.map(() => '?').join(', ')
  db.exec('BEGIN')
  try {
    const result = db.prepare(`UPDATE devices SET department_id = ?, updated_at = ? WHERE id IN (${placeholders})`)
      .run(departmentId, now(), ...deviceIds)
    db.exec('COMMIT')
    return { updatedCount: Number(result.changes), ids: deviceIds, departmentId }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function bulkDeleteDevices(ids) {
  const deviceIds = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))]
  if (!deviceIds.length) return { deletedCount: 0, ids: [], names: [] }
  const placeholders = deviceIds.map(() => '?').join(', ')
  const devices = db.prepare(`SELECT id, name, department_id AS departmentId FROM devices WHERE id IN (${placeholders})`).all(...deviceIds)
  if (!devices.length) return { deletedCount: 0, ids: [], names: [] }
  db.exec('BEGIN')
  try {
    db.prepare(`DELETE FROM devices WHERE id IN (${placeholders})`).run(...deviceIds)
    db.exec('COMMIT')
    return { deletedCount: devices.length, ids: devices.map((device) => device.id), names: devices.map((device) => device.name) }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function importOrganization(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('导入数据不能为空')
  if (rows.length > 2000) throw new Error('单次最多导入 2000 行数据')

  const normalizedRows = rows.map((row, index) => {
    const line = index + 2
    const rawPath = String(row?.departmentPath || '').replace(/^\uFEFF/, '').trim()
    const segments = rawPath.split(/[\\/]+/).map((segment) => segment.trim()).filter(Boolean)
    const clientName = String(row?.clientName || '').trim()
    const ip = String(row?.ip || '').trim()
    const computerName = String(row?.computerName || '').trim()
    const os = String(row?.os || '').trim()
    if (!segments.length) throw new Error(`第 ${line} 行缺少部门路径`)
    if (segments.some((segment) => segment.length > 100)) throw new Error(`第 ${line} 行部门名称不能超过 100 个字符`)
    if (clientName.length > 200) throw new Error(`第 ${line} 行客户端名称不能超过 200 个字符`)
    if (!clientName && (ip || computerName || os)) throw new Error(`第 ${line} 行填写了客户端信息，但缺少客户端名称`)
    return { segments, clientName, ip, computerName, os }
  })

  let departmentsCreated = 0
  let departmentsReused = 0
  let devicesCreated = 0
  let devicesSkipped = 0
  const departmentCache = new Map()
  db.exec('BEGIN')
  try {
    for (const row of normalizedRows) {
      let parentId = null
      for (const segment of row.segments) {
        const cacheKey = `${parentId || 'root'}|${segment.toLocaleLowerCase('zh-CN')}`
        let department = departmentCache.get(cacheKey)
        if (!department) {
          const existing = db.prepare(`SELECT * FROM departments
            WHERE tenant_id = 'company' AND COALESCE(parent_id, '') = ? AND name = ? COLLATE NOCASE
            LIMIT 1`).get(parentId || '', segment)
          if (existing) {
            department = getDepartmentById(existing.id)
            departmentsReused += 1
          } else {
            department = createDepartment({ name: segment, parentId })
            departmentsCreated += 1
          }
          departmentCache.set(cacheKey, department)
        }
        parentId = department.id
      }
      if (!row.clientName) continue
      const duplicate = db.prepare(`SELECT id FROM devices
        WHERE department_id = ? AND name = ? COLLATE NOCASE LIMIT 1`).get(parentId, row.clientName)
      if (duplicate) {
        devicesSkipped += 1
        continue
      }
      createDevice({
        name: row.clientName,
        departmentId: parentId,
        ip: row.ip || null,
        computerName: row.computerName || null,
        os: row.os || null,
        online: false,
      })
      devicesCreated += 1
    }
    db.exec('COMMIT')
    return { rowCount: normalizedRows.length, departmentsCreated, departmentsReused, devicesCreated, devicesSkipped }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function createAgentEnrollment({ departmentId, createdBy, tokenHash, expiresAt }) {
  const id = crypto.randomUUID()
  db.prepare(`INSERT INTO agent_enrollments (id, tenant_id, department_id, token_hash, created_by, expires_at, created_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?)`).run(id, departmentId, tokenHash, createdBy || null, expiresAt, now())
  return { id, departmentId, expiresAt }
}

export function findAgentEnrollmentByHash(tokenHash) {
  return db.prepare('SELECT * FROM agent_enrollments WHERE token_hash = ?').get(tokenHash) || null
}

export function consumeAgentEnrollment(id) {
  db.prepare('UPDATE agent_enrollments SET used_at = ? WHERE id = ?').run(now(), id)
}

const mapAgentEnrollment = (row) => {
  if (!row) return null
  const expired = new Date(row.expires_at).getTime() <= Date.now()
  const status = row.revoked_at ? 'revoked' : row.used_at ? 'used' : expired ? 'expired' : 'pending'
  return {
    id: row.id,
    departmentId: row.department_id,
    departmentName: row.department_name || '未知部门',
    status,
    expiresAt: row.expires_at,
    usedAt: row.used_at || null,
    revokedAt: row.revoked_at || null,
    revokedReason: row.revoked_reason || null,
    createdBy: row.created_by || null,
    createdByName: row.created_by_name || '系统',
    createdAt: row.created_at,
  }
}

export function listAgentEnrollments(limit = 200) {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500)
  return db.prepare(`SELECT e.*, d.name AS department_name, u.display_name AS created_by_name
    FROM agent_enrollments e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN users u ON u.id = e.created_by
    ORDER BY e.created_at DESC LIMIT ?`).all(safeLimit).map(mapAgentEnrollment)
}

export function getAgentEnrollmentById(id) {
  return mapAgentEnrollment(db.prepare(`SELECT e.*, d.name AS department_name, u.display_name AS created_by_name
    FROM agent_enrollments e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN users u ON u.id = e.created_by
    WHERE e.id = ?`).get(id))
}

export function revokeAgentEnrollment(id, { revokedBy = null, reason = null } = {}) {
  const timestamp = now()
  const result = db.prepare(`UPDATE agent_enrollments SET revoked_at = ?, revoked_by = ?, revoked_reason = ?
    WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL`).run(timestamp, revokedBy, reason, id)
  return { updated: result.changes > 0, enrollment: getAgentEnrollmentById(id) }
}

export function listManagedAgents() {
  const rows = db.prepare(`SELECT d.*, dep.name AS department_name,
      p.user_id AS presence_user_id, p.expires_at AS presence_expires_at,
      u.display_name AS presence_employee_name, u.employee_no AS presence_employee_no
    FROM devices d
    LEFT JOIN departments dep ON dep.id = d.department_id
    LEFT JOIN device_presence p ON p.device_id = d.id
    LEFT JOIN users u ON u.id = p.user_id
    WHERE d.agent_enrolled_at IS NOT NULL OR d.agent_token_hash IS NOT NULL OR d.agent_revoked_at IS NOT NULL
    ORDER BY CASE WHEN d.agent_revoked_at IS NOT NULL THEN 2 WHEN d.online = 1 THEN 0 ELSE 1 END,
      d.last_seen_at DESC, d.name COLLATE NOCASE`).all()
  return rows.map((row) => {
    const presenceActive = row.presence_user_id && row.presence_expires_at
      ? new Date(row.presence_expires_at).getTime() > Date.now()
      : false
    const revoked = Boolean(row.agent_revoked_at)
    return {
      id: row.id,
      name: row.name,
      computerName: row.computer_name || null,
      departmentId: row.department_id,
      departmentName: row.department_name || '未分组',
      employeeId: presenceActive ? row.presence_user_id : null,
      employeeName: presenceActive ? row.presence_employee_name : null,
      employeeNo: presenceActive ? row.presence_employee_no : null,
      presenceExpiresAt: presenceActive ? row.presence_expires_at : null,
      ip: row.ip || null,
      mac: row.mac || null,
      os: row.os || null,
      online: !revoked && Boolean(row.online),
      state: revoked ? 'revoked' : row.online ? 'online' : 'offline',
      agentVersion: row.agent_version || row.client_version || null,
      capabilities: parseJsonArray(row.capabilities),
      agentEnrolledAt: row.agent_enrolled_at || null,
      agentTokenRotatedAt: row.agent_token_rotated_at || null,
      agentRevokedAt: row.agent_revoked_at || null,
      agentRevokedReason: row.agent_revoked_reason || null,
      lastSeenAt: row.last_seen_at || null,
    }
  })
}

export function rotateAgentToken(deviceId, agentTokenHash) {
  const timestamp = now()
  const result = db.prepare('UPDATE devices SET agent_token_hash = ?, agent_token_rotated_at = ?, updated_at = ? WHERE id = ?')
    .run(agentTokenHash, timestamp, timestamp, deviceId)
  return result.changes > 0 ? getDeviceById(deviceId) : null
}

export function revokeAgentDevice(id, { reason = null } = {}) {
  const device = getDeviceById(id)
  if (!device || (!device.agentEnrolledAt && !device.agentVersion && !device.agentRevokedAt)) return null
  const timestamp = now()
  db.prepare(`UPDATE devices SET agent_token_hash = NULL, online = 0,
    agent_revoked_at = COALESCE(agent_revoked_at, ?), agent_revoked_reason = ?, updated_at = ?
    WHERE id = ?`).run(timestamp, reason, timestamp, id)
  db.prepare('DELETE FROM device_presence WHERE device_id = ?').run(id)
  db.prepare(`UPDATE agent_commands SET status = 'expired', updated_at = ?
    WHERE device_id = ? AND status IN ('pending', 'delivered')`).run(timestamp, id)
  return getDeviceById(id)
}
export function findAgentDevice(deviceId, tokenHash) {
  return db.prepare('SELECT * FROM devices WHERE id = ? AND agent_token_hash = ? AND agent_revoked_at IS NULL').get(deviceId, tokenHash) || null
}

const mapAgentCommand = (row) => row ? {
  id: row.id,
  deviceId: row.device_id,
  type: row.command_type,
  payload: parseJsonObject(row.payload),
  status: row.status,
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  expiresAt: row.expires_at,
  deliveredAt: row.delivered_at || null,
  completedAt: row.completed_at || null,
  result: row.result ? parseJsonObject(row.result) : null,
  errorMessage: row.error_message || null,
} : null

export function createAgentCommand({ deviceId, type, payload = {}, createdBy = null, expiresAt }) {
  const id = crypto.randomUUID()
  const timestamp = now()
  db.prepare(`INSERT INTO agent_commands (
    id, tenant_id, device_id, command_type, payload, status, created_by, created_at, updated_at, expires_at
  ) VALUES (?, 'company', ?, ?, ?, 'pending', ?, ?, ?, ?)`).run(
    id, deviceId, type, JSON.stringify(payload || {}), createdBy, timestamp, timestamp, expiresAt,
  )
  return getAgentCommandById(id)
}

export function getAgentCommandById(id) {
  return mapAgentCommand(db.prepare('SELECT * FROM agent_commands WHERE id = ?').get(id))
}

export function expireAgentCommands() {
  const timestamp = now()
  db.prepare(`UPDATE policy_sync_logs SET status = 'failed', error_message = COALESCE(error_message, '指令已过期'), completed_at = ?
    WHERE status IN ('pending', 'queued') AND command_id IN (
      SELECT id FROM agent_commands WHERE status IN ('pending', 'delivered') AND expires_at <= ?
    )`).run(timestamp, timestamp)
  db.prepare(`UPDATE agent_commands SET status = 'expired', updated_at = ?
    WHERE status IN ('pending', 'delivered') AND expires_at <= ?`).run(timestamp, timestamp)
}

export function listAgentCommands(deviceId, limit = 20) {
  expireAgentCommands()
  const safeLimit = Math.min(Math.max(Number(limit || 20), 1), 50)
  return db.prepare(`SELECT * FROM agent_commands WHERE device_id = ?
    ORDER BY created_at DESC LIMIT ?`).all(deviceId, safeLimit).map(mapAgentCommand)
}

export function listManagedAgentCommands({ limit = 200, status = '', type = '', q = '' } = {}) {
  expireAgentCommands()
  const safeLimit = Math.min(Math.max(Number(limit || 200), 1), 500)
  const conditions = []
  const params = []
  if (status && status !== 'all') {
    conditions.push('c.status = ?')
    params.push(String(status))
  }
  if (type && type !== 'all') {
    conditions.push('c.command_type = ?')
    params.push(String(type))
  }
  const query = String(q || '').trim().toLowerCase()
  if (query) {
    conditions.push(`LOWER(COALESCE(d.name, '') || ' ' || COALESCE(d.ip, '') || ' ' || COALESCE(dep.name, '') || ' ' || COALESCE(u.display_name, '') || ' ' || COALESCE(c.command_type, '')) LIKE ?`)
    params.push(`%${query}%`)
  }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
  return db.prepare(`SELECT c.*, d.name AS device_name, d.ip AS device_ip, d.os AS device_os,
      dep.name AS department_name, u.display_name AS created_by_name
    FROM agent_commands c
    LEFT JOIN devices d ON d.id = c.device_id
    LEFT JOIN departments dep ON dep.id = d.department_id
    LEFT JOIN users u ON u.id = c.created_by
    ${where}
    ORDER BY c.created_at DESC LIMIT ?`).all(...params, safeLimit).map((row) => ({
    ...mapAgentCommand(row),
    deviceName: row.device_name || '已删除电脑',
    deviceIp: row.device_ip || null,
    deviceOs: row.device_os || null,
    departmentName: row.department_name || '未分组',
    createdByName: row.created_by_name || '系统',
  }))
}
export function claimNextAgentCommand(deviceId) {
  const timestamp = now()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`UPDATE agent_commands SET status = 'expired', updated_at = ?
      WHERE device_id = ? AND status = 'pending' AND expires_at <= ?`).run(timestamp, deviceId, timestamp)
    const row = db.prepare(`SELECT * FROM agent_commands
      WHERE device_id = ? AND status = 'pending' AND expires_at > ?
      ORDER BY created_at LIMIT 1`).get(deviceId, timestamp)
    if (!row) {
      db.exec('COMMIT')
      return null
    }
    db.prepare(`UPDATE agent_commands SET status = 'delivered', delivered_at = ?, updated_at = ?
      WHERE id = ? AND status = 'pending'`).run(timestamp, timestamp, row.id)
    db.exec('COMMIT')
    return getAgentCommandById(row.id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function completeAgentCommand(id, deviceId, { status, result = null, errorMessage = null }) {
  const timestamp = now()
  db.prepare(`UPDATE agent_commands SET status = ?, completed_at = ?, updated_at = ?, result = ?, error_message = ?
    WHERE id = ? AND device_id = ? AND status = 'delivered'`).run(
    status, timestamp, timestamp, result ? JSON.stringify(result) : null, errorMessage || null, id, deviceId,
  )
  db.prepare(`UPDATE file_distribution_device_recipients SET status = ?, error_message = ?, completed_at = ?
    WHERE command_id = ?`).run(
    status === 'succeeded' ? 'delivered' : 'failed', errorMessage || null, timestamp, id,
  )
  return getAgentCommandById(id)
}

export function registerAgentDevice(payload) {
  const id = crypto.randomUUID()
  const timestamp = now()
  db.prepare(`INSERT INTO devices (
    id, tenant_id, department_id, name, kind, ip, online, client_id, mac, access_ip, computer_name,
    os, client_version, agent_token_hash, agent_version, enrollment_id, device_key, agent_enrolled_at,
    last_boot_at, last_seen_at, created_at, updated_at
  ) VALUES (?, 'company', ?, ?, 'device', ?, 1, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, payload.departmentId, payload.hostname, payload.ip || null, payload.deviceKey, payload.mac || null,
    payload.hostname, payload.os || null, payload.agentVersion || '0.1.0', payload.agentTokenHash,
    payload.agentVersion || '0.1.0', payload.enrollmentId, payload.deviceKey, timestamp,
    payload.lastBootAt || null, timestamp, timestamp, timestamp,
  )
  return getDeviceById(id)
}

export function updateAgentHeartbeat(deviceId, payload) {
  const timestamp = now()
  db.prepare(`UPDATE devices SET online = 1, ip = COALESCE(?, ip), mac = COALESCE(?, mac),
    computer_name = COALESCE(?, computer_name), os = COALESCE(?, os),
    agent_version = COALESCE(?, agent_version), capabilities = CASE WHEN ? IS NULL THEN capabilities ELSE ? END,
    last_boot_at = COALESCE(?, last_boot_at), last_seen_at = ?, updated_at = ? WHERE id = ?`)
    .run(payload.ip || null, payload.mac || null, payload.hostname || null, payload.os || null,
      payload.agentVersion || null, Array.isArray(payload.capabilities) ? JSON.stringify(payload.capabilities) : null,
      Array.isArray(payload.capabilities) ? JSON.stringify(payload.capabilities) : null,
      payload.lastBootAt || null, timestamp, timestamp, deviceId)
  return getDeviceById(deviceId)
}

export function updateAgentInventory(deviceId, payload) {
  const timestamp = now()
  const processorCores = JSON.stringify(payload.processorCores || [])
  const audioDevices = JSON.stringify(payload.audioDevices || [])
  db.prepare(`UPDATE devices SET computer_name = COALESCE(?, computer_name), os = COALESCE(?, os),
    model = COALESCE(?, model), processor = COALESCE(?, processor), processor_cores = ?,
    memory = COALESCE(?, memory), graphics = COALESCE(?, graphics), storage = COALESCE(?, storage),
    audio_devices = ?, optical_drives = ?, auxiliary_devices = ?, network_type = COALESCE(?, network_type),
    agent_version = COALESCE(?, agent_version), capabilities = CASE WHEN ? IS NULL THEN capabilities ELSE ? END,
    architecture = COALESCE(?, architecture), processor_physical_cores = COALESCE(?, processor_physical_cores),
    processor_logical_processors = COALESCE(?, processor_logical_processors), manufacturer = COALESCE(?, manufacturer), motherboard = COALESCE(?, motherboard),
    last_seen_at = ?, updated_at = ? WHERE id = ?`).run(
    payload.hostname || null, payload.os || null, payload.model || null, payload.processor || null,
    processorCores, payload.memory || null, payload.graphics || null, payload.storage || null,
    audioDevices, JSON.stringify(payload.opticalDrives || []), JSON.stringify(payload.auxiliaryDevices || []), payload.networkType || null,
    payload.agentVersion || null, Array.isArray(payload.capabilities) ? JSON.stringify(payload.capabilities) : null,
    Array.isArray(payload.capabilities) ? JSON.stringify(payload.capabilities) : null,
    payload.architecture || null, payload.processorPhysicalCores || null, payload.processorLogicalProcessors || null,
    payload.manufacturer || null, payload.motherboard || null, timestamp, timestamp, deviceId,
  )

  return getDeviceById(deviceId)
}

export function refreshAgentOnlineStatuses(timeoutSeconds = 90) {
  const cutoff = new Date(Date.now() - timeoutSeconds * 1000).toISOString()
  db.prepare(`UPDATE devices SET online = 0
    WHERE agent_token_hash IS NOT NULL AND last_seen_at IS NOT NULL AND last_seen_at < ?`).run(cutoff)
}

export function recordHeartbeatHistory(deviceId, payload) {
  db.prepare(`INSERT INTO agent_heartbeats (id, device_id, ip, idle_seconds, active, received_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    crypto.randomUUID(), deviceId, payload.ip || null, Math.max(0, Number(payload.idleSeconds || 0)),
    payload.active === false ? 0 : 1, now(),
  )
}

const categoryRules = [
  ['development', /code|devenv|idea|pycharm|webstorm|goland|terminal|powershell|cmd\.exe|windowsterminal|git|cursor|windsurf|trae|codeium|tabnine|aider|openhands|replit|supermaven/i],
  ['office', /word|excel|powerpoint|wps|notepad|acrobat|foxit|typora/i],
  ['communication', /wechat|weixin|feishu|lark|dingtalk|qq|telegram|slack|teams|outlook|foxmail|thunderbird|mailmaster/i],
  ['browser', /chrome|edge|firefox|brave|360se|sogouexplorer/i],
  ['design', /photoshop|illustrator|figma|sketch|autocad|blender/i],
  ['media', /vlc|potplayer|spotify|music|video/i],
]

const BROWSER_PROCESS_PREDICATE = (alias = '') => {
  const prefix = alias ? `${alias}.` : ''
  const haystack = `LOWER(COALESCE(${prefix}app_name, '') || ' ' || COALESCE(${prefix}process_name, ''))`
  return `(${haystack} LIKE '%chrome%' OR ${haystack} LIKE '%edge%' OR ${haystack} LIKE '%firefox%' OR ${haystack} LIKE '%brave%' OR ${haystack} LIKE '%360se%' OR ${haystack} LIKE '%sogouexplorer%')`
}
const BROWSER_EVENT_PREDICATE = `(a.category = 'browser' OR ${BROWSER_PROCESS_PREDICATE('a')})`

// 修正旧版本已经落库的浏览器活动分类，避免网站报表漏掉历史上被归为开发/其他的记录。
db.prepare(`UPDATE activity_events SET category = 'browser'
  WHERE category <> 'browser' AND ${BROWSER_PROCESS_PREDICATE()}`).run()

const classifyActivity = (appName, processName, windowTitle) => {
  const processHaystack = `${appName || ''} ${processName || ''}`
  const processMatch = categoryRules.find(([, pattern]) => pattern.test(processHaystack))
  if (processMatch) return processMatch[0]
  const titleMatch = categoryRules.find(([, pattern]) => pattern.test(String(windowTitle || '')))
  return titleMatch ? titleMatch[0] : 'other'
}

export function recordActivityEvent(deviceId, payload) {
  const durationSeconds = Math.max(1, Math.min(3600, Number(payload.durationSeconds || 0)))
  const appName = String(payload.appName || payload.processName || '未知应用').slice(0, 300)
  const processName = payload.processName ? String(payload.processName).slice(0, 200) : null
  const windowTitle = payload.windowTitle ? String(payload.windowTitle).slice(0, 1000) : null
  const category = classifyActivity(appName, processName, windowTitle)
  const endedAt = payload.endedAt ? new Date(payload.endedAt).toISOString() : now()
  const startedAt = payload.startedAt ? new Date(payload.startedAt).toISOString() : new Date(new Date(endedAt).getTime() - durationSeconds * 1000).toISOString()
  db.prepare(`INSERT INTO activity_events (
    id, device_id, app_name, process_name, window_title, category, started_at, ended_at,
    duration_seconds, idle_seconds, active, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    crypto.randomUUID(), deviceId, appName, processName, windowTitle, category, startedAt, endedAt,
    durationSeconds, Math.max(0, Number(payload.idleSeconds || 0)), payload.active === false ? 0 : 1, now(),
  )
  return { appName, processName, windowTitle, category, startedAt, endedAt, durationSeconds, active: payload.active !== false }
}

const activityTimeZone = 'Asia/Shanghai'
export const activityDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: activityTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function getActivityData(deviceId, date) {
  const requestedDay = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : activityDateKey()
  const startDate = new Date(`${requestedDay}T00:00:00+08:00`)
  const day = Number.isNaN(startDate.getTime()) ? activityDateKey() : requestedDay
  const start = new Date(`${day}T00:00:00+08:00`).toISOString()
  const end = new Date(new Date(start).getTime() + 24 * 60 * 60 * 1000).toISOString()
  const heartbeats = db.prepare(`SELECT id, ip, idle_seconds AS idleSeconds, active, received_at AS receivedAt
    FROM agent_heartbeats WHERE device_id = ? AND received_at >= ? AND received_at < ?
    ORDER BY received_at`).all(deviceId, start, end)
  const activities = db.prepare(`SELECT id, app_name AS appName, process_name AS processName,
      window_title AS windowTitle, category, started_at AS startedAt, ended_at AS endedAt,
      duration_seconds AS durationSeconds, idle_seconds AS idleSeconds, active
    FROM activity_events WHERE device_id = ? AND started_at >= ? AND started_at < ?
    ORDER BY started_at`).all(deviceId, start, end)
  return { date: day, heartbeats, activities }
}

export function listNetworkAccessEvents({ limit = 5000, q = '', deviceIds = null, searchOnly = false, categories = ['browser'] } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 5000, 1), 5000)
  const conditionCategories = categories === null ? [] : Array.isArray(categories) ? [...new Set(categories.map(String).filter(Boolean))] : ['browser']
  const conditions = ['1 = 1']
  const params = []
  if (conditionCategories.length) {
    conditions.push(`a.category IN (${conditionCategories.map(() => '?').join(', ')})`)
    params.push(...conditionCategories)
  }
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(a.app_name, '') || ' ' || COALESCE(a.process_name, '') || ' ' || COALESCE(a.window_title, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`a.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  const events = db.prepare(`SELECT a.id, a.device_id, d.name AS device_name, a.app_name, a.process_name,
      a.window_title, a.started_at, a.ended_at, a.duration_seconds, u.display_name AS employee_name
    FROM activity_events a LEFT JOIN devices d ON d.id = a.device_id
    LEFT JOIN device_presence p ON p.device_id = a.device_id
    LEFT JOIN users u ON u.id = p.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.started_at DESC LIMIT ?`).all(...params, safeLimit).map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      deviceName: row.device_name || row.device_id,
      employeeName: row.employee_name || null,
      appName: row.app_name || '浏览器',
      processName: row.process_name || null,
      windowTitle: row.window_title || '',
      startedAt: row.started_at,
      endedAt: row.ended_at || null,
      durationSeconds: Number(row.duration_seconds || 0),
    }))
  return searchOnly ? events.filter((event) => isLikelySearchTitle(event.windowTitle)) : events
}

export function getNetworkAccessEventById(id) {
  return db.prepare(`SELECT id, device_id, category, app_name, process_name, window_title, started_at FROM activity_events WHERE id = ?`).get(id) || null
}

export function listBrowserActivityEvents({ start, end, deviceIds = null, q = '', limit = 20000 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20000, 1), 50000)
  const conditions = [BROWSER_EVENT_PREDICATE, 'a.started_at >= ?', 'a.started_at < ?']
  const params = [start, end]
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(a.app_name, '') || ' ' || COALESCE(a.process_name, '') || ' ' || COALESCE(a.window_title, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`a.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT a.id, a.device_id, d.name AS device_name, a.app_name, a.process_name,
      a.window_title, a.category, a.started_at, a.ended_at, a.duration_seconds, a.active, u.display_name AS employee_name
    FROM activity_events a LEFT JOIN devices d ON d.id = a.device_id
    LEFT JOIN device_presence p ON p.device_id = a.device_id
    LEFT JOIN users u ON u.id = p.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.started_at DESC LIMIT ?`).all(...params, safeLimit).map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      deviceName: row.device_name || row.device_id,
      employeeName: row.employee_name || null,
      appName: row.app_name || '浏览器',
      processName: row.process_name || null,
      windowTitle: row.window_title || '',
      startedAt: row.started_at,
      endedAt: row.ended_at || null,
      durationSeconds: Number(row.duration_seconds || 0),
    }))
}

export function listKnownApplicationCandidates() {
  return db.prepare(`SELECT a.device_id AS deviceId, a.app_name AS appName, a.process_name AS processName,
      COUNT(*) AS useCount, MAX(a.started_at) AS lastSeenAt
    FROM activity_events a
    WHERE COALESCE(a.app_name, '') <> ''
    GROUP BY a.device_id, a.app_name, a.process_name
    ORDER BY lastSeenAt DESC LIMIT 5000`).all().map((row) => ({
    deviceId: row.deviceId,
    appName: row.appName || '未知应用',
    processName: row.processName || '',
    useCount: Number(row.useCount || 0),
    lastSeenAt: row.lastSeenAt || null,
  }))
}

export function listAuditActivityEvents({ start, end, deviceIds = null, q = '', limit = 50000 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50000, 1), 50000)
  const conditions = ['a.started_at >= ?', 'a.started_at < ?']
  const params = [start, end]
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(a.app_name, '') || ' ' || COALESCE(a.process_name, '') || ' ' || COALESCE(a.window_title, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`a.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT a.id, a.device_id, d.name AS device_name, a.app_name, a.process_name,
      a.window_title, a.category, a.started_at, a.ended_at, a.duration_seconds, a.active, u.display_name AS employee_name
    FROM activity_events a LEFT JOIN devices d ON d.id = a.device_id
    LEFT JOIN device_presence p ON p.device_id = a.device_id
    LEFT JOIN users u ON u.id = p.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.started_at DESC LIMIT ?`).all(...params, safeLimit).map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      deviceName: row.device_name || row.device_id,
      employeeName: row.employee_name || null,
      appName: row.app_name || '未知应用',
      processName: row.process_name || null,
      windowTitle: row.window_title || '',
      category: row.category || 'other',
      startedAt: row.started_at,
      endedAt: row.ended_at || null,
      durationSeconds: Number(row.duration_seconds || 0),
      active: Number(row.active ?? 1),
    }))
}

export function listCommunicationActivityEvents({ start, end, deviceIds = null, q = '', limit = 20000 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20000, 1), 50000)
  const conditions = ["a.category IN ('browser', 'communication')", 'a.started_at >= ?', 'a.started_at < ?']
  const params = [start, end]
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(a.app_name, '') || ' ' || COALESCE(a.process_name, '') || ' ' || COALESCE(a.window_title, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`a.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT a.id, a.device_id, d.name AS device_name, a.app_name, a.process_name,
      a.window_title, a.started_at, a.ended_at, a.duration_seconds, u.display_name AS employee_name
    FROM activity_events a LEFT JOIN devices d ON d.id = a.device_id
    LEFT JOIN device_presence p ON p.device_id = a.device_id
    LEFT JOIN users u ON u.id = p.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.started_at DESC LIMIT ?`).all(...params, safeLimit).map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      deviceName: row.device_name || row.device_id,
      employeeName: row.employee_name || null,
      appName: row.app_name || '即时通讯',
      processName: row.process_name || null,
      windowTitle: row.window_title || '',
      startedAt: row.started_at,
      endedAt: row.ended_at || null,
      durationSeconds: Number(row.duration_seconds || 0),
    }))
}

export function deleteNetworkAccessEvents(ids = []) {
  const normalized = [...new Set(ids.map(String).filter(Boolean))]
  if (!normalized.length) return 0
  const result = db.prepare(`DELETE FROM activity_events WHERE id IN (${normalized.map(() => '?').join(', ')})`).run(...normalized)
  return Number(result.changes || 0)
}

const mapPolicy = (row) => row ? {
  id: row.id,
  name: row.name,
  description: row.description || '',
  enabled: Boolean(row.enabled),
  priority: Number(row.priority || 100),
  scopeDepartmentIds: parseJsonArray(row.scope_department_ids),
  scopeEmployeeIds: parseJsonArray(row.scope_employee_ids),
  rules: (() => { try { return JSON.parse(row.rules || '{}') } catch { return {} } })(),
  createdBy: row.created_by || null,
  createdByName: row.created_by_name || '系统',
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null

const policySelect = `SELECT p.*, u.display_name AS created_by_name FROM policies p LEFT JOIN users u ON u.id = p.created_by`

export function listPolicies() {
  return db.prepare(`${policySelect} ORDER BY p.priority ASC, p.updated_at DESC`).all().map(mapPolicy)
}

export function getPolicyById(id) {
  return mapPolicy(db.prepare(`${policySelect} WHERE p.id = ?`).get(id))
}

export function createPolicy({ name, description = null, enabled = true, priority = 100, scopeDepartmentIds = [], scopeEmployeeIds = [], rules = {}, createdBy = null }) {
  const id = crypto.randomUUID()
  const timestamp = now()
  db.prepare(`INSERT INTO policies (id, tenant_id, name, description, enabled, priority, scope_department_ids, scope_employee_ids, rules, created_by, created_at, updated_at)
    VALUES (?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, name, description || null, enabled ? 1 : 0, Number(priority) || 100, JSON.stringify(scopeDepartmentIds || []), JSON.stringify(scopeEmployeeIds || []), JSON.stringify(rules || {}), createdBy || null, timestamp, timestamp)
  return getPolicyById(id)
}

export function updatePolicy(id, payload) {
  const existing = getPolicyById(id)
  if (!existing) return null
  const updates = []
  const values = []
  if (payload.name !== undefined) { updates.push('name = ?'); values.push(String(payload.name).trim()) }
  if (payload.description !== undefined) { updates.push('description = ?'); values.push(payload.description || null) }
  if (payload.enabled !== undefined) { updates.push('enabled = ?'); values.push(payload.enabled ? 1 : 0) }
  if (payload.priority !== undefined) { updates.push('priority = ?'); values.push(Number(payload.priority) || 100) }
  if (payload.scopeDepartmentIds !== undefined) { updates.push('scope_department_ids = ?'); values.push(JSON.stringify(payload.scopeDepartmentIds || [])) }
  if (payload.scopeEmployeeIds !== undefined) { updates.push('scope_employee_ids = ?'); values.push(JSON.stringify(payload.scopeEmployeeIds || [])) }
  if (payload.rules !== undefined) { updates.push('rules = ?'); values.push(JSON.stringify(payload.rules || {})) }
  if (!updates.length) return existing
  updates.push('updated_at = ?'); values.push(now(), id)
  db.prepare(`UPDATE policies SET ${updates.join(', ')} WHERE id = ?`).run(...values)
  return getPolicyById(id)
}

export function deletePolicy(id) {
  const existing = getPolicyById(id)
  if (!existing) return null
  db.prepare('DELETE FROM policies WHERE id = ?').run(id)
  return existing
}

const expandPolicyDepartments = (departmentIds = []) => {
  const departments = listDepartments()
  if (departmentIds.includes('company')) return new Set(departments.map((department) => department.id))
  const expanded = new Set(departmentIds)
  let changed = true
  while (changed) {
    changed = false
    departments.forEach((department) => {
      if (department.parentId && expanded.has(department.parentId) && !expanded.has(department.id)) { expanded.add(department.id); changed = true }
    })
  }
  return expanded
}

export function getPolicyTargetDeviceIds(policy) {
  if (!policy) return []
  const devices = listDevices()
  const expanded = expandPolicyDepartments(policy.scopeDepartmentIds || [])
  const selectedIds = new Set(policy.scopeEmployeeIds || [])
  const presenceByUser = new Map()
  db.prepare('SELECT device_id, user_id FROM device_presence').all().forEach((row) => {
    if (!presenceByUser.has(row.user_id)) presenceByUser.set(row.user_id, new Set())
    presenceByUser.get(row.user_id).add(row.device_id)
  })
  const targets = new Set()
  devices.forEach((device) => {
    if (expanded.has(device.departmentId) || selectedIds.has(device.id)) targets.add(device.id)
  })
  presenceByUser.forEach((deviceSet, userId) => {
    if (selectedIds.has(userId)) deviceSet.forEach((deviceId) => targets.add(deviceId))
  })
  return [...targets]
}

export function listPoliciesWithUsage() {
  return listPolicies().map((policy) => {
    const deviceIds = getPolicyTargetDeviceIds(policy)
    return { ...policy, targetDeviceCount: deviceIds.length, targetDeviceIds: deviceIds, syncSummary: getPolicySyncSummary(policy.id) }
  })
}

const getPolicySyncSummary = (policyId) => {
  const rows = db.prepare(`SELECT device_id, status, created_at FROM policy_sync_logs
    WHERE policy_id = ? ORDER BY created_at ASC`).all(policyId)
  const latestByDevice = new Map()
  rows.forEach((row) => latestByDevice.set(row.device_id, row))
  const summary = { total: latestByDevice.size, queued: 0, succeeded: 0, failed: 0, lastSyncAt: null }
  latestByDevice.forEach((row) => {
    if (row.status === 'succeeded') summary.succeeded += 1
    else if (row.status === 'failed' || row.status === 'expired') summary.failed += 1
    else summary.queued += 1
    if (!summary.lastSyncAt || row.created_at > summary.lastSyncAt) summary.lastSyncAt = row.created_at
  })
  return summary
}

export function getEffectivePoliciesForDevice(deviceId) {
  const device = getDeviceById(deviceId)
  if (!device) return []
  const presence = db.prepare('SELECT user_id FROM device_presence WHERE device_id = ?').get(deviceId)
  return listPolicies().filter((policy) => {
    if (!policy.enabled) return false
    const expanded = expandPolicyDepartments(policy.scopeDepartmentIds || [])
    const selected = new Set(policy.scopeEmployeeIds || [])
    return expanded.has(device.departmentId) || selected.has(device.id) || (presence?.user_id && selected.has(presence.user_id))
  })
}

export function recordPolicySync(policyId, deviceId, { commandId = null, status = 'pending', errorMessage = null } = {}) {
  const timestamp = now()
  db.prepare(`INSERT INTO policy_sync_logs (id, policy_id, device_id, command_id, status, error_message, created_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), policyId, deviceId, commandId, status, errorMessage, timestamp, ['succeeded', 'failed'].includes(status) ? timestamp : null)
}

export function markPolicySyncCompleted(commandId, status, errorMessage = null) {
  db.prepare(`UPDATE policy_sync_logs SET status = ?, error_message = ?, completed_at = ? WHERE command_id = ?`)
    .run(status === 'succeeded' ? 'succeeded' : 'failed', errorMessage, now(), commandId)
}

const mapPolicyEvent = (row) => row ? {
  id: row.id,
  deviceId: row.device_id,
  deviceName: row.device_name || row.device_id,
  employeeName: row.employee_name || null,
  policyId: row.policy_id || null,
  policyName: row.policy_name || null,
  ruleType: row.rule_type,
  eventType: row.event_type,
  action: row.action || null,
  target: row.target || null,
  detail: (() => { try { return JSON.parse(row.detail || '{}') } catch { return {} } })(),
  createdAt: row.created_at,
} : null

export function recordPolicyEvent({ deviceId, policyId = null, ruleType, eventType, action = null, target = null, detail = {} }) {
  const id = crypto.randomUUID()
  db.prepare(`INSERT INTO policy_events
    (id, device_id, policy_id, rule_type, event_type, action, target, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, deviceId, policyId || null, String(ruleType), String(eventType), action || null,
    target ? String(target).slice(0, 500) : null, JSON.stringify(detail || {}), now(),
  )
  return mapPolicyEvent(db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id WHERE e.id = ?`).get(id))
}

export function listPolicyEvents(limit = 100) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500)
  return db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    ORDER BY e.created_at DESC LIMIT ?`).all(safeLimit).map(mapPolicyEvent)
}

export function listPrintPolicyEvents({ start = null, end = null, deviceIds = null, q = '', limit = 50000 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50000, 1), 50000)
  const conditions = ["e.rule_type = 'print'"]
  const params = []
  if (start) { conditions.push('e.created_at >= ?'); params.push(start) }
  if (end) { conditions.push('e.created_at < ?'); params.push(end) }
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(e.target, '') || ' ' || COALESCE(e.detail, '') || ' ' || COALESCE(d.name, '') || ' ' || COALESCE(u.display_name, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`e.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY e.created_at DESC LIMIT ?`).all(...params, safeLimit).map(mapPolicyEvent)
}

export function listFileAuditPolicyEvents({ start = null, end = null, deviceIds = null, q = '', limit = 50000 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50000, 1), 50000)
  const conditions = ["e.rule_type = 'file'", "e.event_type = 'detected'"]
  const params = []
  if (start) { conditions.push('e.created_at >= ?'); params.push(start) }
  if (end) { conditions.push('e.created_at < ?'); params.push(end) }
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(e.target, '') || ' ' || COALESCE(e.detail, '') || ' ' || COALESCE(d.name, '') || ' ' || COALESCE(u.display_name, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`e.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY e.created_at DESC LIMIT ?`).all(...params, safeLimit).map(mapPolicyEvent)
}

export function listFileTransferEvents({ limit = 5000, q = '', deviceIds = null } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 5000, 1), 5000)
  const conditions = ["e.rule_type = 'file'", "e.event_type = 'detected'"]
  const params = []
  const keyword = String(q || '').trim().toLowerCase()
  if (keyword) {
    conditions.push(`LOWER(COALESCE(e.target, '') || ' ' || COALESCE(e.detail, '') || ' ' || COALESCE(d.name, '') || ' ' || COALESCE(u.display_name, '')) LIKE ?`)
    params.push(`%${keyword}%`)
  }
  if (Array.isArray(deviceIds) && deviceIds.length) {
    conditions.push(`e.device_id IN (${deviceIds.map(() => '?').join(', ')})`)
    params.push(...deviceIds.map(String))
  }
  return db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY e.created_at DESC LIMIT ?`).all(...params, safeLimit).map(mapPolicyEvent)
}

export function getPolicyEventById(id) {
  return mapPolicyEvent(db.prepare(`SELECT e.*, d.name AS device_name, p.name AS policy_name, u.display_name AS employee_name
    FROM policy_events e LEFT JOIN devices d ON d.id = e.device_id
    LEFT JOIN policies p ON p.id = e.policy_id
    LEFT JOIN device_presence dp ON dp.device_id = e.device_id
    LEFT JOIN users u ON u.id = dp.user_id WHERE e.id = ?`).get(id))
}

export function deletePolicyEvents(ids = []) {
  const normalized = [...new Set(ids.map(String).filter(Boolean))]
  if (!normalized.length) return 0
  const result = db.prepare(`DELETE FROM policy_events WHERE id IN (${normalized.map(() => '?').join(', ')})`).run(...normalized)
  return Number(result.changes || 0)
}

const mapCustomApplicationRule = (row) => row ? {
  id: row.id,
  name: row.name,
  patterns: (() => { try { const value = JSON.parse(row.patterns || '[]'); return Array.isArray(value) ? value : [] } catch { return [] } })(),
  category: row.category || 'other',
  standard: Boolean(row.standard),
  enabled: Boolean(row.enabled),
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null

export function listCustomApplicationRules() {
  return db.prepare('SELECT * FROM custom_application_rules ORDER BY enabled DESC, updated_at DESC').all().map(mapCustomApplicationRule)
}

export function getCustomApplicationRuleById(id) {
  return mapCustomApplicationRule(db.prepare('SELECT * FROM custom_application_rules WHERE id = ?').get(id))
}

export function createCustomApplicationRule({ name, patterns, category, standard = false, enabled = true, createdBy = null }) {
  const timestamp = now()
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO custom_application_rules (id, tenant_id, name, patterns, category, standard, enabled, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, 'company', name, JSON.stringify(patterns), category, standard ? 1 : 0, enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getCustomApplicationRuleById(id)
}

export function updateCustomApplicationRule(id, payload) {
  const existing = getCustomApplicationRuleById(id)
  if (!existing) return null
  const next = {
    name: payload.name ?? existing.name,
    patterns: payload.patterns ?? existing.patterns,
    category: payload.category ?? existing.category,
    standard: payload.standard !== undefined ? Boolean(payload.standard) : existing.standard,
    enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : existing.enabled,
  }
  db.prepare('UPDATE custom_application_rules SET name = ?, patterns = ?, category = ?, standard = ?, enabled = ?, updated_at = ? WHERE id = ?')
    .run(next.name, JSON.stringify(next.patterns), next.category, next.standard ? 1 : 0, next.enabled ? 1 : 0, now(), id)
  return getCustomApplicationRuleById(id)
}

export function deleteCustomApplicationRule(id) {
  return Number(db.prepare('DELETE FROM custom_application_rules WHERE id = ?').run(id).changes || 0)
}

export function matchCustomApplicationRule(event, rules = listCustomApplicationRules()) {
  const haystack = `${event.appName || ''} ${event.processName || ''} ${event.windowTitle || ''}`.toLowerCase()
  return rules.find((rule) => rule.enabled && rule.patterns.some((pattern) => pattern && haystack.includes(String(pattern).toLowerCase()))) || null
}

const mapCustomUrlRule = (row) => row ? {
  id: row.id,
  name: row.name,
  domains: (() => { try { const value = JSON.parse(row.domains || '[]'); return Array.isArray(value) ? value : [] } catch { return [] } })(),
  category: row.category || 'other',
  standard: Boolean(row.standard),
  enabled: Boolean(row.enabled),
  createdBy: row.created_by || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null

export function listCustomUrlRules() {
  return db.prepare('SELECT * FROM custom_url_rules ORDER BY enabled DESC, updated_at DESC').all().map(mapCustomUrlRule)
}

export function getCustomUrlRuleById(id) {
  return mapCustomUrlRule(db.prepare('SELECT * FROM custom_url_rules WHERE id = ?').get(id))
}

export function createCustomUrlRule({ name, domains, category, standard = false, enabled = true, createdBy = null }) {
  const timestamp = now()
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO custom_url_rules (id, tenant_id, name, domains, category, standard, enabled, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, 'company', name, JSON.stringify(domains), category, standard ? 1 : 0, enabled ? 1 : 0, createdBy, timestamp, timestamp)
  return getCustomUrlRuleById(id)
}

export function updateCustomUrlRule(id, payload) {
  const existing = getCustomUrlRuleById(id)
  if (!existing) return null
  const next = {
    name: payload.name ?? existing.name,
    domains: payload.domains ?? existing.domains,
    category: payload.category ?? existing.category,
    standard: payload.standard !== undefined ? Boolean(payload.standard) : existing.standard,
    enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : existing.enabled,
  }
  db.prepare('UPDATE custom_url_rules SET name = ?, domains = ?, category = ?, standard = ?, enabled = ?, updated_at = ? WHERE id = ?')
    .run(next.name, JSON.stringify(next.domains), next.category, next.standard ? 1 : 0, next.enabled ? 1 : 0, now(), id)
  return getCustomUrlRuleById(id)
}

export function deleteCustomUrlRule(id) {
  return Number(db.prepare('DELETE FROM custom_url_rules WHERE id = ?').run(id).changes || 0)
}

export function matchCustomUrlRule(event, rules = listCustomUrlRules()) {
  const title = String(event.windowTitle || '').toLowerCase()
  const domain = domainFromTitle(event.windowTitle).toLowerCase()
  return rules.find((rule) => rule.enabled && rule.domains.some((candidate) => {
    const value = String(candidate || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    return value && (domain === value || domain.endsWith('.' + value) || title.includes(value))
  })) || null
}

export function listBrowserActivityCandidates(limit = 5000) {
  const safeLimit = Math.min(Math.max(Number(limit) || 5000, 1), 5000)
  return db.prepare(`SELECT a.device_id AS deviceId, a.app_name AS appName, a.window_title AS windowTitle, a.started_at AS startedAt
    FROM activity_events a WHERE a.category = 'browser'
    ORDER BY a.started_at DESC LIMIT ?`).all(safeLimit).map((row) => ({
    deviceId: row.deviceId,
    appName: row.appName || '浏览器',
    windowTitle: row.windowTitle || '',
    startedAt: row.startedAt || null,
  }))
}

const mapFileDistribution = (row) => row ? {
  id: row.id,
  fileName: row.original_name,
  storedPath: row.stored_path,
  mimeType: row.mime_type || 'application/octet-stream',
  size: Number(row.file_size || 0),
  uploadedBy: row.uploaded_by || null,
  uploadedByName: row.uploaded_by_name || '系统',
  createdAt: row.created_at,
  receivedAt: row.received_at || row.created_at,
  downloadedAt: row.downloaded_at || null,
} : null

const expandFileDistributionDepartments = (requestedDepartments) => {
  if (requestedDepartments.includes('company')) return new Set(listDepartments().map((department) => department.id))
  const departments = listDepartments()
  const expanded = new Set(requestedDepartments)
  let changed = true
  while (changed) {
    changed = false
    departments.forEach((department) => {
      if (department.parentId && expanded.has(department.parentId) && !expanded.has(department.id)) {
        expanded.add(department.id)
        changed = true
      }
    })
  }
  return expanded
}

export function resolveFileDistributionRecipients(departmentIds = [], employeeIds = []) {
  const accounts = listEmployeeUsers().filter((employee) => employee.active)
  const devices = listDevices()
  const accountIds = new Set(accounts.map((employee) => employee.id))
  const deviceIds = new Set(devices.map((device) => device.id))
  const selectedUsers = new Set(employeeIds.filter((id) => accountIds.has(id)))
  const selectedDevices = new Set(employeeIds.filter((id) => deviceIds.has(id)))
  const requestedDepartments = Array.isArray(departmentIds) ? departmentIds.map(String) : []
  if (requestedDepartments.length) {
    const expanded = expandFileDistributionDepartments(requestedDepartments)
    accounts.forEach((employee) => {
      if (expanded.has(employee.departmentId)) selectedUsers.add(employee.id)
    })
    devices.forEach((device) => {
      if (expanded.has(device.departmentId)) selectedDevices.add(device.id)
    })
  }
  const ownerByDevice = new Map(db.prepare('SELECT device_id, user_id FROM device_presence').all().map((row) => [row.device_id, row.user_id]))
  selectedDevices.forEach((deviceId) => {
    const ownerId = ownerByDevice.get(deviceId)
    if (ownerId && selectedUsers.has(ownerId)) selectedDevices.delete(deviceId)
  })
  return { userIds: [...selectedUsers], deviceIds: [...selectedDevices] }
}

export function resolveFileRecipientIds(departmentIds = [], employeeIds = []) {
  return resolveFileDistributionRecipients(departmentIds, employeeIds).userIds
}

export function createFileDistribution({ originalName, storedPath, mimeType, fileSize, uploadedBy, recipientIds, deviceRecipientIds = [] }) {
  const id = crypto.randomUUID()
  const timestamp = now()
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO file_distributions
      (id, tenant_id, original_name, stored_path, mime_type, file_size, uploaded_by, created_at)
      VALUES (?, 'company', ?, ?, ?, ?, ?, ?)`)
      .run(id, originalName, storedPath, mimeType || null, fileSize, uploadedBy || null, timestamp)
    const insertRecipient = db.prepare(`INSERT INTO file_distribution_recipients
      (distribution_id, user_id, created_at) VALUES (?, ?, ?)`)
    recipientIds.forEach((userId) => insertRecipient.run(id, userId, timestamp))
    const insertDeviceRecipient = db.prepare(`INSERT INTO file_distribution_device_recipients
      (distribution_id, device_id, status, created_at) VALUES (?, ?, 'pending', ?)`)
    deviceRecipientIds.forEach((deviceId) => insertDeviceRecipient.run(id, deviceId, timestamp))
    db.exec('COMMIT')
    return getFileDistributionById(id)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function updateFileDistributionDeviceDelivery(distributionId, deviceId, { commandId = null, status, errorMessage = null }) {
  db.prepare(`UPDATE file_distribution_device_recipients
    SET command_id = COALESCE(?, command_id), status = ?, error_message = ?, completed_at = ?
    WHERE distribution_id = ? AND device_id = ?`).run(commandId, status, errorMessage, ['delivered', 'failed'].includes(status) ? now() : null, distributionId, deviceId)
}

export function getFileDistributionById(id) {
  const row = db.prepare(`SELECT f.*, u.display_name AS uploaded_by_name
    FROM file_distributions f LEFT JOIN users u ON u.id = f.uploaded_by WHERE f.id = ?`).get(id)
  if (!row) return null
  const distribution = mapFileDistribution(row)
  distribution.recipients = db.prepare(`SELECT r.user_id, r.downloaded_at, r.deleted_at, r.created_at,
      u.display_name, u.employee_no, dep.name AS department_name
    FROM file_distribution_recipients r
    LEFT JOIN users u ON u.id = r.user_id
    LEFT JOIN departments dep ON dep.id = u.department_id
    WHERE r.distribution_id = ? ORDER BY u.display_name COLLATE NOCASE`).all(id).map((recipient) => ({
      userId: recipient.user_id,
      displayName: recipient.display_name || '已删除员工',
      employeeNo: recipient.employee_no || null,
      departmentName: recipient.department_name || '未分组',
      downloadedAt: recipient.downloaded_at || null,
      deletedAt: recipient.deleted_at || null,
      receivedAt: recipient.created_at,
    }))
  distribution.deviceRecipients = db.prepare(`SELECT r.device_id, r.command_id, r.status, r.error_message,
      r.created_at, r.completed_at, d.name AS device_name, dep.name AS department_name
    FROM file_distribution_device_recipients r
    LEFT JOIN devices d ON d.id = r.device_id
    LEFT JOIN departments dep ON dep.id = d.department_id
    WHERE r.distribution_id = ? ORDER BY d.name COLLATE NOCASE`).all(id).map((recipient) => ({
      deviceId: recipient.device_id,
      displayName: recipient.device_name || '已删除电脑',
      departmentName: recipient.department_name || '未分组',
      commandId: recipient.command_id || null,
      status: recipient.status,
      errorMessage: recipient.error_message || null,
      receivedAt: recipient.created_at,
      completedAt: recipient.completed_at || null,
    }))
  distribution.recipientCount = distribution.recipients.length + distribution.deviceRecipients.length
  distribution.downloadedCount = distribution.recipients.filter((recipient) => recipient.downloadedAt).length
  distribution.deletedCount = distribution.recipients.filter((recipient) => recipient.deletedAt).length
  distribution.deliveredCount = distribution.deviceRecipients.filter((recipient) => recipient.status === 'delivered').length
  return distribution
}

export function listAdminFileDistributions(limit = 200) {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500)
  return db.prepare(`SELECT f.*, u.display_name AS uploaded_by_name
    FROM file_distributions f LEFT JOIN users u ON u.id = f.uploaded_by
    ORDER BY f.created_at DESC LIMIT ?`).all(safeLimit).map((row) => getFileDistributionById(row.id)).filter(Boolean)
}

export function listEmployeeFileDistributions(userId) {
  return db.prepare(`SELECT f.*, u.display_name AS uploaded_by_name, r.downloaded_at, r.created_at AS received_at
    FROM file_distribution_recipients r
    JOIN file_distributions f ON f.id = r.distribution_id
    LEFT JOIN users u ON u.id = f.uploaded_by
    WHERE r.user_id = ? AND r.deleted_at IS NULL
    ORDER BY r.created_at DESC`).all(userId).map(mapFileDistribution)
}

export function getEmployeeFileDistribution(id, userId) {
  const row = db.prepare(`SELECT f.*, u.display_name AS uploaded_by_name, r.downloaded_at, r.created_at AS received_at
    FROM file_distribution_recipients r
    JOIN file_distributions f ON f.id = r.distribution_id
    LEFT JOIN users u ON u.id = f.uploaded_by
    WHERE f.id = ? AND r.user_id = ? AND r.deleted_at IS NULL`).get(id, userId)
  return mapFileDistribution(row)
}

export function markFileDistributionDownloaded(id, userId) {
  db.prepare(`UPDATE file_distribution_recipients SET downloaded_at = COALESCE(downloaded_at, ?)
    WHERE distribution_id = ? AND user_id = ? AND deleted_at IS NULL`).run(now(), id, userId)
}

export function deleteEmployeeFileDistribution(id, userId) {
  const result = db.prepare(`UPDATE file_distribution_recipients SET deleted_at = ?
    WHERE distribution_id = ? AND user_id = ? AND deleted_at IS NULL`).run(now(), id, userId)
  return result.changes > 0
}

export function deleteFileDistributionRecord(id) {
  const distribution = getFileDistributionById(id)
  if (!distribution) return null
  db.prepare('DELETE FROM file_distributions WHERE id = ?').run(id)
  return distribution
}
export function queryAuditLogs({ type = 'all', q = '', action = '', from = '', to = '', limit = 30, offset = 0, maxLimit = 100 } = {}) {
  const normalizedType = ['login', 'operation'].includes(type) ? type : 'all'
  const base = `SELECT 'login' AS type, l.id, l.username AS actor, l.username AS account,
      CASE WHEN l.success = 1 THEN 'LOGIN_SUCCESS' ELSE 'LOGIN_FAILED' END AS action,
      NULL AS target_type, NULL AS target_id, l.reason AS detail, l.ip, l.user_agent, l.created_at, l.success
    FROM login_audits l
    UNION ALL
    SELECT 'operation' AS type, o.id, COALESCE(u.display_name, '系统') AS actor, COALESCE(u.username, '') AS account,
      o.action, o.target_type, o.target_id, o.detail, NULL AS ip, NULL AS user_agent, o.created_at, NULL AS success
    FROM operation_logs o LEFT JOIN users u ON u.id = o.user_id`
  const conditions = []
  const params = []
  if (normalizedType !== 'all') {
    conditions.push('type = ?')
    params.push(normalizedType)
  }
  if (q) {
    conditions.push(`LOWER(COALESCE(actor, '') || ' ' || COALESCE(account, '') || ' ' || COALESCE(action, '') || ' ' || COALESCE(target_id, '') || ' ' || COALESCE(detail, '') || ' ' || COALESCE(ip, '')) LIKE ?`)
    params.push(`%${String(q).toLowerCase()}%`)
  }
  if (action) {
    conditions.push('action = ?')
    params.push(String(action))
  }
  if (from) {
    conditions.push('date(created_at) >= date(?)')
    params.push(from)
  }
  if (to) {
    conditions.push('date(created_at) <= date(?)')
    params.push(to)
  }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
  const safeLimit = Math.min(Math.max(Number(limit || 30), 1), Math.min(Math.max(Number(maxLimit || 100), 1), 5000))
  const safeOffset = Math.max(Number(offset || 0), 0)
  const total = Number(db.prepare(`SELECT COUNT(*) AS count FROM (${base}) logs${where}`).get(...params).count)
  const rows = db.prepare(`SELECT * FROM (${base}) logs${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, safeLimit, safeOffset)
  const statsRow = db.prepare(`SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN type = 'login' THEN 1 ELSE 0 END), 0) AS loginTotal,
      COALESCE(SUM(CASE WHEN type = 'login' AND success = 0 THEN 1 ELSE 0 END), 0) AS loginFailed,
      COALESCE(SUM(CASE WHEN type = 'operation' THEN 1 ELSE 0 END), 0) AS operationTotal
    FROM (${base}) logs${where}`).get(...params)
  const stats = {
    total: Number(statsRow.total),
    loginTotal: Number(statsRow.loginTotal),
    loginFailed: Number(statsRow.loginFailed),
    operationTotal: Number(statsRow.operationTotal),
  }
  const items = rows.map((row) => {
    let detail = row.detail
    if (typeof detail === 'string') {
      try { detail = JSON.parse(detail) } catch {}
    }
    return {
      id: row.id,
      type: row.type,
      actor: row.actor,
      account: row.account,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      detail,
      ip: row.ip,
      userAgent: row.user_agent,
      success: row.success === null ? null : Boolean(row.success),
      createdAt: row.created_at,
    }
  })
  return { items, total, limit: safeLimit, offset: safeOffset, stats }
}

export function getDatabaseStats() {
  return {
    databaseFile,
    tenants: db.prepare('SELECT COUNT(*) AS count FROM tenants').get().count,
    users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
    departments: db.prepare('SELECT COUNT(*) AS count FROM departments').get().count,
    devices: db.prepare('SELECT COUNT(*) AS count FROM devices').get().count,
    sessions: db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count,
  }
}
