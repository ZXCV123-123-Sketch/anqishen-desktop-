import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarDays, ChevronDown, CheckCircle2, Circle, Clock3, LoaderCircle, MonitorPlay, RefreshCw, Save, ShieldCheck, Square, Timer, Trash2, Zap } from 'lucide-react'
import { cleanupScreenRecordings, deleteScreenRecording, fetchScreenRecordingConfig, fetchScreenRecordingRecords, fetchScreenRecordingStorage, startManualScreenRecording, stopAllScreenRecordings, updateScreenRecordingConfig } from './api'
import ScreenRecordingPlayerDialog from './ScreenRecordingPlayerDialog'
import { DialogShell } from './ManagementDialogs'
import './screen-recording.css'

const WEEKDAYS = [
  { value: 1, label: '周一' }, { value: 2, label: '周二' }, { value: 3, label: '周三' },
  { value: 4, label: '周四' }, { value: 5, label: '周五' }, { value: 6, label: '周六' }, { value: 7, label: '周日' },
]
const DEFAULT_CONFIG = { enabled: false, mode: 'scheduled', intervalMinutes: 1, durationSeconds: 60, weekdays: [1, 2, 3, 4, 5], timeRanges: [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '19:00' }], frameRate: 15, retentionDays: 7, maxStorageGb: 10 }
const normalizeFormConfig = (value = {}) => ({ ...DEFAULT_CONFIG, ...value, weekdays: Array.isArray(value.weekdays) ? value.weekdays : [], timeRanges: Array.isArray(value.timeRanges) ? value.timeRanges : DEFAULT_CONFIG.timeRanges })
const buildConfigPayload = (config) => ({
  enabled: Boolean(config.enabled),
  mode: config.mode,
  intervalMinutes: Number(config.intervalMinutes),
  durationSeconds: Number(config.durationSeconds),
  weekdays: config.mode === 'auto' ? [] : config.weekdays,
  timeRanges: config.mode === 'auto' ? [] : config.timeRanges,
  frameRate: Number(config.frameRate),
  retentionDays: Number(config.retentionDays),
  maxStorageGb: Number(config.maxStorageGb),
})
const formatBytes = (value) => { const size = Number(value || 0); if (size < 1024) return size + ' B'; if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'; if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB'; return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB' }
const formatDate = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const modeLabel = (mode) => mode === 'auto' ? '自动模式' : mode === 'manual' ? '手动录制' : '定时模式'
const statusLabel = (status) => ({ running: '录制中', completed: '已完成', cancelled: '已停止', failed: '失败' }[status] || status)
const recordingDurationText = (record, now = Date.now()) => {
  const target = Number(record?.durationSeconds || 0)
  if (!record || !target) return ''
  if (record.status !== 'running') {
    if (record.status === 'completed') return '目标 ' + target + ' 秒'
    const actual = record.completedAt ? Math.max(0, Math.round((new Date(record.completedAt).getTime() - new Date(record.startedAt).getTime()) / 1000)) : target
    return '实际 ' + Math.min(target, actual) + ' 秒'
  }
  const elapsed = Math.max(0, Math.floor((now - new Date(record.startedAt).getTime()) / 1000))
  return '已录 ' + Math.min(elapsed, target) + '/' + target + ' 秒'
}

export default function ScreenRecordingPage({ scopeNode = null, devices = [] }) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [playerRecord, setPlayerRecord] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [storage, setStorage] = useState({ count: 0, totalSize: 0 })
  const [cleaning, setCleaning] = useState(false)
  const [manualBusy, setManualBusy] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const pageRef = useRef(null)
  const scrollTopRef = useRef(0)
  const loadedConfigRef = useRef(false)
  const saveTimerRef = useRef(null)
  const lastSavedSignatureRef = useRef('')

  const scope = useMemo(() => {
    if (!scopeNode || scopeNode.kind === 'company') return { label: '全部员工', deviceIds: null, employeeName: null }
    if (scopeNode.kind === 'account') return { label: scopeNode.name, deviceIds: new Set(scopeNode.currentDeviceId ? [scopeNode.currentDeviceId] : []), employeeName: scopeNode.name }
    if (scopeNode.kind === 'department') {
      const deviceIds = new Set(devices.filter((device) => device.departmentId === scopeNode.id).map((device) => device.id))
      return { label: scopeNode.name, deviceIds, employeeName: null }
    }
    return { label: scopeNode.name, deviceIds: new Set([scopeNode.id]), employeeName: scopeNode.employeeName || scopeNode.name }
  }, [scopeNode, devices])
  const filteredRecords = useMemo(() => {
    if (!scope.deviceIds && !scope.employeeName) return records
    return records.filter((record) => (scope.deviceIds?.has(record.deviceId)) || (scope.employeeName && record.employeeName === scope.employeeName))
  }, [records, scope])

  const allRunningRecords = useMemo(() => records.filter((record) => record.status === 'running'), [records])
  const recordingState = allRunningRecords.length ? '正在录制 ' + allRunningRecords.length + ' 个任务' : config.enabled ? '已开启，等待录制' : '录屏已关闭'
  const activeRecord = allRunningRecords[0] || null
  const preserveScroll = () => {
    const container = pageRef.current
    const previousTop = scrollTopRef.current
    if (!container) return
    window.requestAnimationFrame(() => { container.scrollTop = previousTop })
  }
  const refreshRecords = async () => {
    try {
      const recordData = await fetchScreenRecordingRecords(100)
      setRecords((current) => JSON.stringify(current) === JSON.stringify(recordData.items || []) ? current : (Array.isArray(recordData.items) ? recordData.items : []))
      preserveScroll()
    } catch {}
  }

  const runCleanup = async () => {
    setCleaning(true)
    setError('')
    try {
      const result = await cleanupScreenRecordings()
      setStorage({ count: Number(result?.stats?.count || 0), totalSize: Number(result?.stats?.totalSize || 0) })
      setNotice(`已清理 ${Number(result?.deleted || 0)} 条录屏`)
      window.setTimeout(() => setNotice(''), 2400)
      await refreshRecords()
    } catch (cleanupError) {
      setError(cleanupError.message || '清理失败')
    } finally {
      setCleaning(false)
    }
  }

  const removeRecord = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setError('')
    try {
      await deleteScreenRecording(deleteTarget.id)
      setRecords((current) => current.filter((item) => item.id !== deleteTarget.id))
      if (playerRecord?.id === deleteTarget.id) setPlayerRecord(null)
      setNotice('录屏记录和视频文件已删除')
      setDeleteTarget(null)
      window.setTimeout(() => setNotice(''), 2400)
      await refreshRecords()
    } catch (removeError) {
      setError(removeError.message || '删除录屏失败')
    } finally {
      setDeleting(false)
    }
  }

  const loadData = async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const [nextConfig, recordData, storageData] = await Promise.all([fetchScreenRecordingConfig(), fetchScreenRecordingRecords(100), fetchScreenRecordingStorage()])
      const normalizedConfig = normalizeFormConfig(nextConfig)
      lastSavedSignatureRef.current = JSON.stringify(normalizedConfig)
      loadedConfigRef.current = true
      setConfig(normalizedConfig)
      setRecords(Array.isArray(recordData.items) ? recordData.items : [])
      setStorage({ count: Number(storageData?.count || 0), totalSize: Number(storageData?.totalSize || 0) })
      setError('')
    } catch (loadError) {
      setError(loadError.message || '录屏配置加载失败')
    } finally { if (!quiet) setLoading(false) }
  }
  useEffect(() => {
    loadData()
    const timer = window.setInterval(refreshRecords, 5000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!loadedConfigRef.current) return undefined
    const signature = JSON.stringify(config)
    if (signature === lastSavedSignatureRef.current) return undefined
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null
      try {
        const saved = await updateScreenRecordingConfig(buildConfigPayload(config))
        const normalized = normalizeFormConfig(saved)
        lastSavedSignatureRef.current = JSON.stringify(normalized)
        setConfig((current) => JSON.stringify(current) === signature ? normalized : current)
        setNotice('配置已自动保存，在线员工会按新规则执行')
      } catch (saveError) {
        setError(saveError.message || '配置自动保存失败')
      }
    }, 900)
    return () => { if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current) }
  }, [config])
  useEffect(() => {
    if (!allRunningRecords.length) return undefined
    setClock(Date.now())
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [allRunningRecords.length])

  const toggleManualRecording = async () => {
    setManualBusy(true)
    setError('')
    try {
      if (activeRecord) {
        const result = await stopAllScreenRecordings()
        setNotice('已停止全部录制任务，正在生成视频（' + result.stopped + ' 个）')
      } else {
        const result = await startManualScreenRecording({ durationSeconds: Number(config.durationSeconds), frameRate: Number(config.frameRate) })
        setNotice('已开始录制全部已上线员工（' + result.started.length + ' 人）')
      }
      await refreshRecords()
    } catch (manualError) {
      setError(manualError.message || '手动录屏操作失败')
    } finally { setManualBusy(false) }
  }

  const persistEnabled = async (enabled) => {
    const previous = config.enabled
    setConfig((current) => ({ ...current, enabled }))
    setError('')
    try {
      const saved = await updateScreenRecordingConfig(buildConfigPayload({ ...config, enabled }))
      const normalized = normalizeFormConfig(saved)
      lastSavedSignatureRef.current = JSON.stringify(normalized)
      setConfig(normalized)
      setNotice(enabled ? '录屏已开启，员工上线后会按规则录制' : '录屏已关闭，正在录制的任务已停止')
      await loadData(true)
    } catch (saveError) {
      setConfig((current) => ({ ...current, enabled: previous }))
      setError(saveError.message || '录屏开关保存失败')
    }
  }

  const update = (key, value) => setConfig((current) => ({ ...current, [key]: value }))
  const selectMode = (mode) => setConfig((current) => ({ ...current, mode, weekdays: mode === 'scheduled' && !current.weekdays.length ? DEFAULT_CONFIG.weekdays : current.weekdays, timeRanges: mode === 'scheduled' && !current.timeRanges.length ? DEFAULT_CONFIG.timeRanges : current.timeRanges }))
  const toggleWeekday = (day) => setConfig((current) => ({ ...current, weekdays: current.weekdays.includes(day) ? current.weekdays.filter((item) => item !== day) : [...current.weekdays, day].sort((a, b) => a - b) }))
  const updateTimeRange = (index, key, value) => setConfig((current) => ({ ...current, timeRanges: current.timeRanges.map((range, rangeIndex) => rangeIndex === index ? { ...range, [key]: value } : range) }))
  const addTimeRange = () => setConfig((current) => ({ ...current, timeRanges: [...current.timeRanges, { start: '09:00', end: '11:00' }] }))
  const removeTimeRange = (index) => setConfig((current) => ({ ...current, timeRanges: current.timeRanges.filter((_, rangeIndex) => rangeIndex !== index) }))
  const validate = () => {
    if (config.mode === 'scheduled' && !config.weekdays.length) return '定时模式至少选择一天录制日期'
    if (config.mode === 'scheduled' && !config.timeRanges.length) return '定时模式至少设置一个录制时间段'
    for (const range of config.timeRanges) { if (!range.start || !range.end || range.start >= range.end) return '录制时间段的结束时间必须晚于开始时间' }
    if (Number(config.intervalMinutes) < 1 || Number(config.intervalMinutes) > 1440) return '录屏间隔必须在 1 到 1440 分钟之间'
    if (Number(config.durationSeconds) < 1 || Number(config.durationSeconds) > 3600) return '每次录制时长必须在 1 到 3600 秒之间'
    if (Number(config.frameRate) < 1 || Number(config.frameRate) > 60) return '录屏帧率必须在 1 到 60 帧之间'
    return ''
  }
  const save = async () => {
    const validationError = validate()
    if (validationError) { setError(validationError); return }
    setSaving(true)
    setError('')
    try {
      const saved = await updateScreenRecordingConfig(buildConfigPayload(config))
      const normalized = normalizeFormConfig(saved)
      lastSavedSignatureRef.current = JSON.stringify(normalized)
      setConfig(normalized)
      setNotice('录屏配置已保存，在线员工会按新规则执行')
      await loadData()
    } catch (saveError) { setError(saveError.message || '保存失败') } finally { setSaving(false) }
  }

  if (loading) return <section ref={pageRef} onScroll={(event) => { scrollTopRef.current = event.currentTarget.scrollTop }} className="application-control-page screen-recording-page"><div className="app-control-state"><LoaderCircle size={22} className="login-spinner" />正在加载录屏配置...</div></section>

  return (
    <section className="application-control-page screen-recording-page">
      <header className="app-control-head screen-recording-head">
        <div><span><MonitorPlay size={19} /></span><div><h2>员工屏幕录像</h2><p>按定时或自动模式采集员工屏幕帧，任务结果保存在服务端</p></div></div>
        <div className="screen-recording-head-actions"><button type="button" className={`screen-recording-manual-button ${activeRecord ? 'is-stop' : ''}`} onClick={toggleManualRecording} disabled={manualBusy}>{manualBusy ? <LoaderCircle size={14} className="login-spinner" /> : activeRecord ? <Square size={13} /> : <Circle size={13} />}{activeRecord ? '停止录制' : '立即录制'}</button><span className={`screen-recording-live-state ${allRunningRecords.length ? 'is-recording' : config.enabled ? 'is-waiting' : 'is-off'}`}><i />{recordingState}</span><button type="button" className="secondary" onClick={() => loadData()} disabled={loading}><RefreshCw size={14} />刷新</button><button type="button" className="primary" onClick={save} disabled={saving}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}保存配置</button></div>
      </header>
      {notice && <div className="screen-recording-notice is-success"><CheckCircle2 size={14} />{notice}</div>}
      {error && <div className="screen-recording-notice is-error"><AlertTriangle size={14} />{error}</div>}
      <div className="screen-recording-grid">
        <section className="application-control-card screen-recording-config-card">
          <header><span><ShieldCheck size={16} /></span><div><strong>录制配置</strong><small>配置变更后，在线 Agent 会重新获取规则</small></div><label className="screen-recording-switch"><input type="checkbox" checked={config.enabled} onChange={(event) => persistEnabled(event.target.checked)} /><i />{config.enabled ? '已启用' : '已关闭'}</label></header>
          <div className="screen-recording-mode"><button type="button" className={config.mode === 'scheduled' ? 'is-active' : ''} onClick={() => selectMode('scheduled')}><CalendarDays size={16} /><div><strong>定时模式</strong><small>按间隔、时长和星期执行</small></div></button><button type="button" className={config.mode === 'auto' ? 'is-active' : ''} onClick={() => selectMode('auto')}><Zap size={16} /><div><strong>自动模式</strong><small>员工上线后自动开始录屏</small></div></button></div>
          <div className="screen-recording-settings"><label><span><Timer size={13} />录屏间隔（结束后等待）</span><div><input type="number" min="1" max="1440" value={config.intervalMinutes} onChange={(event) => update('intervalMinutes', event.target.value)} /><em>分钟</em></div></label><label><span><Clock3 size={13} />每次录制时长</span><div><input type="number" min="1" max="3600" value={config.durationSeconds} onChange={(event) => update('durationSeconds', event.target.value)} /><em>秒</em></div></label><label><span><MonitorPlay size={13} />帧率</span><div><input type="number" min="1" max="60" value={config.frameRate} onChange={(event) => update('frameRate', event.target.value)} /><em>FPS（最高 60）</em></div></label>{config.mode === 'scheduled' && <label className="screen-recording-weekdays"><span><CalendarDays size={13} />每周录制日期</span><div>{WEEKDAYS.map((day) => <button type="button" key={day.value} className={config.weekdays.includes(day.value) ? 'is-active' : ''} onClick={() => toggleWeekday(day.value)}>{day.label}</button>)}</div></label>}<label><span><Save size={13} />录屏保留天数</span><div><input type="number" min="0" max="365" value={config.retentionDays} onChange={(event) => update('retentionDays', event.target.value)} /><em>天（0 表示不限制）</em></div></label><label><span><Save size={13} />最大存储空间</span><div><input type="number" min="0" max="500" value={config.maxStorageGb} onChange={(event) => update('maxStorageGb', event.target.value)} /><em>GB（0 表示不限制）</em></div></label></div>
          {config.mode === 'scheduled' && <details className="screen-recording-time-ranges-collapsible"><summary><span><Clock3 size={13} /></span><div><strong>具体录制时间段</strong><small>{config.timeRanges.length ? config.timeRanges.map((range) => range.start + '-' + range.end).join('、') : '尚未设置'}</small></div><ChevronDown size={15} /></summary><div className="screen-recording-time-ranges"><div className="screen-recording-time-ranges-head"><span><Clock3 size={13} />具体录制时间段</span><small>可以设置多个，例如上午和下午</small><button type="button" onClick={addTimeRange}>添加时间段</button></div>{config.timeRanges.map((range, index) => <div className="screen-recording-time-range" key={index}><span>第 {index + 1} 段</span><input type="time" value={range.start} onChange={(event) => updateTimeRange(index, 'start', event.target.value)} /><em>至</em><input type="time" value={range.end} onChange={(event) => updateTimeRange(index, 'end', event.target.value)} /><button type="button" onClick={() => removeTimeRange(index)} disabled={config.timeRanges.length <= 1}>删除</button></div>)}</div></details>}
          {config.mode === 'auto' && <div className="screen-recording-auto-tip"><Zap size={18} /><div><strong>自动模式</strong><span>员工登录并上线后立即开始录屏，每段录制结束后等待 {config.intervalMinutes} 分钟再开始下一段，每次录制 {config.durationSeconds} 秒，无需选择日期。</span></div></div>}
          <footer><span>按设定帧率实时采集，传输分辨率按屏幕比例自适应，保持同等清晰度；员工离线、员工退出或关闭录屏时自动停止。</span></footer>
        </section>
      </div>
      <section className="application-control-card screen-recording-records"><header><span><Clock3 size={16} /></span><div><strong>录屏任务记录</strong><small>当前范围：{scope.label}，共 {filteredRecords.length} 条记录</small></div><div className="screen-recording-storage"><span>已存 {formatBytes(storage.totalSize)} · {storage.count} 个视频</span><button type="button" onClick={runCleanup} disabled={cleaning}>{cleaning ? '清理中...' : '立即清理'}</button></div></header><div className="screen-recording-record-head"><span>文件名称</span><span>员工</span><span>模式</span><span>开始时间</span><span>状态</span><span>结束时间</span><span>操作</span></div>{filteredRecords.length ? <div className="screen-recording-record-body">{filteredRecords.map((record) => <div key={record.id}><span title={record.displayName || ''}>{record.displayName || '未命名录屏文件'}</span><span>{record.employeeName}</span><span>{modeLabel(record.mode)}</span><span>{formatDate(record.startedAt)}</span><span className={`is-${record.status}`}>{statusLabel(record.status)}{recordingDurationText(record, clock) ? ' · ' + recordingDurationText(record, clock) : ''}</span><span>{formatDate(record.completedAt)}</span><span className="screen-recording-row-actions"><button type="button" onClick={() => setPlayerRecord(record)} disabled={!record.frameCount}>查看视频</button><button type="button" className="is-delete" onClick={() => setDeleteTarget(record)} disabled={record.status === 'running'} title={record.status === 'running' ? '录制中的任务不能删除' : '删除该录屏视频'}>删除</button></span></div>)}</div> : <div className="screen-recording-empty"><MonitorPlay size={26} /><strong>{records.length ? '当前员工暂无录屏' : '暂无录屏任务'}</strong><span>{records.length ? '该员工还没有录屏记录，切换其他员工可查看对应录像。' : '启用配置后，员工在线时会在这里生成任务记录。'}</span></div>}</section>
          {playerRecord && <ScreenRecordingPlayerDialog record={playerRecord} onClose={() => setPlayerRecord(null)} />}
          {deleteTarget && <DialogShell title="删除录屏" description={`确定删除「${deleteTarget.displayName || '未命名录屏文件'}」吗？`} onClose={() => { if (!deleting) setDeleteTarget(null) }}><div className="screen-recording-delete-dialog"><div className="screen-recording-delete-warning"><Trash2 size={22} /><strong>删除后视频文件将无法恢复</strong><span>员工：{deleteTarget.employeeName} · 开始时间：{formatDate(deleteTarget.startedAt)}</span></div>{error && <div className="screen-recording-delete-error"><AlertTriangle size={13} />{error}</div>}</div><div className="management-form-actions"><button type="button" className="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>取消</button><button type="button" className="danger" onClick={removeRecord} disabled={deleting}>{deleting ? <LoaderCircle size={14} className="login-spinner" /> : <Trash2 size={14} />}{deleting ? '正在删除' : '确认删除'}</button></div></DialogShell>}
</section>
  )
}
