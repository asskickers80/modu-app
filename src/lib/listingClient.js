import { createClient } from '@supabase/supabase-js'
import { supabase, getDeviceId } from './supabase'
import { createListingServerTransport, ListingServerError } from './listingServerTransport.js'
import { validateListingPayload } from './listingPersistence.js'
import { createSessionlessLegacyClient, createLegacyListingReader } from './legacyListingReader.js'
import { createListingCutoverClient } from './listingCutoverCore.js'
import { getListingSource } from './listingSource.js'

// 공통 매물 API 연결 (PC 045369f 기준 이식). 엔드포인트는 앱 설정 고정값 — URL·사용자 입력에서 받지 않는다.
export const LISTING_API_ENDPOINT = 'https://edcqvmgqskeoegpqxlzy.supabase.co/functions/v1/listings-core'
const TRUSTED_ORIGINS = ['https://edcqvmgqskeoegpqxlzy.supabase.co']

const identity = async () => {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new ListingServerError('AUTH_UNAVAILABLE', '로그인 상태를 확인하지 못했어요.', 503)
  return { userId: data?.session?.user?.id ?? null, deviceId: getDeviceId() }
}

export const listingTransport = createListingServerTransport({
  endpoint: LISTING_API_ENDPOINT,
  trustedOrigins: TRUSTED_ORIGINS,
  getAccessToken: async ({ expectedActorId } = {}) => {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (expectedActorId && data?.session?.user?.id !== expectedActorId) {
      throw new ListingServerError('ACCOUNT_CHANGED', '계정이 변경됐어요. 다시 확인해 주세요.', 409)
    }
    return data?.session?.access_token ?? null
  },
})

// 기존 개발 자료(legacy) 호환 읽기: 세션을 전혀 쓰지 않는 별도 anon 클라이언트. 소유권 승인 근거가 아니다.
const anon = createSessionlessLegacyClient(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
export const legacyListingReader = createLegacyListingReader({ client: anon, viewClient: supabase })

async function legacyUpdate({ id, payload, status, identity: actor }) {
  const { data: authData, error: authError } = await supabase.auth.getSession()
  if (authError) throw authError
  const session = authData?.session
  const now = { userId: session?.user?.id ?? null, deviceId: getDeviceId() }
  if (now.userId !== actor.userId || now.deviceId !== actor.deviceId) throw new Error('계정이 변경됐어요. 다시 확인해 주세요.')
  const row = await legacyListingReader.find(id)
  if (!row || !(row.user_id ? actor.userId && row.user_id === actor.userId : actor.deviceId && row.device_id === actor.deviceId)) {
    throw new Error('현재 계정에서 처리할 수 없는 자료예요.')
  }
  if (payload) {
    const { closure_resolved_at, ...input } = payload
    validateListingPayload(input)
    if (closure_resolved_at && !Number.isFinite(Date.parse(closure_resolved_at))) throw new Error('처리 시각을 확인해 주세요.')
  }
  const values = { ...(payload ?? {}), ...(status ? { status } : {}), updated_at: new Date().toISOString() }
  const writer = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'modu-legacy-fixed-writer' },
    ...(session?.access_token ? { global: { headers: { Authorization: 'Bearer ' + session.access_token } } } : {}),
  })
  let query = writer.from('listings').update(values).eq('id', id)
  query = row.user_id ? query.eq('user_id', actor.userId) : query.is('user_id', null).eq('device_id', actor.deviceId)
  const { data, error } = await query.select('id,status,updated_at').single()
  if (error || !data?.id || data.id !== id || !data.status || !data.updated_at) {
    throw new Error('변경 결과를 확인하지 못했어요. 다시 시도해 주세요.')
  }
  return data
}

const legacyPersistence = args => {
  if (!args.editingListingId || !args.expectedIdentity) throw new Error('현재 계정을 확인하지 못했어요.')
  return legacyUpdate({ id: args.editingListingId, payload: args.payload, identity: args.expectedIdentity })
}

export const listingClient = createListingCutoverClient({
  transport: listingTransport, legacyReader: legacyListingReader, legacyPersistence,
  legacyUpdate, getIdentity: identity, createId: () => crypto.randomUUID(),
})

export const isManagedListing = row => getListingSource(row)?.source === 'managed'
export const publicListings = filters => listingClient.listPublic(filters)
export const ownerListings = filters => listingClient.listOwner(filters)
export const listingDetail = id => listingClient.getDetail(id)

// 화면은 기존 { data, error } 모양을 유지한다. 오류를 빈 목록 성공으로 바꾸지 않는다.
const queryResult = promise => promise.then(data => ({ data, error: null }), error => ({ data: null, error }))
export const publicListingQuery = filters => queryResult(publicListings(filters))
export const ownerListingQuery = filters => queryResult(ownerListings(filters))
export const detailListingQuery = id => queryResult(listingDetail(id))
export const listingWriteQuery = (id, payload) => queryResult(listingClient.updateFields(id, payload))
