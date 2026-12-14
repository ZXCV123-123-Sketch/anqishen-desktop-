const SINGLE_LINE_CONTROL = /[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g
const MULTILINE_CONTROL = /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\ufeff]/g

export function sanitizeText(value, maxLength = 1000, { multiline = false } = {}) {
  const normalized = String(value ?? '').replace(/\r\n?/g, '\n')
  return normalized.replace(multiline ? MULTILINE_CONTROL : SINGLE_LINE_CONTROL, '').trim().slice(0, maxLength)
}