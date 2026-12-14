import { primaryNav } from './data'
import { defaultSecondary, moduleMenus } from './navigationData'

const ITEM_PERMISSIONS = {
  'Agent接入管理': 'agent:manage',
  '账户管理': 'super_admin',
  '操作日志': 'audit:view',
}

export function canViewMenuItem(item, session, primary) {
  if (session?.role === 'super_admin') return true
  const permission = ITEM_PERMISSIONS[item]
  if (permission && !session?.permissions?.includes(permission)) return false
  if (session?.allMenus === false) return session?.menuPermissions?.includes(`${primary}:${item}`)
  return true
}

export function getVisibleModuleGroups(primary, session) {
  return (moduleMenus[primary] || moduleMenus.home)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canViewMenuItem(item, session, primary)),
    }))
    .filter((group) => group.items.length > 0)
}

export function getAccessibleItemForPrimary(primary, session) {
  const groups = getVisibleModuleGroups(primary, session)
  const items = groups.flatMap((group) => group.items)
  if (!items.length) return null
  const preferred = defaultSecondary[primary]
  return items.includes(preferred) ? preferred : items[0]
}

export function canViewPrimary(primary, session) {
  return getVisibleModuleGroups(primary, session).length > 0
}

export function getVisiblePrimaryNav(session) {
  return primaryNav.filter((item) => canViewPrimary(item.id, session))
}

export function getFirstAccessibleTarget(session) {
  const primary = getVisiblePrimaryNav(session)[0]
  if (!primary) return null
  const item = getAccessibleItemForPrimary(primary.id, session)
  return item ? { primary: primary.id, item } : null
}