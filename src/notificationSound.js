let audioContext = null

const getAudioContext = () => {
  if (typeof window === 'undefined') return null
  const Context = window.AudioContext || window.webkitAudioContext
  if (!Context) return null
  if (!audioContext) audioContext = new Context()
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {})
  return audioContext
}

export function unlockNotificationSound() {
  getAudioContext()
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', unlockNotificationSound, { once: true, capture: true })
}

const tones = {
  message: [[740, 0.08, 0], [980, 0.1, 0.09]],
  file: [[520, 0.07, 0], [720, 0.08, 0.08], [980, 0.09, 0.16]],
  notification: [[880, 0.1, 0], [660, 0.11, 0.11], [1040, 0.14, 0.22]],
}

export function playNotificationSound(kind = 'message') {
  window.dispatchEvent(new CustomEvent('anqishen:notification-sound', { detail: { kind } }))
  try {
    const context = getAudioContext()
    if (!context) return
    const sequence = tones[kind] || tones.message
    const peakVolume = kind === 'file' ? 0.5 : kind === 'notification' ? 0.58 : 0.44
    const start = context.currentTime
    sequence.forEach(([frequency, duration, delay]) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'triangle'
      oscillator.frequency.setValueAtTime(frequency, start + delay)
      gain.gain.setValueAtTime(0.0001, start + delay)
      gain.gain.exponentialRampToValueAtTime(peakVolume, start + delay + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + delay + duration)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(start + delay)
      oscillator.stop(start + delay + duration + 0.02)
    })
  } catch {}
}
