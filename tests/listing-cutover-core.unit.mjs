import test from 'node:test'
import assert from 'node:assert/strict'
import { createListingCutoverClient, managedPublicToListing, prepareManagedListingPayload } from '../src/lib/listingCutoverCore.js'
import { copyListingSource, getListingSource, isManagedOwner, markListingSource } from '../src/lib/listingSource.js'
import { TERMS_VERSION } from '../src/lib/listingTerms.js'

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
const OLD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', MANAGED = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const currentTime = '2026-12-08T04:00:00.000Z'
const makeError = (code, status = 0) => Object.assign(new Error('safe test error'), { code, status })
const owner = (id = MANAGED, version = 0) => ({ id, listing_type: 'seller', status: 'published', title: '본인 입력', updated_at: currentTime, revision: version })
const publicDTO = (id = MANAGED, dealType = 'both') => ({ id, listingType: 'landlord', status: 'published', title: '상가', regionLabel: '서울 마포구', imageUrls: [], deposit: 0, dealType })
const legacy = (overrides = {}) => ({ id: OLD, listing_type: 'seller', status: 'published', user_id: A, device_id: 'device-a', title: '기존 입력', updated_at: currentTime, ...overrides })

function setup(overrides = {}) {
  const calls = [], state = { identity: { userId: A, deviceId: 'device-a' }, old: null, oldPublic: [], oldOwner: [], version: 0, write: null }
  let sequence = 0
  const transport = {
    async listPublic(filters) { calls.push(['public.list', structuredClone(filters)]); return { rows: [], nextCursor: null } },
    async getPublic(id) { calls.push(['public.get', id]); return publicDTO(id) },
    async execute(command, options) {
      calls.push([command.operation, structuredClone(command), options])
      if (command.operation === 'owner.get') return owner(command.listingId, state.version)
      if (command.operation === 'owner.list') return { rows: [owner(MANAGED, state.version)], nextCursor: null }
      if (state.write) return state.write(command, options)
      const next = command.operation === 'create' ? 0 : ++state.version
      return { id: command.listingId, status: command.publication ?? 'published', updated_at: currentTime, revision: next }
    },
  }
  const legacyReader = {
    async find(id) { calls.push(['legacy.find', id]); return state.old },
    async listPublic() { calls.push(['legacy.public']); return state.oldPublic },
    async listOwner(identity, filters) { calls.push(['legacy.owner', identity, filters]); return state.oldOwner },
  }
  const dependencies = {
    transport, legacyReader,
    async legacyPersistence(args) { calls.push(['legacy.save', args]); return { id: args.editingListingId, status: 'published', updated_at: currentTime } },
    async legacyUpdate(args) { calls.push(['legacy.update', args]); return { id: args.id, status: args.status ?? 'published', updated_at: currentTime } },
    getIdentity: async () => state.identity,
    createId: () => 'dddddddd-dddd-4ddd-8ddd-' + String(++sequence).padStart(12, '0'),
    ...overrides,
  }
  const client = createListingCutoverClient(dependencies)
  return { client, state, calls, transport, legacyReader }
}
const createArgs = () => ({ creationId: NEW, payload: { listing_type: 'seller', title: '공통 등록', deposit: 0 }, consent: { accepted: true, version: TERMS_VERSION } })

test('public mapper preserves only supplied values, zero and null, without private identity or fake recency', () => {
  const input = { ...publicDTO(), monthlyRent: null }
  const row = managedPublicToListing(input)
  assert.equal(row.deposit, 0); assert.equal(row.monthly_rent, null)
  for (const field of ['created_at', 'views', 'latitude', 'shop_name', 'user_id', 'device_id', 'ai_draft']) assert.equal(Object.hasOwn(row, field), false)
  assert.deepEqual(getListingSource(row).publicDTO, input)
  assert.equal(isManagedOwner(row, A), false)
  const copied = copyListingSource({ ...row }, row)
  assert.equal(getListingSource(copied).source, 'managed')
  assert.throws(() => managedPublicToListing({ ...input, user_id: A }), error => error.code === 'INVALID_RESPONSE')
})

