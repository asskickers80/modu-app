import { LISTING_MUTABLE_FIELDS } from './listingPersistence.js'
import { TERMS_VERSION } from './listingTerms.js'
import { markListingSource } from './listingSource.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PUBLIC = new Set(['published', 'negotiating'])
const TYPES = new Set(['seller', 'landlord', 'business'])
const STATES = new Set(['draft', 'example', 'published', 'negotiating', 'hidden', 'sold', 'completed', 'deleted'])
const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value)))
const validId = value => typeof value === 'string' && UUID.test(value)
const revision = value => Number.isSafeInteger(value) && value >= 0
const actor = who => who.userId ? 'user:' + who.userId : 'device:' + (who.deviceId ?? '')
const messages = {
  AUTH_REQUIRED: '로그인한 뒤 다시 시도해 주세요.', AUTH_UNAVAILABLE: '로그인 상태를 확인하지 못했어요.',
  ACTOR_CHANGED: '계정이 바뀌었어요. 현재 계정에서 자료를 다시 확인해 주세요.',
  INVALID_PAYLOAD: '저장할 항목과 값을 확인해 주세요.', INVALID_CONSENT: '현재 등록 확인사항에 동의해 주세요.',
  INVALID_REQUEST: '등록 ID와 요청 내용을 확인해 주세요.', INVALID_RESPONSE: '자료의 응답을 확인하지 못했어요.',
  INVALID_FILTERS: '조회 조건을 확인해 주세요.', LEGACY_UNAVAILABLE: '기존 자료를 처리하지 못했어요. 입력한 내용은 유지돼요.',
  FORBIDDEN: '현재 계정에서 처리할 수 없는 자료예요.', NOT_FOUND: '요청한 자료를 찾을 수 없어요.',
  SOURCE_CONFLICT: '자료의 연결 상태를 다시 확인해 주세요.',
  PHOTO_LIMIT: '사진은 합계 4장까지 저장할 수 있어요. 사진 단계에서 선택을 확인해 주세요. 기존 사진은 자동으로 지우지 않아요.',
  REQUEST_CHANGED: '이전 저장의 결과를 아직 확인하지 못했어요. 같은 내용으로 다시 확인해 주세요.',
  REVISION_REQUIRED: '최신 자료를 다시 확인한 뒤 수정해 주세요.', DUPLICATE_REQUEST: '같은 자료의 저장을 확인하고 있어요.',
}
export class ListingCutoverError extends Error {
  constructor(code, status = 0) { super(messages[code] ?? messages.INVALID_REQUEST); this.name = 'ListingCutoverError'; this.code = code; this.status = status }
}
const error = (code, status = 0) => new ListingCutoverError(code, status)
const fail = (code, status) => { throw error(code, status) }
function clone(value, depth = 0) {
  if (depth > 16) fail('INVALID_PAYLOAD', 400)
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (Array.isArray(value)) return value.map(item => clone(item, depth + 1))
  if (plain(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) fail('INVALID_PAYLOAD', 400)
    return [key, clone(item, depth + 1)]
  }))
  fail('INVALID_PAYLOAD', 400)
}
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
  if (plain(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
  return JSON.stringify(value)
}

/** Explicit legacy form claims, not server facts. Photos remain image_urls;
 * photos_added/sales_proof certify nothing. cap_rate/autofill/nickname and client
 * verification/time are not repacked into another field. Business number stays
 * unverified user input. UI gates must describe those limitations explicitly.
 */
export const MANAGED_FORM_ONLY_CLAIMS = Object.freeze(['photos_added', 'sales_proof', 'autofill', 'cap_rate', 'owner_nickname', 'bizno_verified_at', 'terms_agreed_at', 'terms_version', 'published_at'])
export const MANAGED_PHOTO_LIMIT = 4
const claims = new Set(MANAGED_FORM_ONLY_CLAIMS)
const writable = new Set([...LISTING_MUTABLE_FIELDS.filter(key => !claims.has(key)), 'visibility'])
const numbers = new Set(['area', 'deposit', 'monthly_rent', 'maintenance', 'transfer_fee', 'monthly_sales', 'sale_price'])
export function prepareManagedListingPayload(input, options = {}) {
  if (!plain(input) || !Object.keys(input).length) fail('INVALID_PAYLOAD', 400)
  const payload = {}, excludedClaims = []
  for (const [key, value] of Object.entries(input)) {
    if (['image_urls', 'interior_image_urls', 'exterior_image_urls'].includes(key) && Array.isArray(value) && value.length > MANAGED_PHOTO_LIMIT) fail('PHOTO_LIMIT', 400)
    if (claims.has(key)) { excludedClaims.push(key); continue }
    if (!writable.has(key)) fail('INVALID_PAYLOAD', 400)
    if (numbers.has(key) && value !== null) {
      if (value === '') payload[key] = null
      else {
        if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1000000000) fail('INVALID_PAYLOAD', 400)
        payload[key] = Number(value)
      }
    } else payload[key] = clone(value)
  }
  if (!Object.keys(payload).length) fail('INVALID_PAYLOAD', 400)
  let consent
  if (options.consent !== undefined) {
    const value = options.consent
    if (!plain(value) || Object.keys(value).sort().join(',') !== 'accepted,version' || value.accepted !== true || value.version !== TERMS_VERSION) fail('INVALID_CONSENT', 400)
    consent = { accepted: true, version: TERMS_VERSION }
  } else if (input.terms_version === TERMS_VERSION && typeof input.terms_agreed_at === 'string' && Number.isFinite(Date.parse(input.terms_agreed_at))) {
    // Existing E1/E1p final confirmation adds both values after the check.
    // Never infer a new consent from an original row supplied separately.
    consent = { accepted: true, version: TERMS_VERSION }
  }
  return { payload, ...(consent ? { consent } : {}), excludedClaims }
}
const publicFields = {
  id: 'id', listingType: 'listing_type', status: 'status', title: 'title', shopName: 'shop_name',
  categoryMain: 'category_main', categorySub: 'category_sub', bizCategory: 'biz_category', dealType: 'deal_type',
  regionLabel: 'address', area: 'area', floor: 'floor', deposit: 'deposit', monthlyRent: 'monthly_rent',
  transferFee: 'transfer_fee', salePrice: 'sale_price', description: 'description', imageUrls: 'image_urls',
}
/** Only DTO-provided values; no fabricated recency, views, coordinates or owner. */
export function managedPublicToListing(dto) {
  if (!plain(dto) || !validId(dto.id) || !TYPES.has(dto.listingType) || !PUBLIC.has(dto.status) || Object.keys(dto).some(key => !Object.hasOwn(publicFields, key) && key !== 'location')) fail('INVALID_RESPONSE', 502)
  const row = {}
  for (const [key, target] of Object.entries(publicFields)) if (Object.hasOwn(dto, key)) row[target] = clone(dto[key])
  row.id = row.id.toLowerCase()
  if (dto.location !== undefined) {
    if (!plain(dto.location) || Object.keys(dto.location).some(key => !['address', 'latitude', 'longitude'].includes(key))) fail('INVALID_RESPONSE', 502)
    for (const key of ['address', 'latitude', 'longitude']) if (Object.hasOwn(dto.location, key)) row[key] = clone(dto.location[key])
  }
  return markListingSource(row, { source: 'managed', access: 'public', publicDTO: Object.freeze(clone(dto)) })
}
function normalizeIdentity(value) {
  if (!plain(value) || (value.userId != null && !validId(value.userId)) || (value.deviceId != null && typeof value.deviceId !== 'string')) fail('AUTH_UNAVAILABLE', 503)
  return Object.freeze({ userId: value.userId?.toLowerCase() ?? null, deviceId: value.deviceId ?? null })
}
const legacyOwner = (row, who) => row.user_id
  ? Boolean(who.userId && row.user_id === who.userId)
  : Boolean(who.deviceId && row.device_id === who.deviceId)
