import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Building2, Check, CheckCircle2, Copy, Download, FileSpreadsheet, FileText, Fingerprint, LoaderCircle, Monitor, MoveRight, Pencil, Terminal, Trash2, Upload, X } from 'lucide-react'
import { createAgentEnrollment } from './api'
import { parseOrganizationCsv } from './csvUtils'
import { downloadCsv } from './exportUtils'

const copyTextToClipboard = async (text) => {
  const value = String(text || '')
  if (!value) return false
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {}
  try {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.left = '-9999px'
    textarea.style.top = '0'
    document.body.appendChild(textarea)
    textarea.select()
    textarea.setSelectionRange(0, value.length)
    const copied = document.execCommand('copy')
    textarea.remove()
    return copied
  } catch {
    return false
  }
}

export function DialogShell({ title, description, onClose, children, className = '' }) {
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    previousFocusRef.current = document.activeElement
    const focusableSelector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    const getFocusable = () => [...(dialog?.querySelectorAll(focusableSelector) || [])].filter((element) => element.offsetParent !== null)
    const focusTarget = getFocusable()[0] || dialog
    const focusTimer = window.setTimeout(() => focusTarget?.focus(), 0)

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current?.()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = getFocusable()
      if (!focusable.length) {
        event.preventDefault()
        dialog?.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', onKeyDown, true)
      const previous = previousFocusRef.current
      if (previous && previous !== document.body && document.contains(previous)) previous.focus?.()
    }
  }, [])

  return (
    <div className="management-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section ref={dialogRef} tabIndex={-1} className={`management-modal ${className}`.trim()} role="dialog" aria-modal="true" aria-label={title}>
        <header className="management-modal-head">
          <div>
            <strong>{title}</strong>
            <span>{description}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭"><X size={17} /></button>
        </header>
        {children}
      </section>
    </div>
  )
}

