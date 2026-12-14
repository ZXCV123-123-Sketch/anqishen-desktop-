const BROWSER_SUFFIX_PATTERN = /(?:\s*[-_|–—]\s*(?:个人|访客|Guest|Profile\s*\d+))?\s*[-_|–—]\s*(?:Google Chrome|Microsoft Edge|Mozilla Firefox|360安全浏览器|搜狗高速浏览器|Chrome|Edge|Firefox)\s*$/i

const SEARCH_SUFFIX_PATTERNS = [
  { engine: 'Google', pattern: /[\s\-_|–—]+Google\s*(?:搜索|Search)(?:\s*[\-_|–—].*)?$/i },
  { engine: '百度', pattern: /[\s\-_|–—]+百度(?:搜索)?(?:\s*[\-_|–—].*)?$/ },
  { engine: 'Bing', pattern: /[\s\-_|–—]+(?:Bing|必应(?:搜索)?)(?:\s*[\-_|–—].*)?$/i },
  { engine: '搜狗', pattern: /[\s\-_|–—]+搜狗(?:搜索)?(?:\s*[\-_|–—].*)?$/ },
  { engine: '360搜索', pattern: /[\s\-_|–—]+360搜索(?:\s*[\-_|–—].*)?$/ },
]

export function stripBrowserSuffix(title) {
  return String(title || '').replace(BROWSER_SUFFIX_PATTERN, '').trim()
}

export function domainFromTitle(title) {
  return String(title || '').match(/(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::\d+)?(?:\/|\s|$)/i)?.[1]?.toLowerCase() || ''
}

function matchSearchTitle(title) {
  const normalized = stripBrowserSuffix(title)
  for (const candidate of SEARCH_SUFFIX_PATTERNS) {
    const match = normalized.match(candidate.pattern)
    if (match?.index > 0) return { engine: candidate.engine, keyword: normalized.slice(0, match.index).trim(), normalized }
  }
  return null
}

export function isLikelySearchTitle(title) {
  return Boolean(matchSearchTitle(title))
}

export function searchInfoFromTitle(title) {
  const matched = matchSearchTitle(title)
  if (matched) return { engine: matched.engine, keyword: matched.keyword || matched.normalized }
  const normalized = stripBrowserSuffix(title)
  return { engine: '搜索引擎', keyword: normalized || String(title || '') }
}