function rowId(row) { if (!plain(row) || !validId(row.id)) fail('INVALID_RESPONSE', 502); return row.id.toLowerCase() }
function ownerRow(row, id) {
  if (rowId(row) !== id || !revision(row.revision) || !STATES.has(row.status) || typeof row.updated_at !== 'string' || !Number.isFinite(Date.parse(row.updated_at))) fail('INVALID_RESPONSE', 502)
  return row
}
function filterRows(rows, filters, publicOnly) {
  if (!plain(filters) || (filters.listingType !== undefined && !TYPES.has(filters.listingType)) ||
      (filters.dealType !== undefined && !['lease', 'sale', 'both'].includes(filters.dealType)) ||
      (filters.status !== undefined && !(publicOnly ? PUBLIC : STATES).has(filters.status)) ||
      (filters.query !== undefined && typeof filters.query !== 'string')) fail('INVALID_FILTERS', 400)
  const query = (filters.query ?? '').trim().toLocaleLowerCase('ko-KR')
  return rows.filter(row => (!publicOnly || PUBLIC.has(row.status)) && (publicOnly || row.status !== 'deleted') &&
    (!filters.listingType || row.listing_type === filters.listingType) && (!filters.status || row.status === filters.status) &&
    (!filters.dealType || row.deal_type === filters.dealType || (filters.dealType !== 'both' && row.deal_type === 'both')) &&
    (!query || [row.address, row.title, row.shop_name, row.listing_type, row.deal_type, row.biz_type, row.category_main, row.category_sub].filter(Boolean).join(' ').toLocaleLowerCase('ko-KR').includes(query)))
}