export function DepartmentDialog({ departments, defaultParentId, onSubmit, onClose }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [parentId, setParentId] = useState(defaultParentId || 'company')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), parentId })
      onClose()
    } catch (submitError) {
      setError(submitError.message || '创建失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="新增部门" description="部门会写入数据库并刷新组织树" onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>部门名称</span>
          <div className="management-input">
            <Building2 size={15} />
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：研发中心" autoFocus />
          </div>
        </label>
        <label className="management-textarea">
          <span>部门介绍</span>
          <div className="management-input management-textarea-input">
            <FileText size={15} />
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明这个部门或岗位主要负责什么、工作目标和判断重点，例如：负责服务器、网络和终端运维，重点评估在线保障、故障响应和安全操作。" maxLength={2000} rows={4} />
          </div>
        </label>
        <label>
          <span>上级组织</span>
          <select value={parentId} onChange={(event) => setParentId(event.target.value)}>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>{department.kind === 'company' ? department.name : `${'　'.repeat(department.depth || 1)}${department.name}`}</option>
            ))}
          </select>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !name.trim()}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            创建部门
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function DeviceDialog({ departments, defaultDepartmentId, onSubmit, onClose }) {
  const [form, setForm] = useState({
    name: '',
    ip: '',
    departmentId: defaultDepartmentId && defaultDepartmentId !== 'company' ? defaultDepartmentId : (departments.find((item) => item.kind === 'department')?.id || ''),
    kind: 'employee',
    online: true,
  })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(form)
      onClose()
    } catch (submitError) {
      setError(submitError.message || '创建失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="新增终端" description="创建一台终端设备并归入指定部门" onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>客户端名称</span>
          <div className="management-input">
            <Monitor size={15} />
            <input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：设计部-张三" autoFocus />
          </div>
        </label>
        <div className="management-form-grid">
          <label>
            <span>所属部门</span>
            <select value={form.departmentId} onChange={(event) => update('departmentId', event.target.value)}>
              {departments.filter((item) => item.kind === 'department').map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>终端类型</span>
            <select value={form.kind} onChange={(event) => update('kind', event.target.value)}>
              <option value="employee">员工终端</option>
              <option value="device">设备终端</option>
            </select>
          </label>
        </div>
        <label>
          <span>本地 IP 地址</span>
          <div className="management-input">
            <input value={form.ip} onChange={(event) => update('ip', event.target.value)} placeholder="例如：192.168.1.20" />
          </div>
        </label>
        <label className="management-checkbox">
          <input type="checkbox" checked={form.online} onChange={(event) => update('online', event.target.checked)} />
          <span>创建后标记为在线</span>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !form.name.trim() || !form.departmentId}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            创建终端
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function AgentEnrollDialog({ department, onClose }) {
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [tokenCopied, setTokenCopied] = useState(false)
  const [copyError, setCopyError] = useState('')

  const enrollmentRequest = useRef(null)
  const enrollmentDepartment = useRef(null)

  useEffect(() => {
    let active = true
    setStatus('loading')
    if (enrollmentDepartment.current !== department.id) {
      enrollmentDepartment.current = department.id
      enrollmentRequest.current = createAgentEnrollment({ departmentId: department.id, expiresInMinutes: 60 })
    }
    enrollmentRequest.current
      .then((result) => {
        if (!active) return
        setData(result)
        setStatus('success')
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError.message || '生成接入令牌失败')
        setStatus('error')
      })
    return () => { active = false }
  }, [department.id])

  const agentExe = 'E:\\kjzs\\kjzs-admin-console\\agent-go\\anqishen-agent.exe'
  const agentDataDir = 'C:\\ProgramData\\AnQiShenAgent'
  const command = data
    ? `"${agentExe}" --server ${data.serverUrl} --enroll ${data.enrollmentToken} --data-dir "${agentDataDir}"`
    : ''

  const copyCommand = async () => {
    if (!command) return
    setCopyError('')
    const copied = await copyTextToClipboard(command)
    if (!copied) return setCopyError('复制失败，请手动选择命令内容后复制')
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const copyToken = async () => {
    if (!data?.enrollmentToken) return
    setCopyError('')
    const copied = await copyTextToClipboard(data.enrollmentToken)
    if (!copied) return setCopyError('复制失败，请手动选择安装码后复制')
    setTokenCopied(true)
    window.setTimeout(() => setTokenCopied(false), 1500)
  }

  const downloadLauncher = () => {
    if (!data) return
    const safeDepartment = department.name.replace(/[\\/:*?"<>|]/g, '-')
    const launcher = [
      '@echo off',
      'chcp 65001 >nul',
      'setlocal',
      `set "SOURCE_EXE=${agentExe}"`,
      'set "INSTALL_DIR=%ProgramFiles%\AnQiShenAgent"',
      'set "AGENT_EXE=%INSTALL_DIR%\anqishen-agent.exe"',
      `set "SERVER=${data.serverUrl}"`,
      `set "TOKEN=${data.enrollmentToken}"`,
      `set "DATA_DIR=${agentDataDir}"`,
      'title AnQiShen Agent Installer',
      'net session >nul 2>&1',
      'if not "%errorlevel%"=="0" (',
      '  echo Requesting administrator permission...',
      '  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
      '  exit /b',
      ')',
      'if not exist "%SOURCE_EXE%" (',
      '  echo [ERROR] anqishen-agent.exe was not found.',
      '  echo Expected project path: E:\kjzs\kjzs-admin-console\agent-go',
      '  pause',
      '  exit /b 1',
      ')',
      'set "SOURCE_IDENTITY=%USERPROFILE%\.anqishen-agent\identity.json"',
      'if exist "%SOURCE_IDENTITY%" if not exist "%DATA_DIR%\identity.json" (',
      '  mkdir "%DATA_DIR%" >nul 2>&1',
      '  copy /Y "%SOURCE_IDENTITY%" "%DATA_DIR%\identity.json" >nul',
      ')',
      'echo Stopping old service...',
      'if exist "%AGENT_EXE%" "%AGENT_EXE%" service stop >nul 2>&1',
      'sc.exe stop AnQiShenAgent >nul 2>&1',
      'timeout /t 3 /nobreak >nul',
      'sc.exe delete AnQiShenAgent >nul 2>&1',
      'taskkill /F /IM anqishen-agent.exe >nul 2>&1',
      'timeout /t 2 /nobreak >nul',
      'echo Copying Agent files...',
      'mkdir "%INSTALL_DIR%" >nul 2>&1',
      'copy /Y "%SOURCE_EXE%" "%AGENT_EXE%" >nul',
      'if errorlevel 1 goto failed',
      'echo Installing AnQiShen Agent service...',
      '"%AGENT_EXE%" service install --server "%SERVER%" --enroll "%TOKEN%" --data-dir "%DATA_DIR%"',
      'if errorlevel 1 goto failed',
      'sc.exe config AnQiShenAgent start= auto >nul',
      'sc.exe failure AnQiShenAgent reset= 86400 actions= restart/5000/restart/10000/restart/30000 >nul',
      'echo Starting service...',
      '"%AGENT_EXE%" service start',
      'if errorlevel 1 goto failed',
      'timeout /t 3 /nobreak >nul',
      'sc query AnQiShenAgent | findstr /I "RUNNING" >nul',
      'if errorlevel 1 goto failed',
      'echo.',
      'echo Installation completed. The Agent is running in the background.',
      'echo Install directory: %INSTALL_DIR%',
      'echo Log file: %DATA_DIR%\agent.log',
      'echo You may close this window.',
      'timeout /t 5 >nul',
      'exit /b 0',
      ':failed',
      'echo.',
      'echo [ERROR] Agent installation or startup failed.',
      'echo Confirm administrator permission, server availability, and generate a new token.',
      'echo If the old service is stuck in START_PENDING, restart Windows and run this script again.',
      'pause',
      'exit /b 1',
    ].join('\r\n')
    const blob = new Blob(['\uFEFF' + launcher], { type: 'application/cmd;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `安装安企神Agent-${safeDepartment}.cmd`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <DialogShell title="接入终端 Agent" description={`为「${department.name}」生成一次性接入命令`} onClose={onClose}>
      <div className="agent-enroll-content">
        {status === 'loading' && (
          <div className="agent-enroll-state">
            <LoaderCircle size={20} className="login-spinner" />
            <span>正在生成一次性接入令牌...</span>
          </div>
        )}
        {status === 'error' && (
          <div className="management-form-error">{error}</div>
        )}
        {status === 'success' && (
          <>
            <div className="agent-enroll-tip">
              <Terminal size={18} />
              <span>下载后双击脚本，允许管理员权限，系统会自动安装并启动后台 Agent。令牌仅可使用一次，60 分钟后过期。</span>
            </div>
            <div className="agent-enroll-steps">
              <div><b>1</b><span>下载一键安装脚本</span></div>
              <div><b>2</b><span>双击并允许管理员权限</span></div>
              <div><b>3</b><span>等待客户端显示在线</span></div>
            </div>
            <div className="agent-enroll-launch">
              <div className="agent-enroll-download-actions">
                <button type="button" className="primary" onClick={downloadLauncher}><Download size={15} />下载一键安装脚本</button>
                <a className="secondary" href="/api/agent-package" download><Download size={15} />下载完整安装包</a>
              </div>
              <span>一键脚本适用于当前电脑；完整安装包可复制到其他 Windows 电脑，解压后运行 install-service.cmd。</span>
              <button type="button" className="agent-token-copy" onClick={copyToken}>{tokenCopied ? <Check size={14} /> : <Copy size={14} />}{tokenCopied ? '令牌已复制' : '复制接入令牌'}</button>
              <input className="agent-token-manual" readOnly value={data.enrollmentToken} onFocus={(event) => event.currentTarget.select()} aria-label="接入令牌，可手动复制" />
              {copyError && <span className="agent-token-copy-error">{copyError}</span>}
            </div>
            <details className="agent-command-advanced">
              <summary>高级：控制台运行命令</summary>
              <pre className="agent-command"><code>{command}</code></pre>
              <button type="button" onClick={copyCommand}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? '已复制' : '复制高级命令'}</button>
            </details>
            <div className="agent-enroll-meta">
              <span>过期时间：{new Date(data.expiresAt).toLocaleString('zh-CN')}</span>
            </div>
          </>
        )}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>关闭</button>
        </div>
      </div>
    </DialogShell>
  )
}

export function DepartmentDescriptionDialog({ department, onSubmit, onClose }) {
  const [description, setDescription] = useState(department?.description || '')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(description.trim())
      onClose()
    } catch (submitError) {
      setError(submitError.message || '保存失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="修改部门/岗位介绍" description={department?.name ? '当前：' + department.name : '用于让模型理解岗位职责'} onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label className="management-textarea">
          <span>部门和岗位介绍</span>
          <div className="management-input management-textarea-input">
            <FileText size={15} />
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明这个部门或岗位主要负责什么、工作目标和判断重点。" maxLength={2000} rows={5} autoFocus />
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading'}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            保存修改
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function EditTextDialog({ title, label, initialValue = '', onSubmit, onClose }) {
  const [value, setValue] = useState(initialValue)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    if (!value.trim()) return
    setStatus('loading')
    setError('')
    try {
      await onSubmit(value.trim())
      onClose()
    } catch (submitError) {
      setError(submitError.message || '保存失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title={title} description="修改后会立即同步到服务端" onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>{label}</span>
          <div className="management-input">
            <Pencil size={15} />
            <input value={value} onChange={(event) => setValue(event.target.value)} autoFocus />
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !value.trim()}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            保存修改
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function ExternalIdentityDialog({ node, onSubmit, onClose }) {
  const [type, setType] = useState(node.externalIdentityType || 'wecom')
  const [identity, setIdentity] = useState(node.externalIdentity || '')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const save = async (event) => {
    event.preventDefault()
    if (!identity.trim()) return
    setStatus('loading')
    setError('')
    try {
      await onSubmit({ type, value: identity.trim() })
      onClose()
    } catch (submitError) {
      setError(submitError.message || '绑定外部身份失败')
      setStatus('idle')
    }
  }

  const unbind = async () => {
    setStatus('loading')
    setError('')
    try {
      await onSubmit({ type: '', value: '' })
      onClose()
    } catch (submitError) {
      setError(submitError.message || '解绑外部身份失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="绑定外部身份" description={`为「${node.name}」关联企业账号`} onClose={onClose}>
      <form className="management-form" onSubmit={save}>
        <label>
          <span>身份来源</span>
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="wecom">企业微信</option>
            <option value="feishu">飞书</option>
            <option value="dingtalk">钉钉</option>
            <option value="custom">自定义身份</option>
          </select>
        </label>
        <label>
          <span>外部身份标识</span>
          <div className="management-input">
            <Fingerprint size={15} />
            <input value={identity} onChange={(event) => setIdentity(event.target.value)} placeholder="账号、User ID 或人员编号" autoFocus />
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          {node.externalIdentity && <button type="button" className="secondary danger-text" onClick={unbind} disabled={status === 'loading'}>解绑</button>}
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !identity.trim()}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            保存绑定
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function MoveNodeDialog({ node, departments, onSubmit, onClose }) {
  const [targetId, setTargetId] = useState(node.parentId || 'company')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const byId = new Map(departments.map((department) => [department.id, department]))
  const isDescendant = (candidate) => {
    let cursor = candidate
    while (cursor?.parentId) {
      if (cursor.parentId === node.id) return true
      cursor = byId.get(cursor.parentId)
    }
    return false
  }
  const options = departments.filter((department) => department.id !== node.id
    && (node.kind === 'department' || department.kind === 'department')
    && (node.kind !== 'department' || !isDescendant(department)))

  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(targetId)
      onClose()
    } catch (submitError) {
      setError(submitError.message || '移动失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title={node.kind === 'department' ? '移动岗位' : '移动员工'} description="选择目标组织位置" onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>目标位置</span>
          <div className="management-input">
            <MoveRight size={15} />
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              {options.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.kind === 'company' ? department.name : `${'　'.repeat(department.depth || 1)}${department.name}`}
                </option>
              ))}
            </select>
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !targetId}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            确认移动
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function ImportOrganizationDialog({ onSubmit, onClose, onImported }) {
  const [rows, setRows] = useState([])
  const [fileName, setFileName] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const loadFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileName(file.name)
    setError('')
    try {
      const parsed = parseOrganizationCsv(await file.text())
      if (!parsed.length) throw new Error('CSV 文件没有可导入的数据')
      setRows(parsed)
    } catch (fileError) {
      setRows([])
      setError(fileError.message || 'CSV 文件解析失败')
    }
  }

  const downloadTemplate = () => {
    downloadCsv('组织架构导入模板.csv', ['部门路径', '客户端名称', 'IP地址', '计算机名', '操作系统'], [
      ['研发中心', '', '', '', ''],
      ['研发中心/前端组', '张三', '192.168.1.10', 'ZHANG-PC', 'Windows 11'],
      ['财务部', '', '', '', ''],
      ['财务部/会计组', '李四', '192.168.1.11', 'LI-PC', 'Windows 10'],
    ])
  }

  const submit = async () => {
    if (!rows.length) return
    setStatus('loading')
    setError('')
    try {
      const summary = await onSubmit(rows)
      setResult(summary)
      setStatus('idle')
      onImported?.(summary)
    } catch (submitError) {
      setError(submitError.message || '组织架构导入失败')
      setStatus('idle')
    }
  }

  if (result) {
    return (
      <DialogShell title="导入完成" description="组织架构与客户端数据已同步到服务端" onClose={onClose}>
        <div className="organization-import-result">
          <div className="organization-import-success"><CheckCircle2 size={30} /></div>
          <strong>已处理 {result.rowCount} 行数据</strong>
          <div className="organization-import-stats">
            <span>新增岗位 <b>{result.departmentsCreated}</b></span>
            <span>复用岗位 <b>{result.departmentsReused}</b></span>
            <span>新增用户 <b>{result.devicesCreated}</b></span>
            <span>跳过重复 <b>{result.devicesSkipped}</b></span>
          </div>
          <button type="button" className="primary" onClick={onClose}>完成</button>
        </div>
      </DialogShell>
    )
  }

  return (
    <DialogShell title="导入组织架构" description="支持岗位层级和客户端数据批量导入" onClose={onClose}>
      <div className="organization-import">
        <div className="organization-import-template">
          <div>
            <strong>第一步：准备 CSV 文件</strong>
            <span>部门路径使用“/”分隔，例如：研发中心/前端组</span>
          </div>
          <button type="button" onClick={downloadTemplate}>下载模板</button>
        </div>
        <label className="organization-import-file">
          <FileSpreadsheet size={23} />
          <span>
            <strong>{fileName || '选择 CSV 文件'}</strong>
            <small>支持 UTF-8 编码，单次最多 2000 行</small>
          </span>
          <Upload size={16} />
          <input type="file" accept=".csv,text/csv" onChange={loadFile} />
        </label>
        {rows.length > 0 && (
          <div className="organization-import-preview">
            <div className="organization-import-preview-head">
              <strong>数据预览</strong>
              <span>共 {rows.length} 行</span>
            </div>
            <div className="organization-import-preview-table">
              <div className="organization-import-preview-row is-head">
                <span>部门路径</span><span>客户端名称</span><span>IP地址</span>
              </div>
              {rows.slice(0, 6).map((row) => (
                <div className="organization-import-preview-row" key={`${row.line}-${row.departmentPath}-${row.clientName}`}>
                  <span title={row.departmentPath}>{row.departmentPath}</span>
                  <span title={row.clientName}>{row.clientName || '—'}</span>
                  <span>{row.ip || '—'}</span>
                </div>
              ))}
            </div>
            {rows.length > 6 && <small>仅展示前 6 行</small>}
          </div>
        )}
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="primary" onClick={submit} disabled={status === 'loading' || !rows.length}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            开始导入
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

export function BulkMoveDialog({ count, departments, onSubmit, onClose }) {
  const targets = departments.filter((department) => department.kind === 'department')
  const [targetId, setTargetId] = useState(targets[0]?.id || '')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setStatus('loading')
    setError('')
    try {
      await onSubmit(targetId)
      onClose()
    } catch (submitError) {
      setError(submitError.message || '批量移动失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="批量移动用户" description={`已选择 ${count} 个用户`} onClose={onClose}>
      <form className="management-form" onSubmit={submit}>
        <label>
          <span>目标岗位</span>
          <div className="management-input">
            <MoveRight size={15} />
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              {targets.map((department) => (
                <option key={department.id} value={department.id}>{`${'　'.repeat(department.depth || 1)}${department.name}`}</option>
              ))}
            </select>
          </div>
        </label>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="submit" className="primary" disabled={status === 'loading' || !targetId}>
            {status === 'loading' && <LoaderCircle size={15} className="login-spinner" />}
            确认移动
          </button>
        </div>
      </form>
    </DialogShell>
  )
}

export function BulkDeleteDialog({ employees, onConfirm, onClose }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const names = employees.map((employee) => employee.clientName || employee.name).filter(Boolean)

  const confirm = async () => {
    setStatus('loading')
    setError('')
    try {
      await onConfirm()
      onClose()
    } catch (deleteError) {
      setError(deleteError.message || '批量删除失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="批量删除用户" description={`已选择 ${employees.length} 个用户`} onClose={onClose}>
      <div className="delete-dialog-content">
        <div className="delete-warning-icon"><AlertTriangle size={24} /></div>
        <strong>确定删除选中的 {employees.length} 个用户吗？</strong>
        <div className="bulk-delete-names">{names.slice(0, 6).map((name, index) => <span key={`${name}-${index}`}>{name}</span>)}</div>
        {names.length > 6 && <p>以及另外 {names.length - 6} 个用户。删除后不可撤销。</p>}
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="danger" onClick={confirm} disabled={status === 'loading'}>
            {status === 'loading' ? <LoaderCircle size={15} className="login-spinner" /> : <Trash2 size={15} />}
            确认批量删除
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

export function DeleteEmployeeDialog({ employee, onConfirm, onClose }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const confirm = async () => {
    setStatus('loading')
    setError('')
    try {
      await onConfirm(employee)
      onClose()
    } catch (deleteError) {
      setError(deleteError.message || '删除用户失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="删除用户" description="此操作会永久删除当前用户" onClose={onClose}>
      <div className="delete-dialog-content">
        <div className="delete-warning-icon"><AlertTriangle size={24} /></div>
        <strong>确定删除用户「{employee.name}」吗？</strong>
        <p>删除后，该用户的客户端、设备信息及相关 Agent 采集数据将从组织树中移除，此操作不可撤销。</p>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="danger" onClick={confirm} disabled={status === 'loading'}>
            {status === 'loading' ? <LoaderCircle size={15} className="login-spinner" /> : <Trash2 size={15} />}
            确认删除
          </button>
        </div>
      </div>
    </DialogShell>
  )
}

export function DeleteDepartmentDialog({ department, onConfirm, onClose }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const confirm = async () => {
    setStatus('loading')
    setError('')
    try {
      await onConfirm(department)
      onClose()
    } catch (deleteError) {
      setError(deleteError.message || '删除岗位失败')
      setStatus('idle')
    }
  }

  return (
    <DialogShell title="删除岗位" description="此操作会删除当前岗位" onClose={onClose}>
      <div className="delete-dialog-content">
        <div className="delete-warning-icon"><AlertTriangle size={24} /></div>
        <strong>确定删除「{department.name}」吗？</strong>
        <p>删除后，当前岗位内的员工将自动移动到“未分组”，下级岗位也会移动到“未分组”。</p>
        {error && <div className="management-form-error">{error}</div>}
        <div className="management-form-actions">
          <button type="button" className="secondary" onClick={onClose}>取消</button>
          <button type="button" className="danger" onClick={confirm} disabled={status === 'loading'}>
            {status === 'loading' ? <LoaderCircle size={15} className="login-spinner" /> : <Trash2 size={15} />}
            确认删除
          </button>
        </div>
      </div>
    </DialogShell>
  )
}
