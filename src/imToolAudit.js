import { stripBrowserSuffix } from './networkSearch.js'

const IM_TOOLS = [
  { tool: '企业微信', pattern: /企业微信|wxwork|wecom/i },
  { tool: '微信', pattern: /微信|weixin|wechat/i },
  { tool: '钉钉', pattern: /钉钉|dingtalk/i },
  { tool: '飞书', pattern: /飞书|\bfeishu\b|\blark\b/i },
  { tool: 'QQ', pattern: /qq\.exe|腾讯qq|(?:^|\s)qq(?:\s|$)/i },
  { tool: 'Microsoft Teams', pattern: /microsoft teams|\bteams\b|ms-teams|teams\.exe/i },
  { tool: 'Slack', pattern: /\bslack\b|slack\.exe/i },
  { tool: 'Telegram', pattern: /\btelegram\b|telegram\.exe/i },
  { tool: 'Discord', pattern: /\bdiscord\b|discord\.exe/i },
  { tool: 'WhatsApp', pattern: /whatsapp|whatsapp\.exe/i },
]

const BROWSER_PATTERN = /chrome|edge|firefox|brave|360se|sogouexplorer/i
const TOOL_SUFFIXES = [/\s*[-_|–—]\s*钉钉\s*$/i, /\s*[-_|–—]\s*(?:飞书|Feishu|Lark)\s*$/i]

export function imToolInfoFromEvent(title, appName = '', processName = '') {
  const rawTitle = String(title || '')
  const app = String(appName || '')
  const process = String(processName || '')
  const haystack = `${app} ${process} ${rawTitle}`
  const matched = IM_TOOLS.find((candidate) => candidate.pattern.test(haystack))
  if (!matched) return { isIM: false, tool: '', kind: '', conversationTitle: stripBrowserSuffix(rawTitle) }
  let conversationTitle = stripBrowserSuffix(rawTitle)
  for (const suffix of TOOL_SUFFIXES) conversationTitle = conversationTitle.replace(suffix, '')
  conversationTitle = conversationTitle.trim() || matched.tool
  const kind = BROWSER_PATTERN.test(`${app} ${process}`) ? '网页聊天' : '桌面客户端'
  return { isIM: true, tool: matched.tool, kind, conversationTitle }
}
