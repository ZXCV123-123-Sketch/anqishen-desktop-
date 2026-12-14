import { stripBrowserSuffix } from './networkSearch.js'

const AI_TOOLS = [
  { tool: 'ChatGPT', pattern: /chatgpt|chat\.openai\.com|openai\.com/i },
  { tool: 'Claude', pattern: /claude(?:\.ai)?|anthropic/i },
  { tool: 'Gemini', pattern: /gemini|bard\.google/i },
  { tool: 'DeepSeek', pattern: /deepseek/i },
  { tool: '豆包', pattern: /豆包|doubao\.com/i },
  { tool: '通义千问', pattern: /通义千问|千问|qianwen|tongyi\.aliyun|百炼|bailian|大模型服务平台|model studio/i },
  { tool: 'Kimi', pattern: /kimi\.com|moonshot|\bkimi\b/i },
  { tool: '文心一言', pattern: /文心一言|yiyan\.baidu/i },
  { tool: '腾讯元宝', pattern: /腾讯元宝|元宝网页版|元宝\s*[-—–]\s*腾讯|腾讯旗下全能AI助手|yuanbao\.tencent|yuanbao/i },
  { tool: 'Mimo', pattern: /mimo\.(?:com|ai)|\bmimo\b/i },
  { tool: 'Microsoft Copilot', pattern: /microsoft copilot|copilot\.microsoft/i },
  { tool: 'Perplexity', pattern: /perplexity/i },
  { tool: 'Poe', pattern: /poe\.com|\bpoe\b/i },
  { tool: '智谱清言', pattern: /智谱清言|chatglm|zhipu/i },
  { tool: '讯飞星火', pattern: /讯飞星火|sparkdesk|xfyun/i },
  { tool: 'Cursor', pattern: /\bcursor\b/i },
]

const BROWSER_PATTERN = /chrome|edge|firefox|brave|360se|sogouexplorer/i

export function aiToolInfoFromEvent(title, appName = '', processName = '') {
  const rawTitle = String(title || '')
  const app = String(appName || '')
  const process = String(processName || '')
  const haystack = `${app} ${process} ${rawTitle}`
  const matched = AI_TOOLS.find((candidate) => candidate.pattern.test(haystack))
  if (!matched) return { isAI: false, tool: '', kind: '', activityTitle: stripBrowserSuffix(rawTitle) }
  const kind = BROWSER_PATTERN.test(`${app} ${process}`) ? '网页 AI' : '桌面 AI'
  return { isAI: true, tool: matched.tool, kind, activityTitle: stripBrowserSuffix(rawTitle) || matched.tool }
}
