const WORK_TIME_ZONE = "Asia/Shanghai"
const MORNING = { start: 9 * 60, end: 12 * 60 }
const AFTERNOON = { start: 14 * 60, end: 19 * 60 }
const WEEKDAY_MAP = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }

export const workTimeState = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WORK_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const weekday = WEEKDAY_MAP[values.weekday] || 1
  const minutes = Number(values.hour) * 60 + Number(values.minute)
  const isWorkday = weekday >= 1 && weekday <= 5
  const isMorning = minutes >= MORNING.start && minutes < MORNING.end
  const isAfternoon = minutes >= AFTERNOON.start && minutes < AFTERNOON.end
  const withinWorkHours = isWorkday && (isMorning || isAfternoon)
  let phase = "outside"
  if (!isWorkday) phase = "weekend"
  else if (minutes < MORNING.start) phase = "before_work"
  else if (minutes >= MORNING.end && minutes < AFTERNOON.start) phase = "lunch_break"
  else if (minutes >= AFTERNOON.end) phase = "after_work"
  else if (isMorning) phase = "morning"
  else if (isAfternoon) phase = "afternoon"
  return { weekday, minutes, withinWorkHours, phase }
}

export const isWithinWorkHours = (date = new Date()) => {
  if (process.env.AQS_FORCE_OFF_HOURS === "true") return false
  return workTimeState(date).withinWorkHours
}