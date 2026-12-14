import { stripBrowserSuffix } from './networkSearch.js'

const EMAIL_PROVIDERS = [
  { provider: 'Gmail', pattern: /gmail|mail\.google\.com/i },
  { provider: 'Outlook', pattern: /outlook|outlook\.office\.com|outlook\.live\.com|olk\.exe/i },
  { provider: 'QQ邮箱', pattern: /qq邮箱|mail\.qq\.com/i },
  { provider: '网易邮箱', pattern: /网易邮箱|163邮箱|126邮箱|mail\.163\.com|mail\.126\.com/i },
  { provider: '阿里邮箱', pattern: /阿里邮箱|mail\.aliyun\.com|qiye\.aliyun\.com/i },
  { provider: 'Foxmail', pattern: /foxmail/i },
  { provider: 'Thunderbird', pattern: /thunderbird/i },
  { provider: 'Apple Mail', pattern: /apple mail|邮件\.app/i },
]

const CLIENT_PATTERN = /outlook|foxmail|thunderbird|邮箱大师|apple mail|windows 邮件|邮件\.app|olk\.exe/i
const PROVIDER_SUFFIX_PATTERN = /\s*[-_|–—]\s*(?:Gmail|Outlook|QQ邮箱|网易邮箱|163邮箱|126邮箱|阿里邮箱|Foxmail|Thunderbird|邮箱大师|Apple Mail|mail\.google\.com|outlook\.office\.com|outlook\.live\.com|mail\.qq\.com|mail\.163\.com|mail\.126\.com|mail\.aliyun\.com)\s*$/i
const COMPOSE_TITLE_PATTERN = /(?:写邮件|新邮件|新建邮件|撰写|起草|回复|转发|发送邮件|compose|new\s*message|reply|forward)/i

export function isEmailComposeTitle(title) {
  return COMPOSE_TITLE_PATTERN.test(stripBrowserSuffix(title))
}

export function emailInfoFromTitle(title, appName = '') {
  const rawTitle = String(title || '')
  const app = String(appName || '')
  const haystack = `${app} ${rawTitle}`
  let provider = EMAIL_PROVIDERS.find((candidate) => candidate.pattern.test(haystack))?.provider || ''
  if (!provider && /^(?:mail|邮件)$/i.test(app.trim())) provider = app.trim() === '邮件' ? 'Windows 邮件' : 'Apple Mail'
  if (!provider) return { isEmail: false, provider: '', kind: '', subject: stripBrowserSuffix(rawTitle) }

  const normalized = stripBrowserSuffix(rawTitle)
  const subject = normalized.replace(PROVIDER_SUFFIX_PATTERN, '').trim() || provider
  const kind = CLIENT_PATTERN.test(app) || /^(?:mail|邮件)$/i.test(app.trim()) ? '邮件客户端' : '网页邮箱'
  return { isEmail: true, provider, kind, subject }
}
