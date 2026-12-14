const DEFAULT_TIMEOUT_MS = 15000
const PHRASES = [
  ['右键复制消息', 'Copy message from the context menu'],
  ['右键撤回消息', 'Recall message from the context menu'],
  ['右键查找消息', 'Find message from the context menu'],
  ['右键删除消息', 'Delete message from the context menu'],
  ['多选转发一', 'Batch forward message one'],
  ['多选转发二', 'Batch forward message two'],
  ['批量转发', 'Batch forward'],
  ['批量删除', 'Batch delete'],
  ['查找消息', 'Find message'],
  ['复制消息', 'Copy message'],
  ['撤回消息', 'Recall message'],
  ['转发消息', 'Forward message'],
  ['删除消息', 'Delete message'],
  ['翻译消息', 'Translate message'],
  ['右键', 'right-click'],
  ['复制', 'copy'],
  ['撤回', 'recall'],
  ['转发', 'forward'],
  ['删除', 'delete'],
  ['翻译', 'translate'],
  ['查找', 'find'],
  ['批量', 'batch'],
  ['多选', 'multi-select'],
  ['当前', 'current'],
  ['账号', 'account'],
  ['会话', 'conversation'],
  ['附件', 'attachment'],
  ['聊天', 'chat'],
  ['记录', 'record'],
  ['消息已撤回', 'This message was recalled'],
  ['早上好', 'Good morning'],
  ['下午好', 'Good afternoon'],
  ['晚上好', 'Good evening'],
  ['你好', 'Hello'],
  ['收到了', 'Received'],
  ['收到', 'Received'],
  ['谢谢', 'Thank you'],
  ['请稍等', 'Please wait a moment'],
  ['请查收', 'Please check it'],
  ['文件', 'file'],
  ['图片', 'image'],
  ['消息', 'message'],
  ['会议', 'meeting'],
  ['今天', 'today'],
  ['明天', 'tomorrow'],
  ['已完成', 'completed'],
  ['未完成', 'not completed'],
  ['需要', 'need'],
  ['管理员', 'administrator'],
  ['员工', 'employee'],
  ['电脑', 'computer'],
  ['有问题', 'There is a problem'],
  ['没问题', 'No problem'],
]

const phraseFallback = (text, targetLanguage) => {
  let translated = String(text || '')
  if (targetLanguage === 'en') {
    PHRASES.forEach(([source, target]) => { translated = translated.split(source).join(target) })
  } else {
    PHRASES.slice().reverse().forEach(([source, target]) => { translated = translated.split(target).join(source) })
  }
  return translated
}

const fallbackResult = (text, targetLanguage, warning = '') => {
  const translatedText = phraseFallback(text, targetLanguage)
  const unchanged = translatedText === text
  return {
    translatedText,
    engine: 'local',
    targetLanguage,
    notice: warning || (unchanged
      ? '当前未配置 AI 翻译服务，仅完成了基础常用词翻译。请在服务端配置 TRANSLATION_API_URL 和 TRANSLATION_API_KEY 后获得完整翻译。'
      : '当前使用内置基础词典翻译，复杂语句建议配置 AI 翻译服务。'),
  }
}

const extractAiText = (payload, anthropicStyle) => {
  if (anthropicStyle) {
    const blocks = Array.isArray(payload?.content) ? payload.content : []
    return blocks.map((block) => block?.text || '').join('').trim()
  }
  return String(payload?.choices?.[0]?.message?.content || payload?.output_text || '').trim()
}

export async function translateMessageText(text, targetLanguage = 'en') {
  const source = String(text || '').trim()
  if (!source) throw new Error('没有可翻译的消息内容')
  if (source.length > 4000) throw new Error('单条消息不能超过 4000 个字符')
  const language = targetLanguage === 'zh' ? 'zh' : 'en'
  const apiUrl = process.env.TRANSLATION_API_URL || process.env.DEEPSEEK_TRANSLATION_API_URL || ''
  const apiKey = process.env.TRANSLATION_API_KEY || process.env.DEEPSEEK_API_KEY || ''
  if (!apiUrl || !apiKey) return fallbackResult(source, language)

  const anthropicStyle = /anthropic/i.test(apiUrl)
  const model = process.env.TRANSLATION_MODEL || 'deepseek-chat'
  const targetLabel = language === 'en' ? 'English' : 'Simplified Chinese'
  const prompt = `Translate the following workplace chat message into ${targetLabel}. Return only the translation, without explanation, quotation marks, or markdown.\n\n${source}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(Number(process.env.TRANSLATION_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 2000))
  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: anthropicStyle
        ? { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': process.env.TRANSLATION_ANTHROPIC_VERSION || '2023-06-01' }
        : { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(anthropicStyle
        ? { model, max_tokens: 1200, temperature: 0.1, system: 'You are a precise workplace translation engine.', messages: [{ role: 'user', content: prompt }] }
        : { model, temperature: 0.1, messages: [{ role: 'system', content: 'You are a precise workplace translation engine.' }, { role: 'user', content: prompt }] }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(`翻译服务返回 HTTP ${response.status}`)
    const translatedText = extractAiText(payload, anthropicStyle)
    if (!translatedText) throw new Error('翻译服务没有返回有效内容')
    return { translatedText, engine: 'ai', targetLanguage: language, notice: '' }
  } catch (error) {
    const reason = error?.name === 'AbortError' ? '翻译服务请求超时' : error.message || '翻译服务不可用'
    return fallbackResult(source, language, `${reason}，已切换为内置基础翻译。`)
  } finally {
    clearTimeout(timer)
  }
}
