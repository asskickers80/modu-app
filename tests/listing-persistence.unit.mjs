import test from 'node:test'
import assert from 'node:assert/strict'
import { createListingPersistence, validateListingPayload } from '../src/lib/listingPersistence.js'

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const NOW = '2026-11-24T01:02:03.000Z'
const saved = (id = ID, status = 'published') => ({ data: { id, status, updated_at: NOW }, error: null })
const failure = (code, message) => ({ data: null, error: { code, message } })

function fixture(responses, identity = { userId: 'account-a', deviceId: 'device-a' }) {
  const calls = []
  let generated = 0
  const client = { from(table) {
    const call = { table, operation: 'read', filters: [] }
    calls.push(call)
    const query = {
      insert(row) { call.operation = 'insert'; call.row = row; return this },
      update(row) { call.operation = 'update'; call.row = row; return this },
      eq(field, value) { call.filters.push([field, value]); return this },
      select(columns) { call.columns = columns; return this },
      async single() {
        assert.ok(responses.length, 'unexpected DB attempt')
        const next = responses.shift()
        if (next instanceof Error) throw next
        return typeof next === 'function' ? next(call) : next
      },
    }
    return query
  } }
  const save = createListingPersistence({ client, getIdentity: async () => { if (identity instanceof Error) throw identity; return identity }, createId: () => { generated++; return ID }, now: () => NOW })
  return { save, calls, generated: () => generated }
}

const payload = { listing_type: 'seller', title: '입력 제목', deposit: '0', monthly_rent: null }

test('create returns confirmed UUID/state and preserves zero, null and injected account stamp', async () => {
  const f = fixture([saved()])
  assert.deepEqual(await f.save({ payload }), saved().data)
  assert.equal(f.generated(), 1)
  assert.deepEqual(f.calls[0].row, { ...payload, id: ID, user_id: 'account-a', device_id: 'device-a', status: 'published' })
  assert.equal(f.calls[0].columns, 'id,status,updated_at')
  assert.deepEqual(payload, { listing_type: 'seller', title: '입력 제목', deposit: '0', monthly_rent: null })
})

test('legacy anonymous/demo create retains development device contract and seller default', async () => {
  const f = fixture([saved(ID, 'example')], { userId: null, deviceId: 'legacy-device' })
  await f.save({ payload: { title: '연습', deposit: 0 }, isDemo: true, creationId: ID })
  assert.equal(f.generated(), 0)
  assert.equal(f.calls[0].row.user_id, null)
  assert.equal(f.calls[0].row.device_id, 'legacy-device')
  assert.equal(f.calls[0].row.listing_type, 'seller')
  assert.equal(f.calls[0].row.status, 'example')
  assert.equal(f.calls[0].row.deposit, 0)
})

test('edit updates exact UUID, preserves existing state and never inserts/reassigns identity', async () => {
  const f = fixture([saved(OTHER, 'hidden')])
  const actual = await f.save({ payload, editingListingId: OTHER })
  assert.equal(actual.status, 'hidden')
  assert.equal(f.calls[0].operation, 'update')
  assert.deepEqual(f.calls[0].filters, [['id', OTHER]])
  assert.deepEqual(f.calls[0].row, { ...payload, updated_at: NOW })
  assert.equal(f.generated(), 0)
})

test('identity, state, counters and arbitrary/server fields cannot enter payload', async () => {
  for (const key of ['id', 'device_id', 'user_id', 'status', 'created_at', 'updated_at', 'views', 'verified', 'business_verified', 'unexpected']) {
    const f = fixture([])
    await assert.rejects(f.save({ payload: { ...payload, [key]: 'forged' } }), /직접 변경/)
    assert.equal(f.calls.length, 0)
  }
})

test('business entered fields are accepted without fabricated verification', async () => {
  const input = { listing_type: 'business', biz_category: 'interior', biz_services: ['인테리어'], shop_name: '업체', shop_name_public: true, address: '서울', business_number: null, biz_tagline: '', biz_tags: [], biz_founded: '2020', biz_solutions: [], biz_settings: { active: false, selfReportedCompletedCount: 0 }, published_at: NOW }
  const f = fixture([saved()])
  await f.save({ payload: input })
  assert.deepEqual(Object.fromEntries(Object.keys(input).map(k => [k, f.calls[0].row[k]])), input)
})

test('only exact named optional missing coordinate is dropped and reported, stable ID retained', async () => {
  const f = fixture([
    failure('PGRST204', "Could not find the 'latitude' column of 'listings' in the schema cache"),
    failure('42703', 'column "longitude" of relation "listings" does not exist'),
    saved(),
  ])
  const result = await f.save({ payload: { ...payload, latitude: 37, longitude: 127, occupancy: 'vacant', terms_version: 'v1', show_map: false } })
  assert.deepEqual(result.omittedFields, ['latitude', 'longitude'])
  assert.deepEqual(f.calls.map(c => c.row.id), [ID, ID, ID])
  assert.equal('latitude' in f.calls[1].row, false)
  assert.equal(f.calls[1].row.longitude, 127)
  assert.equal('longitude' in f.calls[2].row, false)
  for (const call of f.calls) {
    assert.equal(call.row.occupancy, 'vacant')
    assert.equal(call.row.terms_version, 'v1')
    assert.equal(call.row.show_map, false)
  }
})

