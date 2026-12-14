import { Monitor } from 'lucide-react'

function WindowsLogo({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M3 4.9l7.4-1v7.2H3V4.9zm8.5-1.2L21 2.3v8.8h-9.5V3.7zM3 12.3h7.4v7.2L3 18.3v-6zm8.5 0H21v8.8l-9.5-1.4v-7.4z" />
    </svg>
  )
}

function AppleLogo({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M17.05 12.54c.02 3.15 2.77 4.2 2.8 4.22-.02.07-.44 1.5-1.45 2.96-.87 1.27-1.78 2.53-3.2 2.56-1.4.03-1.85-.83-3.45-.83-1.6 0-2.1.8-3.42.86-1.37.05-2.42-1.37-3.3-2.63-1.8-2.6-3.18-7.35-1.33-10.56.92-1.6 2.56-2.61 4.34-2.64 1.35-.03 2.63.91 3.46.91.82 0 2.37-1.13 4-.96.68.03 2.58.27 3.8 2.06-.1.06-2.27 1.33-2.25 4.05zM14.5 4.7c.73-.89 1.22-2.12 1.08-3.35-1.05.04-2.32.7-3.08 1.58-.68.78-1.28 2.04-1.12 3.24 1.18.09 2.38-.6 3.12-1.47z" />
    </svg>
  )
}

export default function OsLogo({ os = '', size = 16, className = '' }) {
  const value = String(os || '')
  if (/mac|darwin|os\s*x/i.test(value)) {
    return <span className={`os-logo os-logo-mac ${className}`} title="macOS"><AppleLogo size={size} /></span>
  }
  if (/windows|win32|win64/i.test(value)) {
    return <span className={`os-logo os-logo-windows ${className}`} title="Windows"><WindowsLogo size={size} /></span>
  }
  return <Monitor className={className} size={size} aria-label="终端设备" />
}
