/** UI provenance only. It never grants DB access or recreates private owner IDs. */
const sources = new WeakMap()
const plain = value => value && typeof value === 'object' && !Array.isArray(value)
const revision = value => Number.isSafeInteger(value) && value >= 0

export function markListingSource(row, details = {}) {
  if (!plain(row) || !['legacy', 'managed'].includes(details.source)) throw new Error('Invalid listing source')
  const metadata = {
    source: details.source,
    access: details.access ?? (details.actorId && revision(details.revision) ? 'owner' : 'public'),
    actorId: details.actorId ?? null,
    revision: revision(details.revision) ? details.revision : null,
    ...(details.publicDTO ? { publicDTO: details.publicDTO } : {}),
  }
  sources.set(row, Object.freeze(metadata))
  return row
}
export function getListingSource(row) {
  return plain(row) ? sources.get(row) ?? null : null
}
export function copyListingSource(target, original) {
  const details = getListingSource(original)
  return details ? markListingSource(target, details) : target
}
export function isManagedOwner(row, actorId) {
  const details = getListingSource(row)
  return Boolean(actorId && details?.source === 'managed' && details.access === 'owner' &&
    details.actorId === actorId && revision(details.revision))
}
