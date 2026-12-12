/** Shared HTTP transport. Selecting this transport never falls back to direct DB access. */
export class ListingServerError extends Error {
  constructor(code, message, status = 0) {
    super(message)
    this.name = 'ListingServerError'
    this.code = code
    this.status = status
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OPERATIONS = new Set(['public.list', 'public.get', 'owner.get', 'owner.list', 'create', 'update', 'status'])
const STATES = new Set(['draft', 'example', 'published', 'negotiating', 'hidden', 'sold', 'completed', 'deleted'])
const fail = (code, message, status) => new ListingServerError(code, message, status)
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))
const revision = value => Number.isSafeInteger(value) && value >= 0
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
const validId = value => typeof value === 'string' && UUID.test(value)
const WRITES = new Set(['create', 'update', 'status'])

function checkedEndpoint(endpoint, trustedOrigins) {
  if (endpoint === '/api/listings') return endpoint
  let url
  try { url = new URL(endpoint) } catch { throw fail('INVALID_ENDPOINT', '공통 서버 주소를 확인해 주세요.') }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash ||
      !(url.pathname === '/api/listings' || (url.origin === 'https://edcqvmgqskeoegpqxlzy.supabase.co' && url.pathname === '/functions/v1/listings-core')) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) || !trustedOrigins.includes(url.origin)) {
    throw fail('INVALID_ENDPOINT', '허용된 공통 서버 주소가 아니에요.')
  }
  return url.href
}

const PUBLIC_KEYS = new Set(['id', 'listingType', 'status', 'title', 'shopName', 'categoryMain', 'categorySub', 'bizCategory', 'dealType', 'regionLabel', 'area', 'floor', 'deposit', 'monthlyRent', 'transferFee', 'salePrice', 'description', 'imageUrls', 'location'])
function publicImage(value) {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.host === 'edcqvmgqskeoegpqxlzy.supabase.co' &&
      !url.username && !url.password && !url.search && !url.hash && !/%(?:2f|5c)/i.test(url.pathname) &&
      /^\/storage\/v1\/object\/public\/Modu Apps\/listings\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(decodeURIComponent(url.pathname))
  } catch { return false }
}
function checkedPublicRow(row, id) {
  if (!plain(row) || !validId(row.id) || (id && row.id.toLowerCase() !== id.toLowerCase()) ||
      !['seller', 'landlord', 'business'].includes(row.listingType) || !['published', 'negotiating'].includes(row.status) ||
      Object.keys(row).some(key => !PUBLIC_KEYS.has(key)) || typeof row.title !== 'string' || row.title.length > 200 || typeof row.regionLabel !== 'string' || row.regionLabel.length > 100 ||
      [['shopName', 115], ['categoryMain', 64], ['categorySub', 64], ['bizCategory', 64], ['dealType', 16], ['description', 5000]].some(([key, max]) => Object.hasOwn(row, key) && (typeof row[key] !== 'string' || row[key].length > max)) ||
      (row.bizCategory !== undefined && !['consulting', 'interior', 'equipment', 'professional', 'finance', 'operations', 'marketing'].includes(row.bizCategory)) ||
      (row.dealType !== undefined && !['lease', 'sale', 'both'].includes(row.dealType)) ||
      !Array.isArray(row.imageUrls) || row.imageUrls.length > 20 || row.imageUrls.some(url => !publicImage(url)) ||
      ['area', 'floor', 'deposit', 'monthlyRent', 'transferFee', 'salePrice'].some(key => row[key] != null && (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || row[key] < 0))) {
    throw fail('INVALID_RESPONSE', '공개 자료의 반환 항목을 확인하지 못했어요.', 502)
  }
  if (row.location !== undefined) {
    const location = row.location
    if (!plain(location) || Object.keys(location).some(key => !['address', 'latitude', 'longitude'].includes(key)) ||
        typeof location.address !== 'string' || location.address.length > 200 || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) ||
        Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180) {
      throw fail('INVALID_RESPONSE', '공개 위치 정보를 확인하지 못했어요.', 502)
    }
  }
  return { ...row, id: row.id.toLowerCase() }
}