test('form mapper separates consent and explicitly discards derived claims while keeping business number as input', () => {
  const input = { listing_type: 'seller', deposit: 0, monthly_rent: '', area: '33.5', floor: 'B1', business_number: '0000000000', photos_added: true, sales_proof: true, cap_rate: 10, autofill: { trusted: true }, owner_nickname: '입력', bizno_verified_at: currentTime, terms_version: TERMS_VERSION, terms_agreed_at: currentTime, review_choices: { confirmedAt: currentTime, editedCount: 0 } }
  const result = prepareManagedListingPayload(input)
  assert.deepEqual(result.consent, { accepted: true, version: TERMS_VERSION })
  assert.equal(result.payload.deposit, 0); assert.equal(result.payload.monthly_rent, null); assert.equal(result.payload.area, 33.5); assert.equal(result.payload.floor, 'B1')
  assert.equal(result.payload.business_number, input.business_number)
  assert.deepEqual(result.payload.review_choices, input.review_choices)
  assert.equal(result.excludedClaims.length, 8)
  for (const field of result.excludedClaims) assert.equal(Object.hasOwn(result.payload, field), false)
  for (const value of [-1, NaN, Infinity, '-1', 'NaN']) assert.throws(() => prepareManagedListingPayload({ deposit: value }))
  assert.throws(() => prepareManagedListingPayload({ user_id: A }))
  assert.equal(prepareManagedListingPayload({ title: '입력', terms_version: TERMS_VERSION }).consent, undefined)
  assert.throws(() => prepareManagedListingPayload({ title: '입력' }, { consent: { accepted: true, version: 'old' } }))
})

for (const status of [401, 403, 503]) test('readiness ' + status + ' closes before any legacy request', async () => {
  const fixture = setup()
  fixture.transport.listPublic = async () => { throw makeError('CUTOVER_REQUIRED', status) }
  fixture.state.old = legacy()
  await assert.rejects(fixture.client.getDetail(OLD), error => error.status === status)
  assert.equal(fixture.calls.some(call => call[0].startsWith('legacy.')), false)
})

test('positive legacy source precedes deliberate old edit while null source only permits managed owner read', async () => {
  const fixture = setup(); fixture.state.old = legacy()
  const old = await fixture.client.loadListingForEdit(OLD)
  assert.equal(getListingSource(old.row).source, 'legacy')
  assert.equal(fixture.calls[0][0], 'public.list'); assert.equal(fixture.calls[1][0], 'legacy.find')
  await fixture.client.saveListing({ editingListingId: OLD, payload: { title: '기존 수정' } })
  assert.equal(fixture.calls.filter(call => call[0] === 'legacy.save').length, 1)
  fixture.state.old = null
  const managed = await fixture.client.loadListingForEdit(MANAGED)
  assert.equal(isManagedOwner(managed.row, A), true)
  const request = fixture.calls.find(call => call[0] === 'owner.get')
  assert.deepEqual(request[2], { expectedActorId: A })
})

test('legacy read error never selects API and forbidden managed owner never tries legacy persistence', async () => {
  const first = setup(); first.legacyReader.find = async () => { throw new Error('private SQL') }
  await assert.rejects(first.client.loadListingForEdit(OLD), error => error.code === 'LEGACY_UNAVAILABLE' && !error.message.includes('private SQL'))
  assert.equal(first.calls.some(call => call[0] === 'owner.get'), false)
  const second = setup(); second.transport.execute = async () => { throw makeError('FORBIDDEN', 403) }
  const denied = await second.client.loadListingForEdit(MANAGED)
  assert.equal(denied.denied, true)
  assert.equal(second.calls.some(call => call[0] === 'legacy.save'), false)
})

test('managed detail permits separate public purpose after owner403 but never hides network/Auth failures', async () => {
  const fixture = setup(); fixture.transport.execute = async () => { throw makeError('FORBIDDEN', 403) }
  assert.equal(getListingSource(await fixture.client.getDetail(MANAGED)).access, 'public')
  assert.equal(fixture.calls.filter(call => call[0] === 'public.get').length, 1)
  for (const failure of [makeError('AUTH_REQUIRED', 401), makeError('BACKEND_UNAVAILABLE', 503), makeError('NETWORK_ERROR')]) {
    const other = setup(); other.transport.execute = async () => { throw failure }
    await assert.rejects(other.client.getDetail(MANAGED), error => error === failure)
    assert.equal(other.calls.filter(call => call[0] === 'public.get').length, 0)
  }
})

