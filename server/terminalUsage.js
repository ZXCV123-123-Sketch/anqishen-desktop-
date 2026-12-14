const WORK_RANGES = [[9 * 60, 12 * 60], [14 * 60, 19 * 60]]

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

const availableSecondsForDate = (date, now = Date.now()) => {
  const dayStart = new Date(`${date}T00:00:00+08:00`).getTime()
  const dayOfWeek = new Date(`${date}T12:00:00+08:00`).getDay()
  if (dayOfWeek === 0 || dayOfWeek === 6) return 0
  return WORK_RANGES.reduce((total, [startMinute, endMinute]) => {
    const rangeStart = dayStart + startMinute * 60000
    const rangeEnd = dayStart + endMinute * 60000
    if (now <= rangeStart) return total
    return total + Math.max(0, Math.min(now, rangeEnd) - rangeStart) / 1000
  }, 0)
}

export function analyzeTerminalUsage({ device, employeeName, days, activityByDate }) {
  const now = Date.now()
  let totalActiveSeconds = 0
  let totalAvailableSeconds = 0
  let activeDays = 0
  let lastActivityAt = null
  const daily = []

  activityByDate.forEach((entry) => {
    const dayStart = new Date(`${entry.date}T00:00:00+08:00`).getTime()
    const availableSeconds = availableSecondsForDate(entry.date, now)
    const ranges = WORK_RANGES.map(([startMinute, endMinute]) => [dayStart + startMinute * 60000, dayStart + endMinute * 60000])
    const evidence = []
    ;(entry.heartbeats || []).filter((heartbeat) => heartbeat.active).forEach((heartbeat) => {
      const receivedAt = new Date(heartbeat.receivedAt).getTime()
      ranges.forEach(([rangeStart, rangeEnd]) => {
        const interval = overlapInterval(receivedAt, receivedAt + 90000, rangeStart, rangeEnd)
        if (interval) evidence.push(interval)
      })
    })
    ;(entry.activities || []).filter((activity) => activity.active !== 0).forEach((activity) => {
      const start = new Date(activity.startedAt).getTime()
      const end = new Date(activity.endedAt).getTime()
      ranges.forEach(([rangeStart, rangeEnd]) => {
        const interval = overlapInterval(start, end, rangeStart, rangeEnd)
        if (interval) evidence.push(interval)
      })
      if (ranges.some(([rangeStart, rangeEnd]) => overlapInterval(start, end, rangeStart, rangeEnd))) {
        if (!lastActivityAt || end > new Date(lastActivityAt).getTime()) lastActivityAt = new Date(end).toISOString()
      }
    })
    const activeSeconds = Math.round(mergeIntervals(evidence).reduce((sum, interval) => sum + (interval.endAt - interval.startAt) / 1000, 0))
    if (activeSeconds > 0) activeDays += 1
    totalActiveSeconds += activeSeconds
    totalAvailableSeconds += availableSeconds
    daily.push({
      date: entry.date,
      activeSeconds,
      availableSeconds: Math.round(availableSeconds),
      usageRate: availableSeconds ? Math.round((activeSeconds / availableSeconds) * 100) : 0,
    })
  })

  const usageRate = totalAvailableSeconds ? Math.min(100, Math.round((totalActiveSeconds / totalAvailableSeconds) * 100)) : 0
  const usageLevel = !totalAvailableSeconds ? 'no-schedule' : usageRate >= 75 ? 'high' : usageRate >= 40 ? 'normal' : usageRate > 0 ? 'low' : 'unused'
  return {
    id: device.id,
    deviceName: device.name,
    employeeName: employeeName || null,
    usageRate,
    usageLevel,
    activeSeconds: totalActiveSeconds,
    availableSeconds: Math.round(totalAvailableSeconds),
    activeDays,
    lastActivityAt,
    daily,
    days,
  }
}
