const normalizePath = (value) => String(value || '').replace(/\\/g, '/')

export function transferDirectionFromEvent(event) {
  const explicit = String(event?.detail?.direction || '').toLowerCase()
  if (explicit === 'download' || explicit === 'upload') return explicit
  const target = normalizePath(event?.target)
  if (/(?:^|\/)(?:downloads|下载)(?:\/|$)/i.test(target)) return 'download'
  return 'local'
}

export function fileNameFromPath(value) {
  const normalized = normalizePath(value)
  return normalized.split('/').filter(Boolean).pop() || String(value || '未知文件')
}
