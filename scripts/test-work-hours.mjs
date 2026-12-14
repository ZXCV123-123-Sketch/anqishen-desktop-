import { workTimeState, isWithinWorkHours } from '../server/workHours.js'

const cases = [
  { name: 'Monday 08:59 before work', date: '2026-12-07T08:59:00+08:00', within: false, phase: 'before_work' },
  { name: 'Monday 09:00 work', date: '2026-12-07T09:00:00+08:00', within: true, phase: 'morning' },
  { name: 'Monday 11:59 work', date: '2026-12-07T11:59:00+08:00', within: true, phase: 'morning' },
  { name: 'Monday 12:00 lunch', date: '2026-12-07T12:00:00+08:00', within: false, phase: 'lunch_break' },
  { name: 'Monday 13:59 lunch', date: '2026-12-07T13:59:00+08:00', within: false, phase: 'lunch_break' },
  { name: 'Monday 14:00 work', date: '2026-12-07T14:00:00+08:00', within: true, phase: 'afternoon' },
  { name: 'Monday 18:59 work', date: '2026-12-07T18:59:00+08:00', within: true, phase: 'afternoon' },
  { name: 'Monday 19:00 after work', date: '2026-12-07T19:00:00+08:00', within: false, phase: 'after_work' },
  { name: 'Saturday 10:00 weekend', date: '2026-12-12T10:00:00+08:00', within: false, phase: 'weekend' },
  { name: 'Sunday 15:00 weekend', date: '2026-12-13T15:00:00+08:00', within: false, phase: 'weekend' },
]

let failed = 0
for (const item of cases) {
  const state = workTimeState(new Date(item.date))
  const ok = state.withinWorkHours === item.within && state.phase === item.phase
  if (!ok) {
    failed += 1
    console.error(`FAIL ${item.name}: withinWorkHours=${state.withinWorkHours} phase=${state.phase}`)
  } else {
    console.log(`PASS ${item.name}: phase=${state.phase}`)
  }
}
if (failed) process.exit(1)
console.log(JSON.stringify({ total: cases.length, passed: cases.length - failed, failed }, null, 2))