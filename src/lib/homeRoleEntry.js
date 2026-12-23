import { CATEGORY_CONFIG, normalizeProfileData } from './userProfile.js'

export const HOME_ROLE_ENTRY_KEY = 'modu_home_role_entry_v1'
export const HOME_ROLE_ENTRY_TTL = 30 * 60 * 1000
export const HOME_ENTRY_ROLES = Object.freeze(['operating', 'seller', 'landlord', 'startup', 'business', 'browsing'])
const storageDefault = () => { try { return window.localStorage } catch { return null } }
export function homeEntryRole(value) {
  const role = value === 'browse' ? 'browsing' : value
  return HOME_ENTRY_ROLES.includes(role) ? role : null
}
export function homeRoleLoginHref(role) {
  const valid = homeEntryRole(role)
  return '/a4?mode=login' + (valid ? '&profile=' + valid : '')
}
export function homeRoleEntryHref(role) {
  const valid = homeEntryRole(role)
  return valid ? '/account/entry?profile=' + valid : '/'
}
export function beginHomeRoleEntry(role, storage = storageDefault(), now = Date.now()) {
  const valid = homeEntryRole(role)
  if (!valid) return null
  try {
    storage?.setItem(HOME_ROLE_ENTRY_KEY, JSON.stringify({ version: 1, purpose: 'home-role-login', role: valid, createdAt: now }))
    storage?.removeItem('modu_return_to')
  } catch { /* The URL remains the intent when storage is unavailable. */ }
  return valid
}
export function clearHomeRoleEntry(storage = storageDefault()) {
  try { storage?.removeItem(HOME_ROLE_ENTRY_KEY) } catch { /* no persistent intent */ }
}
export function readHomeRoleEntry(storage = storageDefault(), now = Date.now()) {
  try {
    const value = JSON.parse(storage?.getItem(HOME_ROLE_ENTRY_KEY) || 'null')
    if (value?.version === 1 && value.purpose === 'home-role-login' && homeEntryRole(value.role)
      && Number.isFinite(value.createdAt) && now - value.createdAt >= -60000 && now - value.createdAt <= HOME_ROLE_ENTRY_TTL) return value.role
  } catch { /* Invalid hints never become roles. */ }
  clearHomeRoleEntry(storage)
  return null
}
export function homeRoleDestination(fallback, hint = null) {
  const role = homeEntryRole(hint) || readHomeRoleEntry()
  return role ? homeRoleEntryHref(role) : fallback
}
export function homeRoleFromOAuthState(raw) {
  try { return homeEntryRole(JSON.parse(decodeURIComponent(atob(raw))).h) } catch { return null }
}
export function serverEntrySnapshot(user, serverProfile) {
  const category = homeEntryRole(serverProfile?.category)
  const profileData = serverProfile?.profile_data && typeof serverProfile.profile_data === 'object' && !Array.isArray(serverProfile.profile_data) ? serverProfile.profile_data : {}
  const serverRoles = Array.isArray(profileData.roles) ? profileData.roles : []
  const roles = [...new Set([category, ...serverRoles.map(homeEntryRole), 'browsing'].filter(Boolean))]
  const data = normalizeProfileData(profileData, category)
  const name = typeof serverProfile?.nickname === 'string' ? serverProfile.nickname : ''
  return { userId: user.id, canonicalDevice: user.user_metadata?.device_id, roles, data, name, category: category || roles[0], hasProfile: Boolean(serverProfile) }
}
// Replace these account caches together; never merge another account's local roleData.
export function restoreServerEntry(snapshot, role, storage = storageDefault()) {
  if (!snapshot.roles.includes(role)) throw new Error('이 계정에서 사용할 수 없는 프로필입니다.')
  const profiles = snapshot.roles.map(category => ({ id: 'p_' + category, category, name: snapshot.name, active: category === role, pending: false }))
  try {
    storage.setItem('modu_profiles', JSON.stringify(profiles))
    storage.setItem('modu_user_profile', JSON.stringify({ ...snapshot.data, roles: snapshot.roles.filter(r => r !== 'browsing'), name: snapshot.name, category: role }))
    storage.setItem('modu_profile_owner_id', snapshot.userId)
    if (typeof snapshot.canonicalDevice === 'string' && snapshot.canonicalDevice) storage.setItem('modu_device_id', snapshot.canonicalDevice)
    else storage.removeItem('modu_device_id')
  } catch {
    try { storage?.removeItem('modu_profiles'); storage?.removeItem('modu_user_profile'); storage?.removeItem('modu_profile_owner_id'); storage?.removeItem('modu_device_id') } catch { /* no mixed-account fallback */ }
    throw new Error('프로필을 저장하지 못했습니다. 브라우저 저장 공간을 확인하고 다시 시도해 주세요.')
  }
}
export function homeRoleHome(role) {
  const valid = homeEntryRole(role)
  return valid ? CATEGORY_CONFIG[valid].home : '/'
}
