const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

const parseClockMinutes = (value, fallback) => {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return fallback
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return fallback
  return hours * 60 + minutes
}

const formatClock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const overlapSeconds = (start, end, rangeStart, rangeEnd) => Math.max(0, (Math.min(end, rangeEnd) - Math.max(start, rangeStart)) / 1000)

const mergeIntervals = (intervals) => {
  const sorted = intervals.map((interval) => ({
    startAt: new Date(interval.startAt).getTime(),
    endAt: new Date(interval.endAt).getTime(),
  })).sort((left, right) => left.startAt - right.startAt)
  const merged = []
  sorted.forEach((interval) => {
    const previous = merged[merged.length - 1]
    if (!previous || interval.startAt > previous.endAt + 5 * 60 * 1000) merged.push(interval)
    else previous.endAt = Math.max(previous.endAt, interval.endAt)
  })
  return merged.map((interval) => ({ startAt: new Date(interval.startAt).toISOString(), endAt: new Date(interval.endAt).toISOString() }))
}

export function analyzeOvertime({ device, employeeName, days, activityByDate, morningStart, morningEnd, afternoonStart, afternoonEnd }) {
  let morningStartMinutes = parseClockMinutes(morningStart, 9 * 60)
  let morningEndMinutes = parseClockMinutes(morningEnd, 12 * 60)
  let afternoonStartMinutes = parseClockMinutes(afternoonStart, 14 * 60)
  let afternoonEndMinutes = parseClockMinutes(afternoonEnd, 19 * 60)
  if (!(morningStartMinutes < morningEndMinutes && morningEndMinutes <= afternoonStartMinutes && afternoonStartMinutes < afternoonEndMinutes)) {
    morningStartMinutes = 9 * 60
    morningEndMinutes = 12 * 60
    afternoonStartMinutes = 14 * 60
    afternoonEndMinutes = 19 * 60
  }
  let normalSeconds = 0
  let latestEndedAt = null
  const dailyIntervals = new Map()

  activityByDate.forEach((entry) => {
    const dayStart = new Date(`${entry.date}T00:00:00+08:00`).getTime()
    const dayEnd = dayStart + 86400000
    const dayOfWeek = new Date(`${entry.date}T12:00:00+08:00`).getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
    const morningStartAt = dayStart + morningStartMinutes * 60000
    const morningEndAt = dayStart + morningEndMinutes * 60000
    const afternoonStartAt = dayStart + afternoonStartMinutes * 60000
    const afternoonEndAt = dayStart + afternoonEndMinutes * 60000
    const normalRanges = [[morningStartAt, morningEndAt], [afternoonStartAt, afternoonEndAt]]
    const overtimeRanges = isWeekend ? [[dayStart, dayEnd]] : [[dayStart, morningStartAt], [afternoonEndAt, dayEnd]]
    ;(entry.activities || []).filter((activity) => activity.active !== 0).forEach((activity) => {
      const start = Math.max(dayStart, new Date(activity.startedAt).getTime())
      const end = Math.min(dayEnd, new Date(activity.endedAt).getTime())
      if (end <= start) return
      normalSeconds += normalRanges.reduce((total, range) => total + overlapSeconds(start, end, range[0], range[1]), 0)
      overtimeRanges.forEach((range) => {
        const overlapStart = Math.max(start, range[0])
        const overlapEnd = Math.min(end, range[1])
        if (overlapEnd <= overlapStart) return
        const list = dailyIntervals.get(entry.date) || []
        list.push({ startAt: new Date(overlapStart).toISOString(), endAt: new Date(overlapEnd).toISOString() })
        dailyIntervals.set(entry.date, list)
        if (!latestEndedAt || overlapEnd > new Date(latestEndedAt).getTime()) latestEndedAt = new Date(overlapEnd).toISOString()
      })
    })
  })

  const daily = [...dailyIntervals.entries()].map(([date, intervals]) => {
    const merged = mergeIntervals(intervals)
    return {
      date,
      seconds: Math.round(merged.reduce((total, interval) => total + (new Date(interval.endAt).getTime() - new Date(interval.startAt).getTime()) / 1000, 0)),
      startAt: merged[0].startAt,
      endAt: merged[merged.length - 1].endAt,
      intervals: merged.map((interval) => ({ ...interval, seconds: Math.round((new Date(interval.endAt).getTime() - new Date(interval.startAt).getTime()) / 1000) })),
    }
  }).sort((left, right) => right.date.localeCompare(left.date))
  const overtimeSeconds = daily.reduce((total, day) => total + day.seconds, 0)

  return {
    id: device.id,
    deviceName: device.name,
    employeeName: employeeName || null,
    overtimeSeconds,
    normalSeconds: Math.round(normalSeconds),
    overtimeDays: daily.length,
    latestEndedAt,
    daily,
    days,
    morningStart: formatClock(morningStartMinutes),
    morningEnd: formatClock(morningEndMinutes),
    afternoonStart: formatClock(afternoonStartMinutes),
    afternoonEnd: formatClock(afternoonEndMinutes),
    timezoneOffsetMs: SHANGHAI_OFFSET_MS,
  }
}