test('new saves use API only and repeated exact request still reaches server instead of returning a local receipt', async () => {
  const fixture = setup(), args = createArgs()
  const first = await fixture.client.saveListing(args), second = await fixture.client.saveListing(args)
  assert.equal(first.id, NEW); assert.equal(second.id, NEW)
  const writes = fixture.calls.filter(call => call[0] === 'create')
  assert.equal(writes.length, 2); assert.deepEqual(writes[0][1], writes[1][1])
  assert.deepEqual(writes[0][2], { expectedActorId: A })
  assert.equal(fixture.calls.some(call => call[0].startsWith('legacy.')), false)
  await assert.rejects(fixture.client.saveListing({ payload: args.payload }), error => error.code === 'INVALID_REQUEST')
})

test('unknown write keeps one command, blocks changed input and same creation ID across actor changes', async () => {
  const fixture = setup(), args = createArgs()
  fixture.state.write = async () => { throw makeError('TIMEOUT') }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'TIMEOUT')
  await assert.rejects(fixture.client.saveListing({ ...args, payload: { ...args.payload, title: '다른 내용' } }), error => error.code === 'REQUEST_CHANGED')
  fixture.state.identity = { userId: B, deviceId: 'device-b' }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'ACTOR_CHANGED')
  fixture.state.identity = { userId: A, deviceId: 'device-a' }; fixture.state.write = null
  await fixture.client.saveListing(args)
  const writes = fixture.calls.filter(call => call[0] === 'create')
  assert.equal(writes.length, 2); assert.deepEqual(writes[0][1], writes[1][1])
})

test('actor switch after server acknowledgement returns no A success in the B screen and preserves A request', async () => {
  const fixture = setup(), args = createArgs()
  fixture.state.write = async command => { fixture.state.identity = { userId: B, deviceId: 'device-b' }; return { id: command.listingId, status: 'published', updated_at: currentTime, revision: 0 } }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'ACTOR_CHANGED')
  fixture.state.identity = { userId: A, deviceId: 'device-a' }; fixture.state.write = null
  await fixture.client.saveListing(args)
  const writes = fixture.calls.filter(call => call[0] === 'create')
  assert.deepEqual(writes[0][1], writes[1][1])
})

test('transport ACCOUNT_CHANGED during an uncertain retry preserves the original command and blocks replacement input', async () => {
  const fixture = setup(), args = createArgs()
  fixture.state.write = async () => { throw makeError('TIMEOUT') }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'TIMEOUT')
  fixture.state.write = async () => {
    fixture.state.identity = { userId: B, deviceId: 'device-b' }
    throw makeError('ACCOUNT_CHANGED', 409)
  }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'ACCOUNT_CHANGED')
  fixture.state.identity = { userId: A, deviceId: 'device-a' }
  await assert.rejects(fixture.client.saveListing({ ...args, payload: { ...args.payload, title: '미확정 입력 교체' } }), error => error.code === 'REQUEST_CHANGED')
  fixture.state.identity = { userId: B, deviceId: 'device-b' }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'ACTOR_CHANGED')
  fixture.state.identity = { userId: A, deviceId: 'device-a' }; fixture.state.write = null
  await fixture.client.saveListing(args)
  const writes = fixture.calls.filter(call => call[0] === 'create')
  assert.equal(writes.length, 3)
  for (const call of writes) assert.deepEqual(call[1], writes[0][1])
})

test('changed updates use latest confirmed revision and a distinct request; completed explicitly maps to sold', async () => {
  const fixture = setup(); fixture.state.version = 2
  await fixture.client.loadListingForEdit(MANAGED)
  await fixture.client.saveListing({ editingListingId: MANAGED, payload: { title: '수정1' } })
  await fixture.client.saveListing({ editingListingId: MANAGED, payload: { title: '수정2' } })
  await fixture.client.updateStatus(MANAGED, 'completed')
  const writes = fixture.calls.filter(call => ['update', 'status'].includes(call[0]))
  assert.deepEqual(writes.map(call => call[1].expectedRevision), [2, 3, 4])
  assert.equal(new Set(writes.map(call => call[1].requestId)).size, 3)
  assert.equal(writes.at(-1)[1].publication, 'sold')
})

