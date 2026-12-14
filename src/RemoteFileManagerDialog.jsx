import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeftRight, ArrowUp, Download, File, Folder, HardDrive, LoaderCircle, Monitor, RefreshCw, Upload } from 'lucide-react'
import { createDeviceCommand, fetchDeviceCommands } from './api'
import { DialogShell } from './ManagementDialogs'
import './remote-file-manager.css'

const MAX_FILE_SIZE = 1024 * 1024
const sleep = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))
const formatSize = (bytes) => {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN') : '—'
const parentPath = (value) => {
  const normalized = String(value || '').replace(/\//g, '\\').replace(/\\+$/, '')
  if (/^[A-Za-z]:$/.test(normalized)) return normalized + '\\'
  if (/^[A-Za-z]:\\[^\\]+$/.test(normalized)) return normalized.slice(0, 2) + '\\'
  const index = normalized.lastIndexOf('\\')
  return index > 2 ? normalized.slice(0, index) : normalized
}

export function RemoteFileManagerPanel({ device, onClose, embedded = false }) {
  const [currentPath, setCurrentPath] = useState('C:\\Users\\Public')
  const [roots, setRoots] = useState([])
  const [entries, setEntries] = useState([])
  const [status, setStatus] = useState('loading')
  const [actionStatus, setActionStatus] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const uploadInputRef = useRef(null)
  const initialRequestedRef = useRef(false)

  const waitForCommand = async (commandId) => {
    for (let attempt = 0; attempt < 45; attempt += 1) {
      await sleep(500)
      const commands = await fetchDeviceCommands(device.id, 50)
      const command = commands.find((item) => item.id === commandId)
      if (!command) continue
      if (command.status === 'failed' || command.status === 'expired') {
        throw new Error(command.errorMessage || (command.status === 'expired' ? '指令已过期' : '远程文件操作失败'))
      }
      if (command.status === 'succeeded') return command.result || {}
    }
    throw new Error('远程文件操作超时，请检查客户端是否在线')
  }

  const executeFileCommand = async (type, payload, actionLabel) => {
    setError('')
    setActionStatus(actionLabel)
    try {
      const command = await createDeviceCommand(device.id, type, payload)
      return await waitForCommand(command.id)
    } finally {
      setActionStatus('')
    }
  }

  const loadDirectory = async (path) => {
    setStatus('loading')
    setError('')
    try {
      const result = await executeFileCommand('file-list', { path }, '正在读取目录...')
      setCurrentPath(result.path || path)
      if (Array.isArray(result.roots)) setRoots(result.roots)
      setEntries(result.entries || [])
      if (result.truncated) setNotice('目录内容超过 500 项，当前仅显示前 500 项')
      setStatus('success')
    } catch (loadError) {
      setError(loadError.message || '读取远程目录失败')
      setStatus('error')
    }
  }

  useEffect(() => {
    if (initialRequestedRef.current) return
    initialRequestedRef.current = true
    loadDirectory(currentPath)
  }, [device.id])

  const openDirectory = (entry) => {
    if (!entry.isDirectory) return
    setNotice('')
    loadDirectory(entry.path)
  }

  const downloadFile = async (entry) => {
    setError('')
    setActionStatus(`正在下载 ${entry.name}...`)
    try {
      const result = await executeFileCommand('file-download', { path: entry.path }, `正在下载 ${entry.name}...`)
      const binary = window.atob(result.contentBase64 || '')
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      const url = URL.createObjectURL(new Blob([bytes]))
      const link = document.createElement('a')
      link.href = url
      link.download = result.fileName || entry.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`已下载 ${result.fileName || entry.name}`)
    } catch (downloadError) {
      setError(downloadError.message || '文件下载失败')
    } finally {
      setActionStatus('')
    }
  }

  const uploadFile = async (file) => {
    if (!file) return
    if (file.size > MAX_FILE_SIZE) {
      setError('当前版本仅支持上传 1MB 以内文件')
      return
    }
    setError('')
    setActionStatus(`正在上传 ${file.name}...`)
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(reader.error || new Error('读取本地文件失败'))
        reader.readAsDataURL(file)
      })
      const contentBase64 = dataUrl.split(',')[1] || ''
      await executeFileCommand('file-upload', { path: currentPath, fileName: file.name, contentBase64 }, `正在上传 ${file.name}...`)
      setNotice(`已上传 ${file.name}`)
      await loadDirectory(currentPath)
    } catch (uploadError) {
      setError(uploadError.message || '文件上传失败')
    } finally {
      setActionStatus('')
      if (uploadInputRef.current) uploadInputRef.current.value = ''
    }
  }

  const busy = Boolean(actionStatus)
  const normalizedCurrent = String(currentPath || '').replace(/[\\/]+$/, '').toLowerCase()
  const currentRootPath = roots.find((root) => {
    const normalizedRoot = String(root.path || '').replace(/[\\/]+$/, '').toLowerCase()
    return normalizedCurrent === normalizedRoot || normalizedCurrent.startsWith(normalizedRoot + '\\') || normalizedCurrent.startsWith(normalizedRoot + '/')
  })?.path || ''

  return (
    <div className={`remote-file-manager${embedded ? ' is-embedded' : ''}`}>
        <div className="remote-file-context">
          <div className="remote-file-endpoint">
            <span><Monitor size={18} /></span>
            <div><small>操作来源</small><strong>管理端电脑</strong><em>当前管理员</em></div>
          </div>
          <ArrowLeftRight size={20} className="remote-file-direction-icon" />
          <div className="remote-file-endpoint is-target">
            <span><Monitor size={18} /></span>
            <div><small>目标员工电脑</small><strong>{device.employeeName || device.name}</strong><em>{device.name} · {device.departmentName || '未分组'} · {device.ip || 'IP 暂未采集'}</em></div>
          </div>
        </div>

        <div className="remote-file-toolbar">
          <button type="button" title="上一级" disabled={busy} onClick={() => loadDirectory(parentPath(currentPath))}><ArrowUp size={15} /></button>
          <button type="button" title="刷新" disabled={busy} onClick={() => loadDirectory(currentPath)}><RefreshCw size={15} /></button>
          {roots.length > 0 && <select className="remote-file-root-select" aria-label="选择磁盘" value={currentRootPath} disabled={busy} onChange={(event) => loadDirectory(event.target.value)}><option value="">选择磁盘</option>{roots.map((root) => <option key={root.path} value={root.path}>{root.name}</option>)}</select>}
          <div className="remote-file-path"><HardDrive size={15} /><small>员工电脑路径</small><span>{currentPath}</span></div>
          <button type="button" className="upload" disabled={busy} onClick={() => uploadInputRef.current?.click()}><Upload size={14} />上传到员工电脑</button>
          <input ref={uploadInputRef} type="file" hidden onChange={(event) => uploadFile(event.target.files?.[0])} />
        </div>

        <div className="remote-file-warning"><AlertTriangle size={14} /><span>上传方向：管理端电脑 → 员工电脑；下载方向：员工电脑 → 管理端电脑。当前单文件上限 1MB。</span></div>
        {notice && <div className="remote-file-notice">{notice}</div>}
        {error && <div className="remote-file-error"><AlertTriangle size={15} /><span>{error}</span><button type="button" onClick={() => loadDirectory(currentPath)}>重试</button></div>}
        {busy && <div className="remote-file-busy"><LoaderCircle size={16} className="login-spinner" />{actionStatus}</div>}

        <div className="remote-file-table">
          <div className="remote-file-head"><span>名称</span><span>修改时间</span><span>大小</span><span>操作</span></div>
          {status === 'loading' && <div className="remote-file-empty"><LoaderCircle size={22} className="login-spinner" />正在加载目录...</div>}
          {status !== 'loading' && entries.map((entry) => (
            <div className={`remote-file-row${entry.isDirectory ? ' is-directory' : ''}`} key={entry.path} onDoubleClick={() => openDirectory(entry)}>
              <span className="remote-file-name">
                {entry.isDirectory ? <Folder size={17} /> : <File size={17} />}
                <button type="button" onClick={() => openDirectory(entry)} disabled={!entry.isDirectory}>{entry.name}</button>
              </span>
              <span>{formatDate(entry.modifiedAt)}</span>
              <span>{entry.isDirectory ? '文件夹' : formatSize(entry.size)}</span>
              <span>{entry.isDirectory ? <button type="button" className="remote-file-action" onClick={() => openDirectory(entry)}>打开</button> : <button type="button" className="remote-file-action" disabled={busy} onClick={() => downloadFile(entry)}><Download size={13} />下载到本机</button>}</span>
            </div>
          ))}
          {status === 'success' && entries.length === 0 && <div className="remote-file-empty"><Folder size={25} /><strong>当前文件夹为空</strong></div>}
        </div>

        {!embedded && <div className="management-form-actions remote-file-actions"><button type="button" className="secondary" onClick={onClose}>关闭</button></div>}
    </div>
  )
}

export default function RemoteFileManagerDialog({ device, onClose }) {
  return (
    <DialogShell className="remote-file-dialog" title="远程文件管理" description={`${device.name} · ${device.ip || 'IP 暂未采集'}`} onClose={onClose}>
      <RemoteFileManagerPanel device={device} onClose={onClose} />
    </DialogShell>
  )
}