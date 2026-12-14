import { useEffect, useRef, useState } from 'react'
import { Activity, Clock3, LoaderCircle, Maximize2, Monitor, Pause, Play, ShieldAlert, Wifi, WifiOff, X } from 'lucide-react'
import './application-control.css'
import './live-screen.css'

const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
const formatBytes = (value) => {
  const bytes = Number(value || 0)
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function LiveScreenPage({ device = null }) {
  const [snapshot, setSnapshot] = useState({ capturedAt: null, platform: '', format: 'jpeg', width: 0, height: 0, sourceWidth: 0, sourceHeight: 0, imageBase64: '' })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [streaming, setStreaming] = useState(true)
  const [fps, setFPS] = useState(5)
  const [fullscreen, setFullscreen] = useState(false)
  const [latency, setLatency] = useState(0)
  const socketRef = useRef(null)
  const streamingRef = useRef(true)
  const streamIdRef = useRef('')
  const imageBytes = Math.floor((snapshot.imageBase64?.length || 0) * 3 / 4)

  useEffect(() => { streamingRef.current = streaming }, [streaming])

  useEffect(() => {
    if (!device?.id) {
      setStatus('idle')
      return undefined
    }
    let stopped = false
    let reconnectTimer = null
    setSnapshot({ capturedAt: null, platform: '', format: 'jpeg', width: 0, height: 0, sourceWidth: 0, sourceHeight: 0, imageBase64: '' })
    setError('')
    setStatus('connecting')

    const connect = () => {
      if (stopped) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const url = `${protocol}//${window.location.host}/screen-ws?deviceId=${encodeURIComponent(device.id)}&fps=${fps}`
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
        if (message.type === 'screen-stream-paused') {
          setStatus('paused')
          return
        }
        if (message.type === 'screen-stream-error') {
          setError(message.message || '实时屏幕推流失败')
          setStatus('error')
        }
      }
      socket.onerror = () => {
        if (!stopped) setError('实时屏幕连接异常')
      }
      socket.onclose = () => {
        if (stopped) return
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
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'screen-stream-stop' }))
      socket?.close()
    }
  }, [device?.id])

  const startStream = () => {
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) return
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

  const toggleStreaming = () => {
    if (streaming) stopStream()
    else startStream()
  }

  const changeFPS = (value) => {
    const next = Number(value)
    setFPS(next)
    if (streaming) {
      const socket = socketRef.current
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'screen-stream-start', fps: next }))
    }
  }

  const imageSrc = snapshot.imageBase64 ? `data:image/${snapshot.format || 'jpeg'};base64,${snapshot.imageBase64}` : ''
  const statusText = status === 'live' ? '实时共享中' : status === 'connecting' ? '正在连接' : status === 'reconnecting' ? '正在重连' : status === 'paused' ? '已暂停' : status === 'error' ? '连接异常' : '等待连接'

  return (
    <section className="application-control-page live-screen-page">
      <header className="app-control-head">
        <div><span><Monitor size={19} /></span><div><h2>实时屏幕</h2><p>{device ? `${device.employeeName || device.name} · 实时共享员工电脑当前登录会话画面` : '请先在左侧选择员工或终端'}</p></div></div>
        <div>
          <label className="live-screen-auto-refresh"><input type="checkbox" checked={streaming} onChange={toggleStreaming} />实时共享</label>
          <select className="live-screen-interval" aria-label="画面帧率" value={fps} onChange={(event) => changeFPS(event.target.value)}><option value={1}>每秒 1 帧</option><option value={2}>每秒 2 帧</option><option value={3}>每秒 3 帧</option><option value={5}>每秒 5 帧（默认）</option><option value={10}>每秒 10 帧</option><option value={15}>每秒 15 帧（高清）</option></select>
          <button type="button" className="secondary" onClick={toggleStreaming}>{streaming ? <Pause size={14} /> : <Play size={14} />}{streaming ? '暂停' : '继续'}</button>
        </div>
      </header>
      {!device ? <div className="app-control-empty"><Monitor size={25} /><strong>当前没有可用终端</strong><span>请选择已登录 Agent 的员工或终端。</span></div> : (
        <>
          <div className="app-control-stats live-screen-stats">
            <article><span className={status === 'live' ? 'is-green' : status === 'error' ? 'is-red' : 'is-blue'}>{status === 'live' ? <Wifi size={17} /> : status === 'error' ? <WifiOff size={17} /> : <Activity size={17} />}</span><div><small>共享状态</small><b>{statusText}</b></div></article>
            <article><span className="is-green"><Monitor size={17} /></span><div><small>源屏幕分辨率</small><b>{snapshot.sourceWidth && snapshot.sourceHeight ? `${snapshot.sourceWidth} × ${snapshot.sourceHeight}` : '—'}</b></div></article>
            <article><span className="is-cyan"><Monitor size={17} /></span><div><small>传输分辨率</small><b>{snapshot.width && snapshot.height ? `${snapshot.width} × ${snapshot.height}` : '—'}</b></div></article>
            <article><span className="is-cyan"><Maximize2 size={17} /></span><div><small>单帧大小</small><b>{formatBytes(imageBytes)}</b></div></article>
            <article><span className="is-red"><Clock3 size={17} /></span><div><small>画面延迟</small><b>{latency ? `${latency} ms` : '—'}</b></div></article>
            <article><span className="is-blue"><Activity size={17} /></span><div><small>最近画面</small><b title={formatTime(snapshot.capturedAt)}>{snapshot.capturedAt ? new Date(snapshot.capturedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—'}</b></div></article>
          </div>
          <div className="live-screen-warning"><ShieldAlert size={15} /><span>实时屏幕通过 WebSocket 连续推送画面，传输分辨率按屏幕比例自适应，16:9、16:10、21:9、4:3 都会保持同等清晰度，不在数据库中保存每一帧。macOS 首次使用需要在员工电脑授予屏幕录制权限。</span></div>
          <div className="live-screen-stage">
            {status === 'connecting' && !imageSrc ? <div className="live-screen-placeholder"><LoaderCircle size={30} className="login-spinner" /><strong>正在建立实时共享连接...</strong></div> : status === 'error' && !imageSrc ? <div className="live-screen-placeholder is-error"><ShieldAlert size={28} /><strong>{error}</strong><button type="button" onClick={() => { setStreaming(true); startStream() }}>重新连接</button></div> : imageSrc ? (
              <button type="button" className="live-screen-image-button" title="全屏查看" onClick={() => setFullscreen(true)}><img src={imageSrc} alt={`${device.employeeName || device.name} 的实时屏幕`} /><span><Maximize2 size={14} />全屏查看</span></button>
            ) : <div className="live-screen-placeholder"><Monitor size={30} /><strong>{streaming ? '等待实时画面' : '实时共享已暂停'}</strong><span>{streaming ? '正在等待 Agent 推送第一帧画面。' : '点击“继续”恢复实时共享。'}</span></div>}
            {status === 'reconnecting' && imageSrc && <div className="live-screen-updating"><WifiOff size={15} />连接中断，正在重连...</div>}
            {status === 'paused' && imageSrc && <div className="live-screen-updating"><Pause size={15} />实时共享已暂停</div>}
            {status === 'error' && imageSrc && <div className="live-screen-inline-error">{error}<button type="button" onClick={() => { setStreaming(true); startStream() }}>重试</button></div>}
          </div>
          {fullscreen && imageSrc && <div className="live-screen-fullscreen" role="dialog" aria-modal="true"><button type="button" className="live-screen-close" onClick={() => setFullscreen(false)}><X size={20} /></button><img src={imageSrc} alt="实时屏幕全屏" /></div>}
        </>
      )}
    </section>
  )
}