test('revision conflict cannot auto-rebase a stale edit until explicit owner reload', async () => {
  const fixture = setup(); fixture.state.version = 1
  await fixture.client.loadListingForEdit(MANAGED)
  fixture.state.write = async () => { throw makeError('REVISION_CONFLICT', 409) }
  const args = { editingListingId: MANAGED, payload: { title: '내 변경' } }
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'REVISION_CONFLICT')
  await assert.rejects(fixture.client.saveListing(args), error => error.code === 'REVISION_REQUIRED')
  fixture.state.version = 8; fixture.state.write = null
  await fixture.client.loadListingForEdit(MANAGED); await fixture.client.saveListing(args)
  assert.equal(fixture.calls.filter(call => call[0] === 'update').at(-1)[1].expectedRevision, 8)
})

test('guest device rows remain explicit old owner reads but new managed writes require login', async () => {
  const fixture = setup(); fixture.state.identity = { userId: null, deviceId: 'device-a' }; fixture.state.oldOwner = [legacy({ user_id: null })]
  const rows = await fixture.client.listOwner()
  assert.equal(rows.length, 1); assert.equal(getListingSource(rows[0]).source, 'legacy')
  assert.equal(fixture.calls.some(call => call[0] === 'owner.list'), false)
  await assert.rejects(fixture.client.saveListing(createArgs()), error => error.code === 'AUTH_REQUIRED')
})

test('all managed pages are collected before both-inclusive client filter and legacy rows join', async () => {
  const fixture = setup(); fixture.state.oldPublic = [legacy({ listing_type: 'landlord', deal_type: 'sale' })]
  fixture.transport.listPublic = async filters => {
    fixture.calls.push(['public.list', filters])
    if (filters.limit === 1) return { rows: [], nextCursor: null }
    assert.equal(filters.dealType, undefined)
    return filters.cursor ? { rows: [publicDTO(NEW, 'lease')], nextCursor: null } : { rows: [publicDTO(MANAGED, 'both')], nextCursor: MANAGED }
  }
  const rows = await fixture.client.listPublic({ listingType: 'landlord', dealType: 'lease' })
  assert.deepEqual(rows.map(row => row.id), [MANAGED, NEW])
  assert.equal(rows.some(row => Object.hasOwn(row, 'created_at')), false)
  assert.equal(fixture.calls.filter(call => call[0] === 'public.list').length, 3)
})

test('one source failure, duplicate ID or cyclic cursor cannot become a successful partial list', async () => {
  const fixture = setup(); fixture.legacyReader.listPublic = async () => { throw new Error('failed old catalog') }
  await assert.rejects(fixture.client.listPublic(), error => error.code === 'LEGACY_UNAVAILABLE')
  const duplicate = setup(); duplicate.state.oldPublic = [legacy({ id: MANAGED })]
  duplicate.transport.listPublic = async filters => filters.limit === 1 ? { rows: [], nextCursor: null } : { rows: [publicDTO()], nextCursor: null }
  await assert.rejects(duplicate.client.listPublic(), error => error.code === 'SOURCE_CONFLICT')
  const cycle = setup(); let page = 0
  cycle.transport.listPublic = async filters => filters.limit === 1 ? { rows: [], nextCursor: null } : { rows: page++ ? [] : [publicDTO()], nextCursor: MANAGED }
  await assert.rejects(cycle.client.listPublic(), error => error.code === 'INVALID_RESPONSE')
})

test('known managed rows never downgrade to positive legacy source or direct writes', async () => {
  const fixture = setup()
  await fixture.client.loadListingForEdit(MANAGED)
  fixture.state.old = legacy({ id: MANAGED })
  await assert.rejects(fixture.client.saveListing({ editingListingId: MANAGED, payload: { title: '우회 금지' } }), error => error.code === 'SOURCE_CONFLICT')
  assert.equal(fixture.calls.some(call => call[0] === 'legacy.save'), false)
})

test('source tagging is non-enumerable provenance and an ordinary row cannot prove managed ownership', () => {
  const row = owner()
  assert.equal(isManagedOwner(row, A), false)
  markListingSource(row, { source: 'managed', actorId: A, revision: 0 })
  assert.equal(isManagedOwner(row, A), true); assert.equal(isManagedOwner(row, B), false)
  assert.equal(Object.hasOwn(row, 'actorId'), false); assert.equal(Object.hasOwn(row, 'source'), false)
  assert.equal(isManagedOwner({ ...row }, A), false)
  assert.equal(isManagedOwner(copyListingSource({ ...row }, row), A), true)
})

