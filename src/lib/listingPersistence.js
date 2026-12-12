// Development-period shared write contract. This client adapter is not authorization:
// account ownership and public projections still require the documented server/RLS cutover.
export const LISTING_MUTABLE_FIELDS = Object.freeze([
  'listing_type', 'deal_type', 'address', 'address_detail', 'shop_name', 'shop_name_public',
  'title', 'floor', 'area', 'deposit', 'monthly_rent', 'maintenance', 'transfer_fee',
  'transfer_type', 'monthly_sales', 'biz_type', 'category_main', 'category_sub', 'ksic_code',
  'is_franchise', 'franchise_brand_id', 'franchise_brand_name', 'ai_draft', 'review_choices',
  'edited_texts', 'photos_added', 'image_urls', 'interior_image_urls', 'exterior_image_urls',
  'sales_proof', 'facilities', 'facility_age', 'spot_frontage', 'spot_parking', 'spot_visibility',
  'item_visibility', 'business_number', 'bizno_verified_at', 'owner_nickname',
  'bjd_code', 'postal_code', 'building_name', 'use_approval_date', 'main_purpose', 'autofill',
  'latitude', 'longitude', 'show_map', 'terms_agreed_at', 'terms_version', 'sale_price',
  'cap_rate', 'occupancy', 'recommended_biz', 'extras', 'interior_state',
  'remaining_facilities', 'prev_biz', 'building_facilities',
  'business_region', 'biz_category', 'biz_tagline', 'biz_tags', 'biz_solutions', 'biz_settings',
  'biz_founded', 'biz_phone', 'biz_services', 'biz_service_areas', 'biz_nationwide',
  'biz_remote', 'biz_projects', 'biz_logo_url', 'published_at',
])
const MUTABLE = new Set(LISTING_MUTABLE_FIELDS)
// Only geocoded coordinates may be omitted for an older development schema.
// User input, map privacy, agreement evidence and business fields must not disappear.
const OPTIONAL = new Set(['latitude', 'longitude'])
const RESULT_COLUMNS = 'id,status,updated_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cloneJson(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (Array.isArray(value)) return value.map(cloneJson)
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneJson(item)]))
  }
  throw new Error('저장할 값의 형식을 확인해 주세요.')
}

export function validateListingPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(payload))) {
    throw new Error('매물의 저장 내용을 확인해 주세요.')
  }
  for (const key of Object.keys(payload)) {
    if (!MUTABLE.has(key)) throw new Error(`직접 변경할 수 없는 저장 항목입니다: ${key}`)
  }
  if (payload.listing_type !== undefined && !['seller', 'landlord', 'business'].includes(payload.listing_type)) {
    throw new Error('등록 유형을 확인해 주세요.')
  }
  if (payload.deal_type !== undefined && payload.deal_type !== null && !['lease', 'sale', 'both'].includes(payload.deal_type)) {
    throw new Error('거래 유형을 확인해 주세요.')
  }
  // Existing verification/date/nickname fields are retained for compatibility only;
  // they are client assertions, never trusted verification or account ownership.
  return cloneJson(payload)
}

function optionalMissingColumn(error, row) {
  let match
  if (error?.code === 'PGRST204') {
    match = /^Could not find the '([a-z_]+)' column of 'listings' in the schema cache\.?$/.exec(error.message ?? '')
  } else if (error?.code === '42703') {
    match = /^(?:column "([a-z_]+)"(?: of relation "listings")?|column listings\.([a-z_]+)) does not exist\.?$/.exec(error.message ?? '')
  }
  const field = match?.[1] ?? match?.[2]
  return field && OPTIONAL.has(field) && Object.hasOwn(row, field) ? field : null
}

function writeError(error) {
  const failure = new Error(error?.message || '매물을 저장하지 못했습니다.')
  if (error?.code) failure.code = error.code
  return failure
}

function savedResult(data, expectedId) {
  if (!data || Array.isArray(data) || data.id !== expectedId || typeof data.status !== 'string' || !data.status) {
    throw new Error('저장된 매물을 확인하지 못했습니다. 작성한 내용을 유지한 채 다시 확인해 주세요.')
  }
  return { id: data.id, status: data.status, updated_at: data.updated_at ?? null }
}

function comparable(value) {
  if (Array.isArray(value)) return value.map(comparable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, comparable(value[key])]))
  return value
}
const TIMESTAMPS = new Set(['terms_agreed_at', 'bizno_verified_at', 'published_at'])
function sameValue(a, b, key) {
  // Postgres may return +00:00 for an ISO timestamp submitted with Z.
  if (TIMESTAMPS.has(key) && typeof a === 'string' && typeof b === 'string') {
    const left = Date.parse(a), right = Date.parse(b)
    if (Number.isFinite(left) && Number.isFinite(right)) return left === right
  }
  return JSON.stringify(comparable(a)) === JSON.stringify(comparable(b))
}

/** Pure injected adapter; createId supplies a new UUID unless caller retains creationId.
 * Reusing an explicit creationId permits an exact duplicate confirmation, never an upsert.
 * A failed/ambiguous network write is not retried automatically.
 */
export function createListingPersistence({ client, getIdentity, createId, now = () => new Date().toISOString() }) {
  return async function saveListing({ payload, editingListingId, isDemo = false, creationId }) {
    const values = validateListingPayload(payload)
    const editing = Boolean(editingListingId)
    const id = editing ? editingListingId : creationId ?? createId?.()
    if (!id || typeof id !== 'string' || (!editing && !UUID.test(id))) throw new Error('등록 식별자를 확인해 주세요.')
    let row
    if (editing) {
      row = { ...values, updated_at: now() }
    } else {
      const identity = await getIdentity()
      row = {
        ...values, listing_type: values.listing_type ?? 'seller', id,
        user_id: identity?.userId ?? null, device_id: identity?.deviceId ?? null,
        status: isDemo ? 'example' : 'published',
      }
    }
    const omittedFields = []
    const result = data => ({ ...savedResult(data, id), ...(omittedFields.length ? { omittedFields: [...omittedFields] } : {}) })
    for (;;) {
      const query = editing
        ? client.from('listings').update(row).eq('id', id)
        : client.from('listings').insert(row)
      const { data, error } = await query.select(RESULT_COLUMNS).single()
      if (!error) return result(data)
      const missing = optionalMissingColumn(error, row)
      if (missing) {
        const next = { ...row }
        delete next[missing]
        row = next
        omittedFields.push(missing)
        continue
      }
      if (!editing && creationId && error.code === '23505') {
        const columns = [...new Set([...Object.keys(row), 'updated_at'])].join(',')
        const existing = await client.from('listings').select(columns).eq('id', id).single()
        if (existing.error) throw writeError(existing.error)
        if (!existing.data || Array.isArray(existing.data) ||
            !Object.keys(row).every(key => sameValue(existing.data[key], row[key], key))) {
          throw new Error('같은 등록 식별자의 내용이 다릅니다. 기존 매물을 덮어쓰지 않았습니다.')
        }
        return result(existing.data)
      }
      throw writeError(error)
    }
  }
}
