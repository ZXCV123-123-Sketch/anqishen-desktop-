const parseClockMinutes = (value, fallback) => {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return fallback
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return fallback
  return hours * 60 + minutes
}

const overlapInterval = (start, end, rangeStart, rangeEnd) => {
  const overlapStart = Math.max(start, rangeStart)
  const overlapEnd = Math.min(end, rangeEnd)
  return overlapEnd > overlapStart ? { startAt: overlapStart, endAt: overlapEnd } : null
}

const mergeIntervals = (intervals) => {
  const sorted = intervals.map((interval) => ({ ...interval })).sort((left, right) => left.startAt - right.startAt)
  const merged = []
  sorted.forEach((interval) => {
    const previous = merged[merged.length - 1]
    if (!previous || interval.startAt > previous.endAt + 5 * 60 * 1000) merged.push(interval)
    else previous.endAt = Math.max(previous.endAt, interval.endAt)
  })
  return merged
}

export function analyzeUnshutdown({ device, employeeName, days, activityByDate, nightStart, nightEnd }) {
  const startMinutes = parseClockMinutes(nightStart, 22 * 60)
  const endMinutes = parseClockMinutes(nightEnd, 6 * 60)
  const validStart = Number.isFinite(startMinutes) ? startMinutes : 22 * 60
  const validEnd = Number.isFinite(endMinutes) ? endMinutes : 6 * 60
  const byDate = new Map(activityByDate.map((entry) => [entry.date, entry]))
  const events = []

  activityByDate.slice(0, -1).forEach((entry) => {
    const nextDate = new Date(`${entry.date}T12:00:00+08:00`)
    nextDate.setDate(nextDate.getDate() + 1)
    const nextDateKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`
    const nextEntry = byDate.get(nextDateKey)
    let rangeStart = new Date(`${entry.date}T00:00:00+08:00`).getTime() + validStart * 60000
    let rangeEnd = new Date(`${nextDateKey}T00:00:00+08:00`).getTime() + validEnd * 60000
    if (rangeEnd <= rangeStart) rangeEnd += 86400000
    const evidence = []
    ;[entry, nextEntry].filter(Boolean).forEach((day) => {
      ;(day.heartbeats || []).forEach((heartbeat) => {
        const receivedAt = new Date(heartbeat.receivedAt).getTime()
        const interval = overlapInterval(receivedAt, receivedAt + 90000, rangeStart, rangeEnd)
        if (interval) evidence.push(interval)
      })
      ;(day.activities || []).filter((activity) => activity.active !== 0).forEach((activity) => {
        const interval = overlapInterval(new Date(activity.startedAt).getTime(), new Date(activity.endedAt).getTime(), rangeStart, rangeEnd)
        if (interval) evidence.push(interval)
      })
    })
    const intervals = mergeIntervals(evidence)
    if (intervals.length) {
      events.push({
        date: entry.date,
        startAt: new Date(intervals[0].startAt).toISOString(),
        endAt: new Date(intervals[intervals.length - 1].endAt).toISOString(),
        intervals: intervals.map((interval) => ({ startAt: new Date(interval.startAt).toISOString(), endAt: new Date(interval.endAt).toISOString() })),
      })
    }
  })

  return {
    id: device.id,
    deviceName: device.name,
    employeeName: employeeName || null,
    unshutdownDays: events.length,
    lastDetectedAt: events.length ? events[events.length - 1].endAt : null,
    events: events.sort((left, right) => right.date.localeCompare(left.date)),
    days,
    nightStart: `${String(Math.floor(validStart / 60)).padStart(2, '0')}:${String(validStart % 60).padStart(2, '0')}`,
    nightEnd: `${String(Math.floor(validEnd / 60)).padStart(2, '0')}:${String(validEnd % 60).padStart(2, '0')}`,
  }
}
