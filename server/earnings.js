import { db, getActivityData, getDevicePresence, getEmployeeUserById, listRecentDevicesForEmployee } from './database.js'

const WORK_WEEKDAYS = new Set([1, 2, 3, 4, 5])
const WORK_PERIODS = [{ start: 9 * 60, end: 12 * 60 }, { start: 14 * 60, end: 19 * 60 }]
const MONTHLY_WORK_DAYS = 21.75
const DAILY_WORK_HOURS = 8
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const shanghaiParts = (value = new Date()) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return { dateKey: values.year + '-' + values.month + '-' + values.day, weekday: WEEKDAY_INDEX[values.weekday], minutes: Number(values.hour) * 60 + Number(values.minute) }
}

const workPeriodBounds = (dateKey) => WORK_PERIODS.map((period) => ({
  start: new Date(dateKey + 'T' + String(Math.floor(period.start / 60)).padStart(2, '0') + ':' + String(period.start % 60).padStart(2, '0') + ':00+08:00').getTime(),
  end: new Date(dateKey + 'T' + String(Math.floor(period.end / 60)).padStart(2, '0') + ':' + String(period.end % 60).padStart(2, '0') + ':00+08:00').getTime(),
}))

const isWorkdayDateKey = (dateKey) => {
  const parts = shanghaiParts(dateKey + 'T12:00:00+08:00')
  return Boolean(parts && WORK_WEEKDAYS.has(parts.weekday))
}

const overlapWorkSeconds = (startValue, endValue, dateKey) => {
  if (!isWorkdayDateKey(dateKey)) return 0
  const start = new Date(startValue).getTime()
  const end = endValue ? new Date(endValue).getTime() : start
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0
  let overlap = 0
  for (const period of workPeriodBounds(dateKey)) overlap += Math.max(0, Math.min(end, period.end) - Math.max(start, period.start))
  return Math.round(overlap / 1000)
}

const isWithinWorkSchedule = (value) => {
  const parts = shanghaiParts(value)
  if (!parts || !WORK_WEEKDAYS.has(parts.weekday)) return false
  return WORK_PERIODS.some((period) => parts.minutes >= period.start && parts.minutes < period.end)
}