function checkedRow(row, id, { saved = false } = {}) {
  if (!plain(row) || !validId(row.id) || (id && row.id.toLowerCase() !== id.toLowerCase()) || !STATES.has(row.status) || !revision(row.revision) || !date(row.updated_at)) {
    throw fail('INVALID_RESPONSE', '저장된 자료의 응답을 확인하지 못했어요.', 502)
  }
  return saved ? { id: row.id.toLowerCase(), status: row.status, updated_at: row.updated_at, revision: row.revision } : { ...row, id: row.id.toLowerCase() }
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', abort)
    const abort = () => { cleanup(); reject(new Error('aborted')) }
    if (signal.aborted) { reject(new Error('aborted')); return }
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve(promise).then(value => {
      cleanup()
      if (signal.aborted) reject(new Error('aborted'))
      else resolve(value)
    }, error => { cleanup(); reject(error) })
  })
}
async function readResponse(response) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts = []
  let bytes = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > 524288) {
        await reader.cancel()
        throw fail('INVALID_RESPONSE', '공통 서버 응답이 너무 커요.', 502)
      }
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    return parts.join('')
  } finally { reader.releaseLock() }
}

/**
 * endpoint/trustedOrigins are application configuration, never query/user input.
 * Auth callback returns only the current access token; the server validates it with Auth.
 * No Supabase client, device ID, local user object, implicit retry or DB fallback is used here.
 */
