import { Download, FileArchive, FileText, Image as ImageIcon, Music, Video } from 'lucide-react'
import './chat-attachment.css'

export const MAX_CHAT_ATTACHMENT_BYTES = 20 * 1024 * 1024
export const formatFileSize = (value) => {
  const bytes = Number(value || 0)
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
export const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || '').split(',').at(-1) || '')
  reader.onerror = () => reject(new Error('读取文件失败'))
  reader.readAsDataURL(file)
})

export default function ChatAttachmentContent({ message, downloadUrl }) {
  const attachment = message?.attachment
  if (!attachment) return null
  const mime = String(attachment.mimeType || '')
  const isImage = mime.startsWith('image/')
  const isVideo = mime.startsWith('video/')
  const isAudio = mime.startsWith('audio/')
  const isArchive = /zip|rar|7z|tar|gzip|compressed/i.test(mime) || /\.(zip|rar|7z|tar|gz)$/i.test(attachment.name || '')
  const Icon = isArchive ? FileArchive : isVideo ? Video : isAudio ? Music : isImage ? ImageIcon : FileText
  return (
    <div className="chat-attachment">
      {isImage ? <a href={downloadUrl} target="_blank" rel="noreferrer"><img src={downloadUrl} alt={attachment.name} /></a> : null}
      {isVideo ? <video src={downloadUrl} controls preload="metadata" /> : null}
      {isAudio ? <audio src={downloadUrl} controls preload="metadata" /> : null}
      {!isImage && !isVideo && !isAudio ? <div className="chat-attachment-file"><span><Icon size={18} /></span><div><b>{attachment.name}</b><small>{formatFileSize(attachment.size)}</small></div><a href={downloadUrl} download={attachment.name}><Download size={14} />下载</a></div> : <div className="chat-attachment-caption"><span><Icon size={13} />{attachment.name}</span><small>{formatFileSize(attachment.size)}</small><a href={downloadUrl} download={attachment.name}><Download size={12} /></a></div>}
    </div>
  )
}