const dateKeyAdd = (dateKey, days) => {
  const date = new Date(dateKey + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const dateKeysBetween = (fromDateKey, toDateKey) => {
  const keys = []
  let current = fromDateKey
  while (current <= toDateKey && keys.length < 400) {
    keys.push(current)
    current = dateKeyAdd(current, 1)
  }
  return keys
}

const sumActiveSecondsForRange = (deviceIds, fromDateKey, toDateKey) => {
  if (!deviceIds.length || !fromDateKey || !toDateKey || fromDateKey > toDateKey) return { activeSeconds: 0, workSeconds: 0 }
  const start = new Date(fromDateKey + 'T00:00:00+08:00').toISOString()
  const end = new Date(dateKeyAdd(toDateKey, 1) + 'T00:00:00+08:00').toISOString()
  const placeholders = deviceIds.map(() => '?').join(', ')
  const rows = db.prepare(`SELECT started_at AS startedAt, ended_at AS endedAt, duration_seconds AS durationSeconds, idle_seconds AS idleSeconds, active
    FROM activity_events WHERE device_id IN (${placeholders}) AND started_at < ? AND (ended_at IS NULL OR ended_at >= ?) ORDER BY started_at`)
    .all(...deviceIds, end, start)
  const perDay = new Map()
  for (const item of rows) {
    const started = shanghaiParts(item.startedAt)
    const ended = shanghaiParts(item.endedAt || item.startedAt)
    if (!started || !ended) continue
    for (const key of dateKeysBetween(started.dateKey, ended.dateKey)) {
      if (key < fromDateKey || key > toDateKey) continue
      const overlap = overlapWorkSeconds(item.startedAt, item.endedAt, key)
      if (overlap <= 0) continue
      const idle = Math.min(overlap, Math.max(0, Number(item.idleSeconds || 0)))
      const active = Number(item.active || 0) ? Math.max(0, overlap - idle) : 0
      const current = perDay.get(key) || { activeSeconds: 0, workSeconds: 0 }
      current.activeSeconds += active
      current.workSeconds += overlap
      perDay.set(key, current)
    }
  }
  let activeSeconds = 0
  let workSeconds = 0
  for (const value of perDay.values()) {
    activeSeconds += Math.min(value.activeSeconds, value.workSeconds)
    workSeconds += value.workSeconds
  }
  return { activeSeconds, workSeconds }
}

const resolveDevice = (employeeId, requestedDeviceId = '') => {
  const devices = listRecentDevicesForEmployee(employeeId)
  if (requestedDeviceId) return devices.find((device) => device.id === requestedDeviceId) || null
  return devices.find((device) => device.online) || devices[0] || null
}

export function getPortalEarnings(employeeId, requestedDeviceId = '', dateValue = new Date()) {
  const employee = getEmployeeUserById(employeeId)
  if (!employee) return null
  const device = resolveDevice(employeeId, requestedDeviceId)
  if (!device) return null
  const now = new Date(dateValue)
  const parts = shanghaiParts(now)
  const dateKey = parts?.dateKey || new Date().toISOString().slice(0, 10)
  const activities = getActivityData(device.id, dateKey).activities || []
  let activeSecondsToday = 0
  let workSecondsToday = 0
  for (const item of activities) {
    const duration = overlapWorkSeconds(item.startedAt, item.endedAt, dateKey)
    if (duration <= 0) continue
    const idle = Math.min(duration, Math.max(0, Number(item.idleSeconds || 0)))
    const active = Number(item.active || 0) ? Math.max(0, duration - idle) : 0
    activeSecondsToday += active
    workSecondsToday += duration
  }
  activeSecondsToday = Math.min(activeSecondsToday, workSecondsToday, 12 * 60 * 60)
  const monthlySalary = Number(employee.monthlySalary || 0)
  const hourlyRate = monthlySalary > 0 ? monthlySalary / MONTHLY_WORK_DAYS / DAILY_WORK_HOURS : 0
  const minuteRate = hourlyRate / 60
  const secondRate = minuteRate / 60
  const todayEarned = activeSecondsToday * secondRate
  const presence = getDevicePresence(device.id)
  const employeeDevices = listRecentDevicesForEmployee(employeeId).map((item) => item.id)
  const monthStartKey = dateKey.slice(0, 7) + '-01'
  const placeholders = employeeDevices.map(() => '?').join(', ')
  const earliest = employeeDevices.length ? db.prepare(`SELECT MIN(started_at) AS earliest FROM activity_events WHERE device_id IN (${placeholders})`).get(...employeeDevices)?.earliest : null
  const totalStartKey = earliest ? (shanghaiParts(earliest)?.dateKey || dateKey) : dateKey
  const monthActive = sumActiveSecondsForRange(employeeDevices, monthStartKey, dateKey)
  const totalActive = sumActiveSecondsForRange(employeeDevices, totalStartKey, dateKey)
  const monthEarned = monthActive.activeSeconds * secondRate
  const totalEarned = totalActive.activeSeconds * secondRate
  return {
    salaryConfigured: monthlySalary > 0,
    monthlySalary,
    hourlyRate,
    minuteRate,
    secondRate,
    todayActiveSeconds: activeSecondsToday,
    todayWorkSeconds: workSecondsToday,
    todayEarned,
    monthActiveSeconds: monthActive.activeSeconds,
    totalActiveSeconds: totalActive.activeSeconds,
    monthEarned,
    totalEarned,
    online: Boolean(device.online && presence?.active && !presence?.loggedOutAt && !presence?.onBreak),
    withinWorkHours: Boolean(isWithinWorkSchedule(now)),
    weekend: Boolean(parts && (parts.weekday === 0 || parts.weekday === 6)),
    date: dateKey,
    deviceId: device.id,
    deviceName: device.name || device.computerName || '当前电脑',
    fetchedAt: now.toISOString(),
  }
}
