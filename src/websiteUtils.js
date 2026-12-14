export function toWebsiteUrl(domain) {
  const value = String(domain || '').trim()
  if (!value) return ''
  return /^https?:\/\//i.test(value) ? value : `https://${value}`
}