test('legacy account owner takes precedence over same-device fallback for load, list and writes', async () => {
  const fixture = setup(); fixture.state.old = legacy({ user_id: B }); fixture.state.oldOwner = [fixture.state.old]
  assert.equal((await fixture.client.loadListingForEdit(OLD)).denied, true)
  await assert.rejects(fixture.client.listOwner(), error => error.code === 'FORBIDDEN')
  await assert.rejects(fixture.client.saveListing({ editingListingId: OLD, payload: { title: '타인 변경' } }), error => error.code === 'FORBIDDEN')
  await assert.rejects(fixture.client.updateStatus(OLD, 'hidden'), error => error.code === 'FORBIDDEN')
  assert.equal(fixture.calls.some(call => ['legacy.save', 'legacy.update'].includes(call[0])), false)
})

test('an actor change during owner read cannot attach A owner proof to a B view', async () => {
  const fixture = setup(), response = owner()
  fixture.transport.execute = async () => { fixture.state.identity = { userId: B, deviceId: 'device-b' }; return response }
  await assert.rejects(fixture.client.loadListingForEdit(MANAGED), error => error.code === 'ACTOR_CHANGED')
  assert.equal(getListingSource(response), null)
})

test('malformed readiness and a managed ID returned by a wrong legacy client fail closed', async () => {
  const malformed = setup(); malformed.transport.listPublic = async () => ({ rows: [{}], nextCursor: null })
  await assert.rejects(malformed.client.identifySource(OLD), error => error.code === 'INVALID_RESPONSE')
  assert.equal(malformed.calls.some(call => call[0] === 'legacy.find'), false)
  const mixed = setup(); mixed.transport.listPublic = async () => ({ rows: [publicDTO()], nextCursor: null }); mixed.state.old = legacy({ id: MANAGED })
  await assert.rejects(mixed.client.identifySource(MANAGED), error => error.code === 'SOURCE_CONFLICT')
})


test('submit captures actor before asynchronous preparation; changed actor cannot create a binding or write', async () => {
  const f = setup()
  f.state.identity = { userId: B, deviceId: 'device-b' }
  await assert.rejects(f.client.saveListing({ ...createArgs(), expectedActorId: A }), error => error.code === 'ACTOR_CHANGED')
  assert.equal(f.calls.some(call => call[0] === 'create'), false)
  f.state.identity = { userId: A, deviceId: 'device-a' }
  assert.equal((await f.client.saveListing({ ...createArgs(), expectedActorId: A })).id, NEW)
})
test('photo contract refuses excess photos without silently truncating input', () => {
  const photos = Array.from({ length: 5 }, (_, n) => 'https://example.test/' + n + '.jpg')
  assert.throws(() => prepareManagedListingPayload({ image_urls: photos }), error => error.code === 'PHOTO_LIMIT')
  assert.equal(photos.length, 5)
  assert.equal(prepareManagedListingPayload({ image_urls: photos.slice(0, 4) }).payload.image_urls.length, 4)
})

test('레거시 상세: 소유자가 아니면 마스킹된 공개용 행만, 소유자는 원본 행', async () => {
  const visitor = setup()
  visitor.state.old = legacy({ user_id: B, title: '원본 비공개 제목', shop_name: '원본 상호', visibility: 'quiet' })
  visitor.legacyReader.findPublic = async id => { visitor.calls.push(['legacy.findPublic', id]); return { id, listing_type: 'seller', status: 'published', visibility: 'quiet', title: null, shop_name: null } }
  const masked = await visitor.client.getDetail(OLD)
  assert.equal(masked.shop_name, null)
  assert.equal(masked.title, null)
  assert.ok(visitor.calls.some(call => call[0] === 'legacy.findPublic'))
  assert.equal(getListingSource(masked).access, 'public')

  const mine = setup()
  mine.state.old = legacy({ user_id: A, title: '내 원본 제목' })
  mine.legacyReader.findPublic = async () => { throw new Error('소유자는 공개용 행을 읽지 않는다') }
  const own = await mine.client.getDetail(OLD)
  assert.equal(own.title, '내 원본 제목')
  assert.equal(getListingSource(own).access, 'owner')
})

test('레거시 상세: 공개용 행이 없으면 원본 행을 대신 내보내지 않는다', async () => {
  const fixture = setup()
  fixture.state.old = legacy({ user_id: B, shop_name: '원본 상호' })
  fixture.legacyReader.findPublic = async () => null
  await assert.rejects(fixture.client.getDetail(OLD), error => error.status === 404)
})