/** Explicit coexistence, never API-error fallback. legacyReader MUST use a
 * separate sessionless anon client: restrictive RLS hides every managed row.
 * Positive legacy rows establish source only, never verified ownership grants.
 */
export function createListingCutoverClient({ transport, legacyReader, legacyPersistence, legacyUpdate, getIdentity, createId = () => globalThis.crypto.randomUUID() } = {}) {
  if (!transport || typeof transport.listPublic !== 'function' || typeof transport.execute !== 'function' || !legacyReader ||
      ['find', 'listPublic', 'listOwner'].some(key => typeof legacyReader[key] !== 'function') || typeof legacyPersistence !== 'function' || typeof getIdentity !== 'function') fail('INVALID_REQUEST', 400)
  const revisions = new Map(), loadedActors = new Map(), submissions = new Map(), stale = new Set(), knownManaged = new Set()
  const key = (id, who) => who.userId + ':' + id
  async function identity() {
    try { return normalizeIdentity(await getIdentity()) } catch (cause) { if (cause instanceof ListingCutoverError) throw cause; throw error('AUTH_UNAVAILABLE', 503) }
  }
  async function assertCurrent(who, deviceSensitive = false) {
    const current = await identity()
    if (actor(current) !== actor(who) || (deviceSensitive && current.deviceId !== who.deviceId)) fail('ACTOR_CHANGED', 409)
  }
  async function ready() {
    const result = await transport.listPublic({ limit: 1 })
    if (!plain(result) || !Array.isArray(result.rows) || !(result.nextCursor === null || typeof result.nextCursor === 'string')) fail('INVALID_RESPONSE', 502)
    for (const row of result.rows) knownManaged.add(rowId(row))
  }
  const requireAuth = who => { if (!who.userId) fail('AUTH_REQUIRED', 401) }
  function checkBound(id, who) {
    if ((loadedActors.has(id) && loadedActors.get(id) !== actor(who)) || (submissions.has(id) && submissions.get(id).actor !== actor(who))) fail('ACTOR_CHANGED', 409)
  }
  async function legacyRead(method, ...args) {
    try { return await legacyReader[method](...args) } catch { throw error('LEGACY_UNAVAILABLE', 503) }
  }
  function managedOwner(row, id, who) {
    ownerRow(row, id); knownManaged.add(id); loadedActors.set(id, actor(who)); revisions.set(key(id, who), row.revision); stale.delete(key(id, who))
    return markListingSource(row, { source: 'managed', access: 'owner', actorId: who.userId, revision: row.revision })
  }
  async function identifySource(id) {
    if (!validId(id)) fail('INVALID_REQUEST', 400)
    id = id.toLowerCase()
    const who = await identity()
    await ready()
    const row = await legacyRead('find', id)
    await assertCurrent(who, true)
    if (row === null) return { source: 'managed', row: null, identity: who }
    if (rowId(row) !== id) fail('INVALID_RESPONSE', 502)
    if (knownManaged.has(id)) fail('SOURCE_CONFLICT', 409)
    return { source: 'legacy', row: markListingSource(row, { source: 'legacy', actorId: who.userId, access: legacyOwner(row, who) ? 'owner' : 'public' }), identity: who }
  }
  async function loadListingForEdit(id) {
    const found = await identifySource(id), who = found.identity
    id = id.toLowerCase()
    if (found.source === 'legacy') {
      if (!legacyOwner(found.row, who) || found.row.status === 'deleted') return { ok: false, denied: true, error: error('FORBIDDEN', 403) }
      loadedActors.set(id, actor(who)); return { ok: true, row: found.row }
    }
    requireAuth(who)
    try {
      const row = await transport.execute({ version: 1, operation: 'owner.get', listingId: id }, { expectedActorId: who.userId })
      await assertCurrent(who); return { ok: true, row: managedOwner(row, id, who) }
    } catch (cause) { if (cause.status === 403) return { ok: false, denied: true, error: cause }; throw cause }
  }
  async function allManaged(operation, filters, who) {
    const rows = [], cursors = new Set(), seen = new Set()
    let cursor
    for (let page = 0; page < 1000; page++) {
      const filtersForServer = { limit: operation === 'owner.list' ? 2 : 100, ...(filters.listingType ? { listingType: filters.listingType } : {}), ...(filters.status ? { status: filters.status } : {}), ...(cursor ? { cursor } : {}) }
      // Installed SQL uses exact equality for dealType: collect first, then
      // include both explicitly. Do not invent missing public recency fields.
      const result = operation === 'public.list' ? await transport.listPublic(filtersForServer) : await transport.execute({ version: 1, operation, filters: filtersForServer }, { expectedActorId: who.userId })
      if (!plain(result) || !Array.isArray(result.rows) || !(result.nextCursor === null || (typeof result.nextCursor === 'string' && result.nextCursor))) fail('INVALID_RESPONSE', 502)
      for (const row of result.rows) { const id = rowId(row); if (seen.has(id)) fail('INVALID_RESPONSE', 502); seen.add(id); rows.push(row) }
      if (result.nextCursor === null) return rows
      if (cursors.has(result.nextCursor)) fail('INVALID_RESPONSE', 502)
      cursors.add(result.nextCursor); cursor = result.nextCursor
    }
    fail('INVALID_RESPONSE', 502)
  }
  function combine(managed, old) {
    if (!Array.isArray(old)) fail('INVALID_RESPONSE', 502)
    const seen = new Set(managed.map(rowId))
    for (const row of old) { const id = rowId(row); if (seen.has(id) || knownManaged.has(id)) fail('SOURCE_CONFLICT', 409); seen.add(id) }
    return [...managed, ...old]
  }
  async function listPublic(filters = {}) {
    filterRows([], filters, true); await ready()
    const [managed, legacy] = await Promise.all([allManaged('public.list', filters), legacyRead('listPublic', filters.listingType ? { listingType: filters.listingType } : {})])
    if (!Array.isArray(legacy)) fail('INVALID_RESPONSE', 502)
    legacy.forEach(rowId)
    const mapped = managed.map(dto => { knownManaged.add(rowId(dto)); return managedPublicToListing(dto) })
    return filterRows(combine(mapped, legacy.map(row => markListingSource(row, { source: 'legacy', access: 'public' }))), filters, true)
  }
  async function listOwner(filters = {}) {
    filterRows([], filters, false)
    const who = await identity()
    await ready()
    // Explicit guest development mode, never an owner API 401 fallback.
    const [managed, legacy] = await Promise.all([who.userId ? allManaged('owner.list', filters, who) : Promise.resolve([]), legacyRead('listOwner', who, filters)])
    await assertCurrent(who, true)
    if (!Array.isArray(legacy) || legacy.some(row => !legacyOwner(row, who))) fail('FORBIDDEN', 403)
    const current = managed.map(row => managedOwner(row, rowId(row), who))
    const old = legacy.map(row => { loadedActors.set(rowId(row), actor(who)); return markListingSource(row, { source: 'legacy', access: 'owner', actorId: who.userId }) })
    return filterRows(combine(current, old), filters, false)
  }
  async function getDetail(id) {
    const found = await identifySource(id), who = found.identity
    id = id.toLowerCase()
    if (found.source === 'legacy') {
      if (found.row.status === 'deleted' || (!PUBLIC.has(found.row.status) && !legacyOwner(found.row, who))) fail('NOT_FOUND', 404)
      // 소유자가 아닌 열람은 마스킹된 공개용 행으로 — 원본 행의 quiet 상호·사진·정확 위치를 내보내지 않는다.
      if (!legacyOwner(found.row, who) && typeof legacyReader.findPublic === 'function') {
        const masked = await legacyRead('findPublic', id)
        if (!masked || rowId(masked) !== id) fail('NOT_FOUND', 404)
        await assertCurrent(who, true)
        return markListingSource(masked, { source: 'legacy', access: 'public' })
      }
      return found.row
    }
    if (who.userId) {
      try {
        const row = await transport.execute({ version: 1, operation: 'owner.get', listingId: id }, { expectedActorId: who.userId })
        await assertCurrent(who); return managedOwner(row, id, who)
      } catch (cause) { if (cause.status !== 403) throw cause }
    }
    // This is a separately permitted public purpose after definite owner denial.
    // Auth/network/backend errors never turn into a public success.
    const dto = typeof transport.getPublic === 'function' ? await transport.getPublic(id) : await transport.execute({ version: 1, operation: 'public.get', listingId: id })
    await assertCurrent(who)
    if (rowId(dto) !== id) fail('INVALID_RESPONSE', 502)
    knownManaged.add(id); return managedPublicToListing(dto)
  }
  async function mutate(id, intent, who, options = {}) {
    requireAuth(who); checkBound(id, who)
    const cacheKey = key(id, who), existing = submissions.get(id), signature = stable(intent)
    let record
    if (intent.operation !== 'create' && stale.has(cacheKey)) fail('REVISION_REQUIRED', 409)
    if (existing && existing.signature === signature && (existing.outcome === 'uncertain' || (existing.outcome === 'success' && (intent.operation === 'create' || revisions.get(cacheKey) === existing.ack?.revision)))) record = existing
    else {
      if (existing && existing.outcome === 'uncertain') fail('REQUEST_CHANGED', 409)
      if (existing?.outcome === 'success' && intent.operation === 'create') fail('REQUEST_CHANGED', 409)
      if (intent.operation !== 'create' && stale.has(cacheKey)) fail('REVISION_REQUIRED', 409)
      const expectedRevision = options.expectedRevision ?? revisions.get(cacheKey), requestId = options.requestId ?? createId()
      if (intent.operation !== 'create' && !revision(expectedRevision)) fail('REVISION_REQUIRED', 409)
      if (!validId(requestId)) fail('INVALID_REQUEST', 400)
      record = { actor: actor(who), signature, outcome: 'uncertain', inFlight: false, command: clone({ version: 1, ...intent, listingId: id, requestId: requestId.toLowerCase(), ...(intent.operation !== 'create' ? { expectedRevision } : {}) }) }
      submissions.set(id, record)
    }
    if (record.inFlight) fail('DUPLICATE_REQUEST', 409)
    record.inFlight = true; knownManaged.add(id)
    try {
      const ack = await transport.execute(clone(record.command), { expectedActorId: who.userId })
      ownerRow(ack, id)
      if (['create', 'status'].includes(intent.operation) && ack.status !== intent.publication) fail('INVALID_RESPONSE', 502)
      await assertCurrent(who)
      record.outcome = 'success'; record.ack = clone(ack); loadedActors.set(id, actor(who))
      revisions.set(cacheKey, Math.max(revisions.get(cacheKey) ?? 0, ack.revision)); stale.delete(cacheKey)
      return markListingSource(ack, { source: 'managed', access: 'owner', actorId: who.userId, revision: ack.revision })
    } catch (cause) {
      if (cause.code === 'REVISION_CONFLICT') { stale.add(cacheKey); revisions.delete(cacheKey) }
      const definite = cause.status >= 400 && cause.status < 500 && cause.status !== 429 && !['ACTOR_CHANGED', 'ACCOUNT_CHANGED', 'DUPLICATE_REQUEST'].includes(cause.code)
      record.outcome = definite ? 'rejected' : 'uncertain'; throw cause
    } finally { record.inFlight = false }
  }
  async function saveListing(args) {
    if (!plain(args) || !plain(args.payload)) fail('INVALID_PAYLOAD', 400)
    const who = await identity(), editing = Boolean(args.editingListingId), id = args.editingListingId ?? args.creationId
    // New forms must keep a Provider UUID; no implicit new UUID on retry.
    if (!validId(id)) fail('INVALID_REQUEST', 400)
    if (Object.hasOwn(args, 'expectedActorId') && args.expectedActorId !== who.userId) fail('ACTOR_CHANGED', 409)
    const normalized = id.toLowerCase()
    checkBound(normalized, who)
    if (editing) {
      const found = await identifySource(normalized)
      if (actor(found.identity) !== actor(who)) fail('ACTOR_CHANGED', 409)
      if (found.source === 'legacy') {
        if (!legacyOwner(found.row, who)) fail('FORBIDDEN', 403)
        let ack
        try { ack = await legacyPersistence({ ...args, editingListingId: normalized, expectedIdentity: who }) } catch { throw error('LEGACY_UNAVAILABLE', 503) }
        if (rowId(ack) !== normalized || !STATES.has(ack.status)) fail('INVALID_RESPONSE', 502)
        await assertCurrent(who, true); return markListingSource(ack, { source: 'legacy', access: 'owner', actorId: who.userId })
      }
    }
    requireAuth(who)
    const mapped = prepareManagedListingPayload(args.payload, { consent: args.consent })
    return mutate(normalized, { operation: editing ? 'update' : 'create', payload: mapped.payload, ...(!editing ? { publication: args.isDemo ? 'example' : args.publication ?? 'published' } : {}), ...(mapped.consent ? { consent: mapped.consent } : {}) }, who, args)
  }
  async function legacyChange(id, found, change) {
    const who = found.identity
    if (!legacyOwner(found.row, who) || typeof legacyUpdate !== 'function') fail('FORBIDDEN', 403)
    let ack
    try { ack = await legacyUpdate({ id, ...change, identity: who }) } catch { throw error('LEGACY_UNAVAILABLE', 503) }
    if (rowId(ack) !== id || !STATES.has(ack.status) || (change.status && ack.status !== change.status)) fail('INVALID_RESPONSE', 502)
    await assertCurrent(who, true); return markListingSource(ack, { source: 'legacy', access: 'owner', actorId: who.userId })
  }
  async function updateStatus(id, status, options = {}) {
    const found = await identifySource(id), who = found.identity
    id = id.toLowerCase(); checkBound(id, who)
    if (found.source === 'legacy') return legacyChange(id, found, { status })
    const publication = status === 'completed' ? 'sold' : status
    const mapped = prepareManagedListingPayload({ listing_type: 'seller' }, { consent: options.consent })
    return mutate(id, { operation: 'status', publication, ...(mapped.consent ? { consent: mapped.consent } : {}) }, who, options)
  }
  async function updateFields(id, payload, options = {}) {
    const found = await identifySource(id), who = found.identity
    id = id.toLowerCase(); checkBound(id, who)
    if (found.source === 'legacy') return legacyChange(id, found, { payload })
    const mapped = prepareManagedListingPayload(payload, options)
    return mutate(id, { operation: 'update', payload: mapped.payload, ...(mapped.consent ? { consent: mapped.consent } : {}) }, who, options)
  }
  return Object.freeze({ identifySource, loadListingForEdit, listPublic, listOwner, getDetail, saveListing, updateStatus, updateFields })
}
