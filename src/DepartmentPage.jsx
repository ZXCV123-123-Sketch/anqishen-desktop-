import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Laptop,
  Monitor,
  MoveRight,
  Plus,
  Search,
  Terminal,
  Trash2,
} from 'lucide-react'
import { bulkDeleteTerminals, bulkMoveTerminals, createTerminal, fetchDepartmentClients } from './api'
import { AgentEnrollDialog, BulkDeleteDialog, BulkMoveDialog, DeviceDialog } from './ManagementDialogs'
import OsLogo from './OsLogo'

const hashText = (value) => [...value].reduce((total, char) => total + char.charCodeAt(0), 0)

const makeMac = (employee) => {
  if (employee.id === 'huangying') return 'f0-68-e3-59-59-26'
  const seed = hashText(`${employee.name}${employee.ip}`)
  return Array.from({ length: 6 }, (_, index) => ((seed >> (index % 7)) + index * 21 + 9)
    .toString(16)
    .slice(-2)
    .padStart(2, '0'))
    .join('-')
}

const makeAccessIp = (employee) => {
  if (employee.id === 'huangying') return '120.239.212.45'
  const seed = hashText(`${employee.name}${employee.ip}`)
  return `120.${(seed % 180) + 20}.${(seed >> 3) % 240}.${(seed >> 7) % 240}`
}

const makeClientRow = (employee, departmentName) => {
  const isWindows = employee.id === 'huangying'
  const isDevice = employee.kind === 'device'
  const os = isWindows
    ? 'Windows 11 26H2 Home China Edition 64-bit'
    : isDevice
      ? 'macOS 26.6.2 (arm64)'
      : 'Windows 11 26H2 Professional Edition 64-bit'
  return {
    id: employee.id,
    clientName: employee.name,
    department: departmentName,
    localIp: employee.ip,
    accessIp: makeAccessIp(employee),
    mac: makeMac(employee),
    os,
    version: '5.1.20.2610',
    status: employee.online ? '在线' : '离线',
    online: employee.online,
    device: isDevice,
  }
}

