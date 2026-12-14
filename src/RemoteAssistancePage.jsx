import { useEffect, useRef, useState } from 'react'
import { Activity, Clock3, Keyboard, LoaderCircle, Maximize2, Monitor, MousePointer2, Pause, Play, Send, ShieldAlert, Wifi, WifiOff, X } from 'lucide-react'
import './application-control.css'
import './remote-assistance.css'

const emptySnapshot = () => ({ capturedAt: null, platform: '', format: 'jpeg', width: 0, height: 0, sourceWidth: 0, sourceHeight: 0, imageBase64: '' })
const formatBytes = (value) => {
  const bytes = Number(value || 0)
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
const requestID = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
const keyButtons = [
  ['Enter', 'enter'], ['Backspace', 'backspace'], ['Tab', 'tab'], ['Esc', 'escape'],
  ['↑', 'up'], ['↓', 'down'], ['←', 'left'], ['→', 'right'], ['Delete', 'delete'],
]

export default function RemoteAssistancePage({ device = null }) {
  const [snapshot, setSnapshot] = useState(emptySnapshot)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [streaming, setStreaming] = useState(true)
  const [fps, setFPS] = useState(1)
  const [controlStatus, setControlStatus] = useState('idle')
  const [controlNotice, setControlNotice] = useState('')
  const [text, setText] = useState('')
  const [latency, setLatency] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const socketRef = useRef(null)
  const imageRef = useRef(null)
  const streamingRef = useRef(true)
  const streamIdRef = useRef('')
  const imageBytes = Math.floor((snapshot.imageBase64?.length || 0) * 3 / 4)
  const controlEnabled = controlStatus === 'active'

  useEffect(() => { streamingRef.current = streaming }, [streaming])

  useEffect(() => {
    if (!device?.id) {
      setStatus('idle')
      return undefined
    }
    let stopped = false
    let reconnectTimer = null
    setSnapshot(emptySnapshot())
    setError('')
    setControlStatus('idle')
    setControlNotice('')
    setStatus('connecting')

    const connect = () => {
      if (stopped) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const url = `${protocol}//${window.location.host}/remote-assist-ws?deviceId=${encodeURIComponent(device.id)}&fps=${fps}`
      const socket = new WebSocket(url)
      socketRef.current = socket
      setStatus('connecting')
      socket.onopen = () => {
        if (!streamingRef.current) socket.send(JSON.stringify({ type: 'screen-stream-stop' }))
      }
      socket.onmessage = (event) => {
        let message = null
        try { message = JSON.parse(event.data) } catch {}
        if (!message) return
        if (message.type === 'screen-stream-ready') {
          streamIdRef.current = message.streamId || ''
          setStatus(streamingRef.current ? 'live' : 'paused')
          setError('')
          if (message.canControl === false) {
            setControlStatus('disabled')
            setControlNotice('当前账号没有远程控制权限')
          }
          return
        }
        if (message.type === 'screen-frame') {
          if (streamIdRef.current && message.streamId && message.streamId !== streamIdRef.current) return
          setSnapshot({
            capturedAt: message.capturedAt || new Date().toISOString(),
            platform: message.platform || '',
            format: message.format || 'jpeg',
            width: Number(message.width || 0),
            sourceWidth: Number(message.sourceWidth || message.width || 0),
            height: Number(message.height || 0),
            sourceHeight: Number(message.sourceHeight || message.height || 0),
            imageBase64: message.imageBase64 || '',
          })
          const captured = new Date(message.capturedAt || Date.now()).getTime()
          setLatency(Number.isFinite(captured) ? Math.max(0, Date.now() - captured) : 0)
          setStatus('live')
          setError('')
          return
        }
        if (message.type === 'remote-control-enabled') {
          setControlStatus('active')
          setControlNotice('远程控制已开启，请谨慎操作员工电脑')
          return
        }
        if (message.type === 'remote-control-stopped') {
          setControlStatus('idle')
          setControlNotice('远程控制已关闭')
          return
        }
        if (message.type === 'remote-input-result') {
          setControlNotice(message.delivered ? '操作已发送到员工电脑' : '员工 Agent 当前不在线，操作未发送')
          return
        }
        if (message.type === 'remote-control-error') {
          setControlStatus('error')
          setControlNotice(message.message || '远程控制失败')
          return
        }
        if (message.type === 'screen-stream-paused') {
          setStatus('paused')
          return
        }
        if (message.type === 'screen-stream-error') {
          setError(message.message || '远程协助画面推流失败')
          setStatus('error')
        }
      }
      socket.onerror = () => { if (!stopped) setError('远程协助连接异常') }
      socket.onclose = () => {
        if (stopped) return
        setControlStatus('idle')
        setStatus('reconnecting')
        reconnectTimer = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      stopped = true
      if (reconnectTimer) window.clearTimeout(reconnectTimer)
      const socket = socketRef.current
      socketRef.current = null
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'remote-control-stop' }))
        socket.send(JSON.stringify({ type: 'screen-stream-stop' }))
      }
      socket?.close()
    }
  }, [device?.id])

  const startStream = () => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return
    setStreaming(true)
    setStatus('connecting')
    setError('')
    socket.send(JSON.stringify({ type: 'screen-stream-start', fps }))
  }
  const stopStream = () => {
    setStreaming(false)
    setStatus('paused')
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'screen-stream-stop' }))
  }
  const toggleStreaming = () => streaming ? stopStream() : startStream()
  const changeFPS = (value) => {
    const next = Number(value)
    setFPS(next)
    const socket = socketRef.current
    if (streaming && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'screen-stream-start', fps: next }))
  }
  const toggleControl = () => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) {
      setControlNotice('实时画面尚未连接，暂时不能控制')
      return
    }
    if (controlEnabled || controlStatus === 'starting') {
      socket.send(JSON.stringify({ type: 'remote-control-stop' }))
      setControlStatus('idle')
      setControlNotice('正在关闭远程控制')
      return
    }
    setControlStatus('starting')
    setControlNotice('正在申请远程控制...')
    socket.send(JSON.stringify({ type: 'remote-control-start' }))
  }
  const sendInput = (input) => {
    const socket = socketRef.current
    if (!controlEnabled) {
      setControlNotice('请先点击“开始控制”')
      return
    }
    if (socket?.readyState !== WebSocket.OPEN) {
      setControlNotice('连接已断开，暂时不能控制')
      return
    }
    socket.send(JSON.stringify({ type: 'remote-input', requestId: requestID(), input }))
  }
  const normalizedPoint = (event) => {
    const image = imageRef.current
    if (!image) return null
    const bounds = image.getBoundingClientRect()
    const naturalWidth = image.naturalWidth || snapshot.width || 1
    const naturalHeight = image.naturalHeight || snapshot.height || 1
    const scale = Math.min(bounds.width / naturalWidth, bounds.height / naturalHeight)
    const width = naturalWidth * scale
    const height = naturalHeight * scale
    const left = bounds.left + (bounds.width - width) / 2
    const top = bounds.top + (bounds.height - height) / 2
    const x = (event.clientX - left) / width
    const y = (event.clientY - top) / height
    if (x < 0 || x > 1 || y < 0 || y > 1) return null
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
  }
  const handlePointer = (event, button) => {
    const point = normalizedPoint(event)
    if (!point) return
    sendInput({ kind: 'click', ...point, button })
  }
  const sendText = () => {
    const value = text.trim()
    if (!value) return
    sendInput({ kind: 'text', text: value })
    setText('')
  }

  const imageSrc = snapshot.imageBase64 ? `data:image/${snapshot.format || 'jpeg'};base64,${snapshot.imageBase64}` : ''
  const streamText = status === 'live' ? '画面实时中' : status === 'connecting' ? '正在连接' : status === 'reconnecting' ? '正在重连' : status === 'paused' ? '画面已暂停' : status === 'error' ? '连接异常' : '等待连接'
  const controlText = controlStatus === 'active' ? '控制中' : controlStatus === 'starting' ? '正在申请' : controlStatus === 'disabled' ? '无控制权限' : controlStatus === 'error' ? '控制异常' : '未开启'

  return (
    <section className="application-control-page remote-assistance-page">
      <header className="app-control-head">
        <div><span><MousePointer2 size={19} /></span><div><h2>远程协助</h2><p>{device ? `${device.employeeName || device.name} · 查看并控制员工电脑当前登录会话` : '请先在左侧选择员工或终端'}</p></div></div>
        <div>
          <select className="remote-assistance-interval" aria-label="画面帧率" value={fps} onChange={(event) => changeFPS(event.target.value)}><option value={1}>每秒 1 帧</option><option value={2}>每秒 2 帧</option><option value={3}>每秒 3 帧</option></select>
          <button type="button" className="secondary" onClick={toggleStreaming}>{streaming ? <Pause size={14} /> : <Play size={14} />}{streaming ? '暂停画面' : '继续画面'}</button>
          <button type="button" className={`remote-control-toggle ${controlEnabled ? 'is-active' : ''}`} onClick={toggleControl} disabled={controlStatus === 'disabled'}>{controlEnabled ? <WifiOff size={14} /> : <MousePointer2 size={14} />}{controlEnabled ? '结束控制' : '开始控制'}</button>
        </div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats remote-assistance-stats">
            <article><span className={status === 'live' ? 'is-green' : status === 'error' ? 'is-red' : 'is-blue'}>{status === 'live' ? <Wifi size={17} /> : status === 'error' ? <WifiOff size={17} /> : <Activity size={17} />}</span><div><small>协助状态</small><b>{streamText}</b></div></article>
            <article><span className={controlEnabled ? 'is-green' : 'is-blue'}><MousePointer2 size={17} /></span><div><small>控制状态</small><b>{controlText}</b></div></article>
            <article><span className="is-cyan"><Monitor size={17} /></span><div><small>源屏幕分辨率</small><b>{snapshot.sourceWidth && snapshot.sourceHeight ? `${snapshot.sourceWidth} × ${snapshot.sourceHeight}` : '—'}</b></div></article>
            <article><span className="is-cyan"><Maximize2 size={17} /></span><div><small>传输分辨率</small><b>{snapshot.width && snapshot.height ? `${snapshot.width} × ${snapshot.height}` : '—'}</b></div></article>
            <article><span className="is-red"><Clock3 size={17} /></span><div><small>画面延迟 / 单帧</small><b>{latency ? `${latency} ms · ${formatBytes(imageBytes)}` : formatBytes(imageBytes)}</b></div></article>
          </div>
          <div className={`remote-assistance-notice ${controlEnabled ? 'is-active' : ''}`}><ShieldAlert size={15} /><span>{controlNotice || '远程协助会记录控制开始和结束。只有开启控制后，鼠标和键盘操作才会发送到员工电脑。'}</span></div>
          <div className="remote-assistance-layout">
            <div className={`remote-assistance-stage ${controlEnabled ? 'is-controlling' : ''}`}>
              {status === 'connecting' && !imageSrc ? <div className="live-screen-placeholder"><LoaderCircle size={30} className="login-spinner" /><strong>正在建立远程协助连接...</strong></div> : status === 'error' && !imageSrc ? <div className="live-screen-placeholder is-error"><ShieldAlert size={28} /><strong>{error}</strong><button type="button" onClick={startStream}>重新连接</button></div> : imageSrc ? (
                <img ref={imageRef} className="remote-assistance-screen" src={imageSrc} alt={`${device.employeeName || device.name} 的远程协助画面`} onClick={(event) => handlePointer(event, 'left')} onContextMenu={(event) => { event.preventDefault(); handlePointer(event, 'right') }} draggable="false" />
              ) : <div className="live-screen-placeholder"><Monitor size={30} /><strong>{streaming ? '等待画面' : '画面已暂停'}</strong><span>{streaming ? '正在等待 Agent 推送第一帧画面。' : '点击“继续画面”恢复。'}</span></div>}
              {imageSrc && <div className="remote-assistance-overlay">{controlEnabled ? '点击左键操作 · 右键打开菜单' : '当前为只读查看，点击“开始控制”后操作'}</div>}
              {status === 'reconnecting' && imageSrc && <div className="live-screen-updating"><WifiOff size={15} />连接中断，正在重连...</div>}
              {status === 'paused' && imageSrc && <div className="live-screen-updating"><Pause size={15} />画面已暂停</div>}
              {imageSrc && <button type="button" className="remote-assistance-fullscreen-button" onClick={() => setFullscreen(true)}><Maximize2 size={14} />全屏</button>}
            </div>
            <aside className="remote-control-panel">
              <header><Keyboard size={16} /><div><strong>控制面板</strong><small>文本会通过剪贴板粘贴到员工电脑当前窗口</small></div></header>
              <div className="remote-control-keys">{keyButtons.map(([label, key]) => <button key={key} type="button" data-key={key} onClick={() => sendInput({ kind: 'key', key })} disabled={!controlEnabled}>{label}</button>)}</div>
              <div className="remote-text-control"><textarea className="remote-text-input" value={text} onChange={(event) => setText(event.target.value)} placeholder="输入要发送到员工电脑的文字" maxLength={2000} /><button type="button" onClick={sendText} disabled={!controlEnabled || !text.trim()}><Send size={14} />发送文字</button></div>
              <div className="remote-control-tips"><span>使用说明</span><p>1. 先选择员工并等待画面出现。</p><p>2. 点击“开始控制”后，再点击远程画面。</p><p>3. macOS 需要员工授予“辅助功能”和“屏幕录制”权限。</p><p>4. Linux 远程控制需要安装 xdotool。</p></div>
            </aside>
          </div>
          {fullscreen && imageSrc && <div className="live-screen-fullscreen" role="dialog" aria-modal="true"><button type="button" className="live-screen-close" onClick={() => setFullscreen(false)}><X size={20} /></button><img src={imageSrc} alt="远程协助全屏画面" /></div>}
        </>
      )}
    </section>
  )
}