test('permission, server and transport failures never trigger retry', async () => {
  for (const error of [failure('42501', 'permission denied'), failure('PGRST301', 'JWT expired'), failure('500', 'network failure'), new Error('connection interrupted')]) {
    const f = fixture([error])
    await assert.rejects(f.save({ payload: { ...payload, latitude: 37 } }))
    assert.equal(f.calls.length, 1)
  }
})

test('required/terms/map-privacy/business columns and vague/wrong-table errors fail explicitly', async () => {
  for (const error of [
    failure('PGRST204', "Could not find the 'terms_version' column of 'listings' in the schema cache"),
    failure('42703', 'column "terms_agreed_at" does not exist'),
    failure('PGRST204', "Could not find the 'show_map' column of 'listings' in the schema cache"),
    failure('42703', 'column "biz_services" does not exist'),
    failure('42703', 'column "title" does not exist'),
    failure('PGRST204', "Could not find the 'latitude' column of 'profiles' in the schema cache"),
    failure('PGRST204', 'schema cache missing latitude'),
    failure('42501', "Could not find the 'latitude' column of 'listings' in the schema cache"),
  ]) {
    const f = fixture([error])
    await assert.rejects(f.save({ payload: { ...payload, latitude: 37, terms_version: 'v1', terms_agreed_at: NOW, show_map: false, biz_services: [] } }))
    assert.equal(f.calls.length, 1)
  }
})

test('zero-row/malformed acknowledgements cannot report save success', async () => {
  for (const data of [null, [], {}, { id: ID }, { id: OTHER, status: 'published' }]) {
    for (const editingListingId of [undefined, ID]) {
      const f = fixture([{ data, error: null }])
      await assert.rejects(f.save({ payload, editingListingId }), /저장된 매물/)
      assert.equal(f.calls.length, 1)
    }
  }
})

test('exact explicit create ID conflict confirms matching existing row with no overwrite', async () => {
  const f = fixture([
    failure('23505', 'duplicate key'),
    () => ({ data: { ...f.calls[0].row, updated_at: NOW }, error: null }),
  ])
  assert.deepEqual(await f.save({ payload, creationId: ID }), saved().data)
  assert.deepEqual(f.calls.map(c => c.operation), ['insert', 'read'])
  assert.deepEqual(f.calls[1].filters, [['id', ID]])
})

test('conflicting content/owner/state or unavailable duplicate confirmation fails without overwrite', async () => {
  for (const patch of [{ title: '다름' }, { user_id: 'other-account' }, { device_id: 'other-device' }, { status: 'hidden' }, { deposit: null }]) {
    const f = fixture([failure('23505', 'duplicate key'), () => ({ data: { ...f.calls[0].row, ...patch }, error: null })])
    await assert.rejects(f.save({ payload, creationId: ID }), /내용이 다릅니다/)
    assert.deepEqual(f.calls.map(c => c.operation), ['insert', 'read'])
  }
  const f = fixture([failure('23505', 'duplicate key'), failure('42501', 'denied')])
  await assert.rejects(f.save({ payload, creationId: ID }), /denied/)
})

test('generated-ID conflicts and ambiguous create network failures are not automatically retried', async () => {
  for (const response of [failure('23505', 'duplicate key'), new Error('response lost')]) {
    const f = fixture([response])
    await assert.rejects(f.save({ payload }))
    assert.equal(f.calls.length, 1)
  }
})

test('invalid create IDs, invalid enums and non-JSON values fail before querying', async () => {
  for (const input of [{ payload, creationId: 'not-a-uuid' }, { payload: { listing_type: 'other' } }, { payload: { deal_type: 'rent' } }, { payload: { title: undefined } }, { payload: { biz_settings: { n: Infinity } } }]) {
    const f = fixture([])
    await assert.rejects(f.save(input))
    assert.equal(f.calls.length, 0)
  }
  assert.throws(() => validateListingPayload([]))
})


test('duplicate confirmation compares timestamp instants and JSON content, while rejecting changed time', async () => {
  for (const changed of [false, true]) {
    const f = fixture([
      failure('23505', 'duplicate key'),
      () => ({ data: { ...f.calls[0].row, published_at: changed ? '2026-11-24T01:02:04+00:00' : '2026-11-24T01:02:03+00:00', biz_settings: { deposit: false, active: true } }, error: null }),
    ])
    const result = f.save({ payload: { ...payload, published_at: NOW, biz_settings: { active: true, deposit: false } }, creationId: ID })
    if (changed) await assert.rejects(result, /내용이 다릅니다/)
    else assert.equal((await result).id, ID)
  }
})


test('identity lookup failures do not downgrade a create to anonymous', async () => {
  const f = fixture([], new Error('session lookup failed'))
  await assert.rejects(f.save({ payload }), /session lookup failed/)
  assert.equal(f.calls.length, 0)
})
