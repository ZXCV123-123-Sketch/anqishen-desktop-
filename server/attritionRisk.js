import { aiToolInfoFromEvent } from '../src/aiToolAudit.js'

const JOB_SITES = [
  { name: 'BOSS直聘', pattern: /boss直聘|zhipin\.com/i },
  { name: '猎聘', pattern: /猎聘|liepin\.com/i },
  { name: '前程无忧', pattern: /前程无忧|51job\.com/i },
  { name: '智联招聘', pattern: /智联招聘|zhaopin\.com/i },
  { name: '拉勾', pattern: /拉勾|lagou\.com/i },
  { name: '领英', pattern: /领英|linkedin\.com/i },
]

const PRODUCTIVE_CATEGORIES = new Set(['office', 'development', 'design'])
const shanghaiDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })

export function recentShanghaiDates(days) {
  const count = Math.min(Math.max(Number(days) || 7, 1), 30)
  const values = []
  const today = new Date(`${shanghaiDateFormatter.format(new Date())}T12:00:00+08:00`)
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    values.push(shanghaiDateFormatter.format(new Date(today.getTime() - offset * 86400000)))
  }
  return values
}

export function jobSiteFromTitle(title) {
  return JOB_SITES.find((site) => site.pattern.test(String(title || '')))?.name || null
}

const isProductiveActivity = (activity) => PRODUCTIVE_CATEGORIES.has(activity.category)
  || aiToolInfoFromEvent(activity.windowTitle, activity.appName, activity.processName).isAI

const average = (values) => values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0

export function analyzeAttritionRisk({ device, employeeName, days, activityByDate }) {
  const allActivities = activityByDate.flatMap((entry) => entry.activities || [])
  const jobSearchEvents = allActivities
    .map((activity) => ({ ...activity, jobSite: jobSiteFromTitle(activity.windowTitle) }))
    .filter((activity) => activity.jobSite)
  const productiveSeconds = allActivities.reduce((total, activity) => total + (isProductiveActivity(activity) ? Number(activity.durationSeconds || 0) : 0), 0)
  const appSeconds = allActivities.reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0)
  const activeDayCount = activityByDate.filter((entry) => (entry.activities || []).length > 0).length
  const split = Math.max(1, Math.floor(activityByDate.length / 2))
  const baselineDays = activityByDate.slice(0, split)
  const recentDays = activityByDate.slice(split)
  const baselineProductive = average(baselineDays.map((entry) => (entry.activities || []).filter(isProductiveActivity).reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0)))
  const recentProductive = average(recentDays.map((entry) => (entry.activities || []).filter(isProductiveActivity).reduce((total, activity) => total + Number(activity.durationSeconds || 0), 0)))
  const baselineActiveDays = baselineDays.filter((entry) => (entry.activities || []).length > 0).length
  const recentActiveDays = recentDays.filter((entry) => (entry.activities || []).length > 0).length
  const trendPercent = baselineProductive > 0 ? Math.round(((recentProductive - baselineProductive) / baselineProductive) * 100) : null
  const reasons = []
  let riskScore = 0

  if (jobSearchEvents.length) {
    riskScore += Math.min(45, 30 + jobSearchEvents.length * 5)
    reasons.push(`访问招聘网站 ${jobSearchEvents.length} 次（${[...new Set(jobSearchEvents.map((event) => event.jobSite))].join('、')}）`)
  }
  if (baselineProductive >= 300 && recentProductive < baselineProductive * 0.6) {
    riskScore += 25
    reasons.push(`高效应用时长较前半周期下降 ${Math.abs(trendPercent)}%`)
  }
  if (baselineActiveDays >= 2 && recentActiveDays < baselineActiveDays) {
    riskScore += 10
    reasons.push(`活跃天数由 ${baselineActiveDays} 天降至 ${recentActiveDays} 天`)
  }
  if (!reasons.length && appSeconds === 0) reasons.push('当前周期暂无可分析的应用活动')

  const riskScoreFinal = Math.min(100, riskScore)
  const riskLevel = activeDayCount === 0 ? 'insufficient' : riskScoreFinal >= 60 ? 'high' : riskScoreFinal >= 30 ? 'medium' : riskScoreFinal >= 10 ? 'watch' : 'low'
  const riskLabel = { insufficient: '数据不足', high: '高风险', medium: '中风险', watch: '需关注', low: '低风险' }[riskLevel]
  return {
    id: device.id,
    deviceName: device.name,
    employeeName: employeeName || null,
    riskScore: riskScoreFinal,
    riskLevel,
    riskLabel,
    reasons,
    jobSearchCount: jobSearchEvents.length,
    jobSites: [...new Set(jobSearchEvents.map((event) => event.jobSite))],
    activeDays: activeDayCount,
    productiveSeconds,
    appSeconds,
    productivity: appSeconds ? Math.round((productiveSeconds / appSeconds) * 100) : 0,
    trendPercent,
    days,
  }
}
