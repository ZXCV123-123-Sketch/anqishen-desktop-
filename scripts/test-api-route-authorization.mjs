import fs from 'node:fs'

const source = fs.readFileSync('server/index.js', 'utf8')
const lines = source.split(/\r?\n/)
const protectedBoundary = lines.findIndex((line) => line.includes("app.use('/api', requireAuth)"))
if (protectedBoundary < 0) throw new Error('未找到业务 API 鉴权边界')

const routePattern = /^\s*app\.(?:get|post|put|patch|delete)\('\/api\//
const explicitGuards = [
  'requirePermission(',
  'requireRole(',
  'requireAnyMenu(',
  'requireMenu(',
  'requireDeviceDetailAccess',
  'requireClientWorkspace',
  'requireAgentWorkspace',
  'requireClientOrAccountWorkspace',
  'requirePolicyView',
  'requireNetworkAuditWorkspace',
  'requireActivityDataView',
]
const missing = []
let routeCount = 0

lines.slice(protectedBoundary + 1).forEach((line, index) => {
  if (!routePattern.test(line)) return
  routeCount += 1
  if (!explicitGuards.some((guard) => line.includes(guard))) {
    missing.push({ line: protectedBoundary + index + 2, source: line.trim() })
  }
})

if (!routeCount) throw new Error('未扫描到业务 API 路由')
if (missing.length) {
  throw new Error(`发现缺少显式权限校验的业务 API：\n${missing.map((item) => `${item.line}: ${item.source}`).join('\n')}`)
}

console.log(JSON.stringify({
  businessRoutesChecked: routeCount,
  explicitAuthorizationRequired: true,
  missing: [],
}, null, 2))
