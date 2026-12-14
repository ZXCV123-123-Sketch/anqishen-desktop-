const parseResponse = async (response) => {
  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `请求失败（HTTP ${response.status}）`)
    error.status = response.status
    error.code = payload?.error?.code
    throw error
  }
  return payload
}


export async function fetchLoginCaptcha() {
  const response = await fetch('/api/auth/captcha', { credentials: 'include' })
  const payload = await parseResponse(response)
  return payload.data
}

export async function authenticateAdmin({ username, password, remember = true, captchaId = '', captchaAnswer = '' }) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, remember, captchaId, captchaAnswer }),
  })
  const payload = await parseResponse(response)
  return payload.data
}

export async function readSession() {
  const response = await fetch('/api/auth/me', { credentials: 'include' })
  if (response.status === 401) return null
  const payload = await parseResponse(response)
  return payload.data.passwordChangeRequired ? { ...payload.data.user, passwordChangeRequired: true } : payload.data.user
}

export async function clearSession() {
  const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
  if (!response.ok && response.status !== 401) await parseResponse(response)
}