export function createListingServerTransport({
  endpoint = '/api/listings', trustedOrigins = ['https://modu-web.vercel.app'],
  getAccessToken = async () => null, fetchImpl = globalThis.fetch, timeoutMs = 15000,
} = {}) {
  const target = checkedEndpoint(endpoint, trustedOrigins)
  if (typeof fetchImpl !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw fail('INVALID_CONFIG', '공통 서버 연결 설정을 확인해 주세요.')
  }
  async function execute(command, { signal, expectedActorId } = {}) {
    if (!plain(command) || command.version !== 1 || !OPERATIONS.has(command.operation)) {
      throw fail('INVALID_REQUEST', '요청 형식을 확인해 주세요.', 400)
    }
    let body
    try {
      body = JSON.stringify(command, (_key, value) => {
        if (['undefined', 'function', 'symbol', 'bigint'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))) throw new Error('invalid JSON')
        return value
      })
      command = JSON.parse(body)
      for (const key of ['listingId', 'requestId']) if (typeof command[key] === 'string') command[key] = command[key].toLowerCase()
      body = JSON.stringify(command)
    } catch { throw fail('INVALID_REQUEST', '저장할 값의 형식을 확인해 주세요.', 400) }
    if (new TextEncoder().encode(body).length > 131072) throw fail('INVALID_REQUEST', '요청 내용이 너무 커요.', 413)
    const writing = WRITES.has(command.operation)
    if ((writing && (!validId(command.requestId) || !validId(command.listingId))) ||
        (['update', 'status'].includes(command.operation) && !revision(command.expectedRevision))) {
      throw fail('INVALID_REQUEST', '등록 ID와 변경 버전을 확인해 주세요.', 400)
    }
    const needsAuth = !command.operation.startsWith('public.')
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal?.aborted) throw fail('CANCELLED', '요청을 취소했어요.')
    signal?.addEventListener('abort', abort, { once: true })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
    try {
      let token
      if (needsAuth) {
        try { token = await abortable(Promise.resolve().then(() => getAccessToken({ expectedActorId })), controller.signal) }
        catch (error) {
          if (controller.signal.aborted || error instanceof ListingServerError) throw error
          throw fail('AUTH_UNAVAILABLE', '로그인 상태를 확인하지 못했어요.', 503)
        }
        if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) throw fail('AUTH_REQUIRED', '로그인한 뒤 다시 시도해 주세요.', 401)
      }
      const response = await abortable(fetchImpl(target, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(needsAuth ? { Authorization: `Bearer ${token}` } : {}) },
        body, signal: controller.signal,
      }), controller.signal)
      if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
        throw fail('INVALID_RESPONSE', '공통 서버 응답을 확인하지 못했어요.', 502)
      }
      const text = await abortable(readResponse(response), controller.signal)
      if (text.length > 524288) throw fail('INVALID_RESPONSE', '공통 서버 응답이 너무 커요.', 502)
      let result
      try { result = JSON.parse(text) } catch { throw fail('INVALID_RESPONSE', '공통 서버 응답을 확인하지 못했어요.', 502) }
      if (!response.ok) {
        const code = typeof result?.error?.code === 'string' && /^[A-Z_]{1,64}$/.test(result.error.code) ? result.error.code : 'SERVER_ERROR'
        // Do not reflect arbitrary upstream/DB text, bearer tokens or private records into UI.
        const messages = {
          UNAUTHENTICATED: '로그인한 뒤 다시 시도해 주세요.', AUTH_REQUIRED: '로그인한 뒤 다시 시도해 주세요.', AUTH_UNAVAILABLE: '로그인 상태를 확인하지 못했어요.',
          FORBIDDEN: '현재 계정에서 처리할 수 없는 자료예요.', CONFLICT: '자료가 변경됐어요. 최신 내용을 확인해 주세요.',
          CUTOVER_REQUIRED: '공통 서버 연결을 준비 중이에요. 입력한 내용은 유지돼요.',
          INVALID_REQUEST: '입력한 내용과 요청 형식을 확인해 주세요.', INVALID_PAYLOAD: '저장할 항목과 값을 확인해 주세요.',
          CONSENT_REQUIRED: '공개 전에 등록 확인사항에 동의해 주세요.', INVALID_CONSENT: '현재 등록 확인사항에 동의해 주세요.',
          REVISION_CONFLICT: '다른 변경이 반영됐어요. 최신 내용을 확인해 주세요.', NOT_FOUND: '요청한 자료를 찾을 수 없어요.',
          OWNERSHIP_NOT_APPROVED: '소유권 확인이 필요한 자료예요.', ACCESS_REVOKED: '현재 계정에서 처리할 수 없는 자료예요.',
        }
        throw fail(code, messages[code] ?? '요청을 처리하지 못했어요. 입력한 내용은 유지돼요.', response.status)
      }
      if (result?.ok !== true || result.version !== 1 || result.operation !== command.operation ||
          (command.requestId && (!validId(result.requestId) || result.requestId.toLowerCase() !== command.requestId))) {
        throw fail('INVALID_RESPONSE', '공통 서버 응답을 확인하지 못했어요.', 502)
      }
      if (writing) {
        const saved = checkedRow(result.row, command.listingId, { saved: true })
        if (['create', 'status'].includes(command.operation) && saved.status !== (command.publication ?? 'draft')) throw fail('INVALID_RESPONSE', '저장된 공개 상태를 확인하지 못했어요.', 502)
        return saved
      }
      if (command.operation === 'owner.get') return checkedRow(result.row, command.listingId)
      if (command.operation === 'public.get') {
        return checkedPublicRow(result.row, command.listingId)
      }
      if (!Array.isArray(result.rows) || result.rows.some(row => !plain(row) || !validId(row.id)) ||
          !(result.nextCursor === null || typeof result.nextCursor === 'string')) {
        throw fail('INVALID_RESPONSE', '목록 응답을 확인하지 못했어요.', 502)
      }
      const rows = result.rows.map(row => command.operation === 'public.list' ? checkedPublicRow(row) : checkedRow(row))
      return { rows, nextCursor: result.nextCursor }
    } catch (error) {
      if (timedOut) throw fail('TIMEOUT', '응답을 확인하지 못했어요. 같은 요청 ID로 다시 확인해 주세요.')
      if (controller.signal.aborted) throw fail('CANCELLED', '요청을 취소했어요.')
      if (error instanceof ListingServerError) throw error
      throw fail('NETWORK_ERROR', '연결하지 못했어요. 입력한 내용은 유지돼요.')
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }
  return {
    execute,
    // payload is the strict server contract. Legacy verification/date fields must be
    // explicitly migrated by the caller, not silently stripped or trusted here.
    saveListing({ payload, editingListingId, creationId, requestId, expectedRevision, isDemo = false, publication = 'published', consent }, options) {
      const operation = editingListingId ? 'update' : 'create'
      const command = {
        version: 1, operation, listingId: editingListingId ?? creationId,
        requestId: requestId ?? (editingListingId ? undefined : creationId), payload,
        ...(editingListingId ? { expectedRevision } : { publication: isDemo ? 'example' : publication }),
        ...(consent ? { consent } : {}),
      }
      return execute(command, options)
    },
    async loadListingForEdit(listingId, options) {
      const row = await execute({ version: 1, operation: 'owner.get', listingId }, options)
      return { ok: true, row }
    },
    listPublic(filters = {}, options) { return execute({ version: 1, operation: 'public.list', filters }, options) },
    getPublic(listingId, options) { return execute({ version: 1, operation: 'public.get', listingId }, options) },
  }
}
