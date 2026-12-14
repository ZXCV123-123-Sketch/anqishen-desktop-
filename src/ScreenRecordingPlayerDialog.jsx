import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, LoaderCircle, Maximize2, MonitorPlay, Pause, Play, X } from 'lucide-react'
import { fetchScreenRecordingFrames } from './api'

const formatTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'

export default function ScreenRecordingPlayerDialog({ record, onClose }) {
  const [frames, setFrames] = useState([])
  const [current, setCurrent] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(2)
  const [status, setStatus] = useState('loading')
  const [videoMeta, setVideoMeta] = useState({ width: 0, height: 0 })
  const videoRef = useRef(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    if (record.videoUrl) { setStatus('video'); return () => { active = false } }
    setStatus('loading')
    fetchScreenRecordingFrames(record.id).then((data) => {
      if (!active) return
      const items = Array.isArray(data.items) ? data.items : []
      setFrames(items)
      setCurrent(0)
      setStatus('success')
      setPlaying(items.length > 1)
    }).catch((loadError) => { if (active) { setError(loadError.message || '录屏加载失败'); setStatus('error') } })
    return () => { active = false }
  }, [record.id])

  useEffect(() => {
    if (!playing || frames.length < 2) return undefined
    const next = frames[Math.min(current + 1, frames.length - 1)]
    const currentFrame = frames[current]
    const delay = next && currentFrame ? Math.max(120, (new Date(next.capturedAt).getTime() - new Date(currentFrame.capturedAt).getTime()) / speed) : 1000
    const timer = window.setTimeout(() => {
      if (current >= frames.length - 1) setPlaying(false)
      else setCurrent((value) => value + 1)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [current, frames, playing, speed])

  const enterFullscreen = () => { const video = videoRef.current; if (!video) return; if (video.requestFullscreen) video.requestFullscreen(); else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen() }
  const frame = frames[current] || null
  const move = (offset) => { setPlaying(false); setCurrent((value) => Math.min(Math.max(value + offset, 0), Math.max(0, frames.length - 1))) }

  return (
    <div className="screen-recording-player-backdrop" onMouseDown={onClose}>
      <section className="screen-recording-player" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <header><div><span><MonitorPlay size={18} /></span><div><strong>录屏回放</strong><small>{record.videoName || record.displayName || record.employeeName}{videoMeta.width ? ` · 分辨率 ${videoMeta.width} × ${videoMeta.height}` : frame?.width ? ` · 分辨率 ${frame.width} × ${frame.height}` : ''}</small></div></div><div className="screen-recording-player-actions"><button type="button" onClick={enterFullscreen} title="全屏播放"><Maximize2 size={16} /></button><button type="button" onClick={onClose} title="关闭"><X size={17} /></button></div></header>
        {status === 'video' ? <div className="screen-recording-player-video"><video ref={videoRef} src={record.videoUrl} controls autoPlay onLoadedMetadata={(event) => setVideoMeta({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} /></div> : status === 'loading' ? <div className="screen-recording-player-state"><LoaderCircle size={26} className="login-spinner" /><strong>正在加载录屏视频</strong></div> : status === 'error' ? <div className="screen-recording-player-state"><AlertTriangle size={26} /><strong>录屏加载失败</strong><span>{error}</span></div> : frames.length ? <>
          <div className="screen-recording-player-stage"><img src={frame?.url} alt={frame?.displayName || '录屏帧'} /><span>{current + 1} / {frames.length}</span></div>
          <div className="screen-recording-player-progress"><input type="range" min="0" max={Math.max(0, frames.length - 1)} value={current} onChange={(event) => { setPlaying(false); setCurrent(Number(event.target.value)) }} /></div>
          <div className="screen-recording-player-controls"><button type="button" onClick={() => move(-1)} disabled={current <= 0}><ChevronLeft size={16} /></button><button type="button" className="is-main" onClick={() => setPlaying((value) => !value)}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? '暂停' : '播放'}</button><button type="button" onClick={() => move(1)} disabled={current >= frames.length - 1}><ChevronRight size={16} /></button><select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="0.5">0.5 倍速</option><option value="1">1 倍速</option><option value="2">2 倍速</option><option value="4">4 倍速</option></select></div>
          <div className="screen-recording-player-meta"><span>员工：{record.employeeName}</span><span>录制开始：{formatTime(record.startedAt)}</span><span>当前帧：{formatTime(frame?.capturedAt)}</span><span>帧文件：{frame?.displayName}</span></div>
          <div className="screen-recording-player-strip">{frames.map((item, index) => <button type="button" key={item.id} className={index === current ? 'is-active' : ''} onClick={() => { setPlaying(false); setCurrent(index) }}><img src={item.url} alt="" /><span>{index + 1}</span></button>)}</div>
        </> : <div className="screen-recording-player-state"><MonitorPlay size={26} /><strong>该任务没有采集到录屏帧</strong></div>}
      </section>
    </div>
  )
}
