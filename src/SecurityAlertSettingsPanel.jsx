import { useEffect, useState } from 'react'
import { Bot, CheckCircle2, Database, LoaderCircle, RefreshCw, Save, Settings2, ShieldAlert } from 'lucide-react'
import { fetchModelAnalysisModels, fetchModelAnalysisStatus, fetchSecurityAlertConfig, updateModelAnalysisModel, updateSecurityAlertConfig } from './api'

const SOURCE_OPTIONS = [
  { id: 'activity', label: '应用活动元数据', description: '应用名称、窗口标题元数据、分类和时间' },
  { id: 'file', label: '文件审计', description: '文件操作、文件名和操作类型' },
  { id: 'usb', label: 'U盘操作', description: 'U盘文件操作和移动存储事件' },
  { id: 'print', label: '打印记录', description: '打印任务和文档元数据' },
  { id: 'website', label: '网站访问', description: '网站和域名审计事件' },
  { id: 'app', label: '应用策略', description: '应用策略和终端事件' },
]

const DEFAULT_CONFIG = { autoScanEnabled: true, scanIntervalMinutes: 1, lookbackHours: 1, modelEnabled: true, sources: SOURCE_OPTIONS.map((item) => item.id) }

export default function SecurityAlertSettingsPanel({ onNotice = () => {}, onError = () => {} }) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [modelStatus, setModelStatus] = useState({ configured: false, model: '', checking: true })
  const [models, setModels] = useState([])
  const [selectedModel, setSelectedModel] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingModel, setSavingModel] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [configData, statusData] = await Promise.all([fetchSecurityAlertConfig(), fetchModelAnalysisStatus()])
      setConfig({ ...DEFAULT_CONFIG, ...configData, sources: Array.isArray(configData.sources) ? configData.sources : DEFAULT_CONFIG.sources })
      setModelStatus({ ...statusData, checking: false })
      setSelectedModel(statusData.model || '')
      if (statusData.configured) {
        const list = await fetchModelAnalysisModels()
        setModels(list.models || [])
        setSelectedModel((current) => current || list.currentModel || '')
      }
    } catch (error) { onError(error.message || '扫描设置加载失败') } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const saveConfig = async () => {
    setSaving(true)
    try {
      const saved = await updateSecurityAlertConfig(config)
      setConfig({ ...DEFAULT_CONFIG, ...saved, sources: Array.isArray(saved.sources) ? saved.sources : DEFAULT_CONFIG.sources })
      onNotice('扫描设置已保存，自动扫描会按新配置执行')
    } catch (error) { onError(error.message || '扫描设置保存失败') } finally { setSaving(false) }
  }

  const saveModel = async () => {
    if (!selectedModel) return onError('请选择模型')
    setSavingModel(true)
    try {
      const status = await updateModelAnalysisModel(selectedModel)
      setModelStatus({ ...status, checking: false })
      onNotice('模型已切换为 ' + status.model)
    } catch (error) { onError(error.message || '模型切换失败') } finally { setSavingModel(false) }
  }

  const toggleSource = (sourceId) => setConfig((current) => ({ ...current, sources: current.sources.includes(sourceId) ? current.sources.filter((id) => id !== sourceId) : [...current.sources, sourceId] }))

  if (loading) return <section className="application-control-card security-alert-card"><div className="security-alert-empty"><LoaderCircle size={26} className="login-spinner" /><strong>正在加载扫描设置</strong></div></section>

  return (
    <div className="security-alert-settings-layout">
      <section className="application-control-card security-alert-card">
        <header><span><Settings2 size={16} /></span><div><strong>自动扫描设置</strong><small>控制扫描频率、时间窗口和数据来源</small></div></header>
        <div className="security-alert-settings-body">
          <label className="security-alert-setting-row"><div><strong>自动扫描</strong><small>开启后服务端会按间隔自动扫描审计元数据</small></div><input type="checkbox" checked={config.autoScanEnabled} onChange={(event) => setConfig({ ...config, autoScanEnabled: event.target.checked })} /></label>
          <label className="security-alert-setting-row"><div><strong>扫描间隔</strong><small>每分钟检查一次是否达到扫描时间</small></div><select value={config.scanIntervalMinutes} onChange={(event) => setConfig({ ...config, scanIntervalMinutes: Number(event.target.value) })}><option value={1}>1 分钟</option><option value={5}>5 分钟</option><option value={15}>15 分钟</option><option value={30}>30 分钟</option><option value={60}>60 分钟</option></select></label>
          <label className="security-alert-setting-row"><div><strong>扫描范围</strong><small>每次扫描向前查看多长时间</small></div><select value={config.lookbackHours} onChange={(event) => setConfig({ ...config, lookbackHours: Number(event.target.value) })}><option value={1}>最近 1 小时</option><option value={6}>最近 6 小时</option><option value={24}>最近 24 小时</option><option value={72}>最近 3 天</option><option value={168}>最近 7 天</option></select></label>
        </div>
      </section>
      <section className="application-control-card security-alert-card">
        <header><span><Database size={16} /></span><div><strong>审计数据来源</strong><small>只扫描下面的元数据来源，不读取原始内容</small></div></header>
        <div className="security-alert-source-grid">{SOURCE_OPTIONS.map((source) => <label className={config.sources.includes(source.id) ? 'is-active' : ''} key={source.id}><input type="checkbox" checked={config.sources.includes(source.id)} onChange={() => toggleSource(source.id)} /><div><strong>{source.label}</strong><small>{source.description}</small></div>{config.sources.includes(source.id) && <CheckCircle2 size={14} />}</label>)}</div>
      </section>
      <section className="application-control-card security-alert-card">
        <header><span><Bot size={16} /></span><div><strong>模型风险评分</strong><small>模型只分析命中后的审计元数据，不分析原文</small></div></header>
        <div className="security-alert-settings-body">
          <label className="security-alert-setting-row"><div><strong>启用模型评分</strong><small>关闭后只使用关键字规则权重评分</small></div><input type="checkbox" checked={config.modelEnabled} onChange={(event) => setConfig({ ...config, modelEnabled: event.target.checked })} /></label>
          <div className="security-alert-model-config"><div><strong>模型服务状态</strong><small>{modelStatus.configured ? '已配置：' + modelStatus.model : '服务端尚未配置模型'}</small></div><div className="security-alert-model-actions"><select value={selectedModel} onChange={(event) => setSelectedModel(event.target.value)} disabled={!modelStatus.configured}>{models.length ? models.map((model) => <option key={model.id} value={model.id}>{model.id}</option>) : <option value={modelStatus.model || ''}>{modelStatus.model || '暂无可用模型'}</option>}</select><button type="button" className="secondary" onClick={saveModel} disabled={!modelStatus.configured || savingModel}>{savingModel ? <LoaderCircle size={13} className="login-spinner" /> : <RefreshCw size={13} />}切换模型</button></div></div>
        </div>
      </section>
      <footer className="security-alert-settings-footer"><span><ShieldAlert size={13} />本设置只影响元数据扫描和模型评分，不会开启键盘原文、聊天原文或屏幕内容采集。</span><button type="button" className="primary" onClick={saveConfig} disabled={saving}>{saving ? <LoaderCircle size={14} className="login-spinner" /> : <Save size={14} />}保存扫描设置</button></footer>
    </div>
  )
}