export default function DepartmentPage({ department, departments = [], onOpenEmployee, onDataChanged, dataRevision = 0 }) {
  const [draftKeyword, setDraftKeyword] = useState('')
  const [keyword, setKeyword] = useState('')
  const [showConflicts, setShowConflicts] = useState(false)
  const [selectedRow, setSelectedRow] = useState(null)
  const [sortAsc, setSortAsc] = useState(true)
  const [notice, setNotice] = useState('')
  const [rows, setRows] = useState([])
  const [dataStatus, setDataStatus] = useState('loading')
  const [dataError, setDataError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [deviceDialogOpen, setDeviceDialogOpen] = useState(false)
  const [agentDialogOpen, setAgentDialogOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const noticeTimer = useRef(null)
  const selectAllRef = useRef(null)

  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchDepartmentClients(department.id)
        .then((payload) => setRows(payload.clients))
        .catch(() => {})
    }, 15000)
    return () => window.clearInterval(timer)
  }, [department.id])
  useEffect(() => {
    const controller = new AbortController()
    setSelectedRow(null)
    setSelectedIds(new Set())
    setRows([])
    setDataStatus('loading')
    setDataError('')
    fetchDepartmentClients(department.id, controller.signal)
      .then((payload) => {
        setRows(payload.clients)
        setDataStatus('success')
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setDataError(error.message || '部门客户端加载失败')
        setDataStatus('error')
      })
    return () => controller.abort()
  }, [department.id, reloadKey, dataRevision])

  const showNotice = (message) => {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2200)
  }


  const filteredRows = useMemo(() => {
    const normalized = keyword.trim().toLowerCase()
    const result = rows.filter((row) => {
      if (showConflicts && row.status !== '离线') return false
      if (!normalized) return true
      return Object.values(row).some((value) => String(value).toLowerCase().includes(normalized))
    })
    return result.sort((left, right) => {
      const comparison = left.localIp.localeCompare(right.localIp, 'zh-CN', { numeric: true })
      return sortAsc ? comparison : -comparison
    })
  }, [keyword, rows, showConflicts, sortAsc])

  useEffect(() => {
    const availableIds = new Set(rows.map((row) => row.id))
    setSelectedIds((current) => {
      let changed = false
      const next = new Set()
      current.forEach((id) => {
        if (availableIds.has(id)) next.add(id)
        else changed = true
      })
      return changed ? next : current
    })
  }, [rows])

  const selectedRows = useMemo(() => rows.filter((row) => selectedIds.has(row.id)), [rows, selectedIds])
  const selectedVisibleCount = filteredRows.filter((row) => selectedIds.has(row.id)).length
  const allVisibleSelected = filteredRows.length > 0 && selectedVisibleCount === filteredRows.length
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someVisibleSelected
  }, [someVisibleSelected])

  const toggleRowSelection = (id) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAllVisible = (checked) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      filteredRows.forEach((row) => {
        if (checked) next.add(row.id)
        else next.delete(row.id)
      })
      return next
    })
  }

  const runSearch = () => setKeyword(draftKeyword)

  const exportClients = () => {
    if (!filteredRows.length) {
      showNotice('当前没有可导出的客户端信息')
      return
    }
    const escapeCsv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const headers = ['客户端名', '所在部门', '本地IP地址', '接入IP', 'MAC地址', '操作系统', '客户端版本', '状态']
    const lines = filteredRows.map((row) => [
      row.clientName,
      row.department,
      row.localIp,
      row.accessIp,
      row.mac,
      row.os,
      row.version,
      row.status,
    ].map(escapeCsv).join(','))
    const timestamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
    const filename = `${department.name}-客户端信息-${timestamp}.csv`
    const blob = new Blob(['\uFEFF' + [headers.map(escapeCsv).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    showNotice(`已导出 ${filteredRows.length} 条客户端信息，请查看浏览器下载目录`)
  }

  return (
    <section className="department-page" aria-label={`${department.name} 的基本信息`}>
      <header className="department-page-head">
        <span className="portrait-dot" />
        <span>{department.name} 的基本信息</span>
      </header>

      <div className="department-body">
        {dataStatus === 'error' && (
          <div className="department-data-error">
            <span>{dataError}</span>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)}>重新加载</button>
          </div>
        )}
        <div className="department-hero">
          <div className="department-hero-icon">
            <Building2 size={40} strokeWidth={1.7} />
          </div>
          <div className="department-hero-copy">
            <h2>{department.name}</h2>
            <div className="department-hero-actions">
              <button type="button" onClick={exportClients}>
                <Download size={14} />导出客户端信息
              </button>
              <button type="button" onClick={() => {
                if (department.kind === 'company') {
                  showNotice('请先在左侧选择一个具体部门，再生成 Agent 接入脚本')
                  return
                }
                setAgentDialogOpen(true)
              }}>
                <Terminal size={14} />Agent 接入
              </button>
              <button type="button" onClick={() => setDeviceDialogOpen(true)}>
                <Plus size={14} />新增终端
              </button>
            </div>
          </div>
        </div>

        <div className="department-table-shell">
          {selectedIds.size > 0 && (
            <div className="department-bulk-bar">
              <span>已选择 <b>{selectedIds.size}</b> 个用户</span>
              <span className="department-bulk-actions">
                <button type="button" onClick={() => setBulkMoveOpen(true)}><MoveRight size={13} />批量移动</button>
                <button type="button" className="danger" onClick={() => setBulkDeleteOpen(true)}><Trash2 size={13} />批量删除</button>
                <button type="button" onClick={() => setSelectedIds(new Set())}>取消选择</button>
              </span>
            </div>
          )}
          <div className="department-table-scroll">
            <div className="department-table" role="table" aria-label="客户端列表">
              <div className="department-table-head" role="row">
                <label className="department-select-all" role="columnheader">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(event) => toggleAllVisible(event.target.checked)}
                    aria-label="选择全部用户"
                  />
                </label>
                <span role="columnheader">客户端名</span>
                <span role="columnheader">所在部门</span>
                <button type="button" role="columnheader" onClick={() => setSortAsc((value) => !value)}>
                  本地IP地址 <span className={`sort-arrow ${sortAsc ? 'is-asc' : ''}`}>▲</span>
                </button>
                <span role="columnheader">接入IP</span>
                <span role="columnheader">MAC地址</span>
                <span role="columnheader">操作系统</span>
                <span role="columnheader">客户端版本</span>
                <span role="columnheader">状态</span>
              </div>

              <div className="department-table-body">
                {dataStatus === 'loading' && (
                  <div className="department-loading">
                    {Array.from({ length: 5 }).map((_, index) => <span key={index} />)}
                  </div>
                )}
                {dataStatus === 'success' && filteredRows.map((row) => (
                  <div
                    className={`department-table-row ${selectedRow === row.id ? 'is-selected' : ''}${selectedIds.has(row.id) ? ' is-checked' : ''}`}
                    key={row.id}
                    role="row"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedRow(row.id)
                      onOpenEmployee?.(row.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSelectedRow(row.id)
                        onOpenEmployee?.(row.id)
                      }
                    }}
                  >
                    <label className="department-row-check" role="cell" onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.id)}
                        onChange={() => toggleRowSelection(row.id)}
                        aria-label={`选择用户 ${row.clientName}`}
                      />
                    </label>
                    <span className="department-client-name" role="cell">
                      <OsLogo os={row.os} size={14} />
                      <span className="ellipsis">{row.clientName}</span>
                    </span>
                    <span role="cell">{row.department}</span>
                    <span role="cell">{row.localIp}</span>
                    <span role="cell">{row.accessIp}</span>
                    <span role="cell">{row.mac}</span>
                    <span className="ellipsis" role="cell">{row.os}</span>
                    <span role="cell">{row.version}</span>
                    <span className={row.online ? 'is-online' : 'is-offline'} role="cell">{row.status}</span>
                  </div>
                ))}
                {dataStatus === 'success' && filteredRows.length === 0 && (
                  <div className="department-empty">
                    <Search size={22} />
                    <strong>没有匹配的客户端</strong>
                    <span>调整筛选条件后再试。</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="department-pagination">
            <span>客户端数：{filteredRows.length}，在线数：{filteredRows.filter((row) => row.online).length}</span>
            <span className="department-page-controls">
              <button type="button" title="首页"><ChevronsLeft size={13} /></button>
              <button type="button" title="上一页"><ChevronLeft size={13} /></button>
              <span>1</span>
              <button type="button" title="下一页"><ChevronRight size={13} /></button>
              <button type="button" title="末页"><ChevronsRight size={13} /></button>
            </span>
          </div>
        </div>

        <div className="department-searchbar">
          <div className="department-search">
            <Search size={13} />
            <input
              value={draftKeyword}
              onChange={(event) => setDraftKeyword(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') runSearch() }}
              placeholder="输入关键字，按回车键检索..."
              aria-label="检索客户端"
            />
            <button type="button" onClick={runSearch} aria-label="执行检索"><Search size={14} /></button>
          </div>
          <label className="conflict-checkbox">
            <input
              type="checkbox"
              checked={showConflicts}
              onChange={(event) => setShowConflicts(event.target.checked)}
            />
            <span>显示冲突信息</span>
          </label>
        </div>
      </div>

      {deviceDialogOpen && (
        <DeviceDialog
          departments={departments}
          defaultDepartmentId={department.id}
          onSubmit={async (values) => {
            await createTerminal(values)
            setReloadKey((value) => value + 1)
            onDataChanged?.()
          }}
          onClose={() => setDeviceDialogOpen(false)}
        />
      )}

      {agentDialogOpen && (
        <AgentEnrollDialog department={department} onClose={() => setAgentDialogOpen(false)} />
      )}

      {bulkMoveOpen && (
        <BulkMoveDialog
          count={selectedRows.length}
          departments={departments}
          onSubmit={async (departmentId) => {
            const result = await bulkMoveTerminals(selectedRows.map((row) => row.id), departmentId)
            setSelectedIds(new Set())
            setReloadKey((value) => value + 1)
            onDataChanged?.()
            showNotice(`已移动 ${result.updatedCount} 个用户`)
          }}
          onClose={() => setBulkMoveOpen(false)}
        />
      )}

      {bulkDeleteOpen && (
        <BulkDeleteDialog
          employees={selectedRows}
          onConfirm={async () => {
            const result = await bulkDeleteTerminals(selectedRows.map((row) => row.id))
            setSelectedIds(new Set())
            setReloadKey((value) => value + 1)
            onDataChanged?.()
            showNotice(`已删除 ${result.deletedCount} 个用户`)
          }}
          onClose={() => setBulkDeleteOpen(false)}
        />
      )}

      {notice && <div className="department-toast">{notice}</div>}
    </section>
  )
}










