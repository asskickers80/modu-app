/** Browser-only protocol double. No live DB/API/identity isolation claim. */
export const TEST_ACTOR = '597ce947-edaf-4fae-a171-47d40b10091e'
export const OTHER_ACTOR = '6a766ddc-34fe-4b6e-98de-51fc73cec74b'
const RAW = 'https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1/listings*'
const copy = value => JSON.parse(JSON.stringify(value))
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const publicStates = new Set(['published', 'negotiating'])
const timestamp = revision => new Date(Date.UTC(2026, 11, 8, 0, 0, revision)).toISOString()
function ownerRow(row) {
  const { ownerId, user_id, device_id, ...safe } = row // eslint-disable-line no-unused-vars
  return copy(safe)
}
function publicRow(row) {
  const province = String(row.address ?? '').trim().split(/\s+/).slice(0, 2).join(' ')
  const kind = row.listing_type === 'business' ? '업체' : row.listing_type === 'landlord' ? '상가' : '양도 매물'
  const dto = { id: row.id, listingType: row.listing_type, status: row.status, title: [province, kind].filter(Boolean).join(' '), regionLabel: province, imageUrls: [] }
  for (const [source, target] of [['area', 'area'], ['deposit', 'deposit'], ['monthly_rent', 'monthlyRent'], ['transfer_fee', 'transferFee'], ['sale_price', 'salePrice']]) dto[target] = typeof row[source] === 'number' ? row[source] : null
  if (row.deal_type) dto.dealType = row.deal_type
  return dto
}
/** Installs explicit API/legacy mocks, including a network guard. setActor changes
 * the mock server identity only; specs must change the browser session separately.
 * Seed rows carry ownerId internally; identity fields never enter owner/public DTOs.
 */
export async function installListingCutoverMock(page, { actorId = TEST_ACTOR, rows = [], legacyRows = [] } = {}) {
  const store = new Map(rows.map(input => {
    const row = { revision: 0, updated_at: timestamp(0), status: 'published', ...copy(input) }
    row.ownerId ??= row.user_id ?? actorId
    return [row.id, row]
  }))
  const commands = [], writes = [], rawWrites = [], receipts = new Map(), failures = [], pauses = []
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : json(route, []))
  await page.route('**/api/**', route => /\.m?js$/.test(new URL(route.request().url()).pathname) ? route.fallback() : json(route, { error: 'Unmocked local API' }, 503)) // dev 서버의 /api/*.js 소스 모듈은 API가 아니다
  await page.route(RAW, route => {
    const request = route.request(), url = new URL(request.url())
    if (request.method() !== 'GET') { rawWrites.push({ method: request.method(), body: request.postDataJSON() }); return json(route, { code: '42501' }, 403) }
    const id = url.searchParams.get('id')?.replace(/^eq\./, '')
    const type = url.searchParams.get('listing_type')?.replace(/^eq\./, '')
    const available = legacyRows.filter(row => (!id || row.id === id) && (!type || row.listing_type === type))
    return json(route, id ? available[0] ?? null : available)
  })
  await page.route('**/functions/v1/listings-core*', async route => {
    const command = copy(route.request().postDataJSON()), requestActor = actorId
    commands.push(command)
    const writing = ['create', 'update', 'status'].includes(command.operation)
    if (writing) writes.push(command)
    const failureIndex = failures.findIndex(item => !item.operation || item.operation === command.operation)
    const failure = failureIndex < 0 ? null : failures[failureIndex].persist ? failures[failureIndex] : failures.splice(failureIndex, 1)[0]
    let status = 200
    let result
    const denied = (code, http = 403) => { status = http; return { ok: false, version: 1, error: { code, message: code } } }
    if (failure && !failure.afterCommit) result = denied(failure.code, failure.status)
    else {
      const row = store.get(command.listingId)
      const canOwn = row && requestActor && row.ownerId === requestActor && row.status !== 'deleted'
      const receiptKey = requestActor + ':' + command.requestId
      const receipt = receipts.get(receiptKey)
      const output = { ok: true, version: 1, operation: command.operation, ...(command.requestId ? { requestId: command.requestId } : {}) }
      if (!command.operation.startsWith('public.') && !requestActor) result = denied('UNAUTHENTICATED', 401)
      else if (command.operation === 'owner.get') result = canOwn ? { ...output, row: ownerRow(row) } : denied('FORBIDDEN')
      else if (command.operation === 'public.get') result = row && publicStates.has(row.status) ? { ...output, row: publicRow(row) } : denied('NOT_FOUND', 404)
      else if (command.operation.endsWith('.list')) {
        const filters = command.filters ?? {}
        const eligible = [...store.values()].filter(item => command.operation === 'owner.list' ? item.ownerId === requestActor && item.status !== 'deleted' : publicStates.has(item.status)).filter(item => (!filters.listingType || item.listing_type === filters.listingType) && (!filters.status || item.status === filters.status)).sort((a, b) => a.id.localeCompare(b.id))
        const offset = filters.cursor ? Number(filters.cursor) : 0, limit = filters.limit ?? 30
        const selected = eligible.slice(offset, offset + limit)
        result = { ...output, rows: selected.map(command.operation === 'public.list' ? publicRow : ownerRow), nextCursor: offset + limit < eligible.length ? String(offset + limit) : null }
      } else if (writing && receipt) {
        result = receipt.signature === JSON.stringify(command) ? copy(receipt.result) : denied('REQUEST_CONFLICT', 409)
      } else if (command.operation === 'create' && row) result = denied('CONFLICT', 409)
      else if (command.operation !== 'create' && !canOwn) result = denied('FORBIDDEN')
      else if (command.operation !== 'create' && command.expectedRevision !== row.revision) result = denied('REVISION_CONFLICT', 409)
      else if (['create', 'status'].includes(command.operation) && publicStates.has(command.publication) && command.consent?.accepted !== true) result = denied('CONSENT_REQUIRED', 400)
      else {
        const revision = command.operation === 'create' ? 0 : row.revision + 1
        const saved = { ...(row ?? {}), ...(command.payload ?? {}), id: command.listingId, ownerId: requestActor, revision, updated_at: timestamp(revision), status: command.operation === 'update' ? row.status : command.publication }
        store.set(saved.id, saved)
        result = { ...output, row: { id: saved.id, status: saved.status, revision, updated_at: saved.updated_at } }
        receipts.set(receiptKey, { signature: JSON.stringify(command), result: copy(result) })
        status = command.operation === 'create' ? 201 : 200
      }
      if (failure?.afterCommit && result.ok) result = denied(failure.code, failure.status)
    }
    const pauseIndex = pauses.findIndex(item => item.operation === command.operation)
    if (pauseIndex >= 0) { const pause = pauses.splice(pauseIndex, 1)[0]; pause.reach(copy(command)); await pause.released }
    return json(route, result, status)
  })
  return {
    store, commands, writes, rawWrites,
    setActor(id) { actorId = id },
    failNext({ operation, code = 'BACKEND_UNAVAILABLE', status = 503, afterCommit = false, persist = false } = {}) { failures.push({ operation, code, status, afterCommit, persist }) },
    clearFailures() { failures.length = 0 },
    pauseNext(operation) {
      let reach, release
      const reached = new Promise(resolve => { reach = resolve })
      const released = new Promise(resolve => { release = resolve })
      pauses.push({ operation, reach, released })
      return { reached, release }
    },
  }
}
