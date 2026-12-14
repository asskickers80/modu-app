import { createClient } from '@supabase/supabase-js'

/** Explicit, sessionless development compatibility reader. An anon-visible row
 * is outside the installed managed binding guard; this never approves ownership.
 * No current-session client, token, storage or realtime payload enters it.
 */
const PUBLIC_COLUMNS = 'id,device_id,listing_type,status,visibility,title,shop_name,shop_name_public,address,transfer_fee,deposit,monthly_rent,transfer_type,deal_type,sale_price,area,floor,biz_type,category_main,category_sub,is_franchise,franchise_brand_name,image_urls,interior_image_urls,exterior_image_urls,ai_draft,review_choices,edited_texts,item_visibility,sales_proof,owner_nickname,views,created_at,latitude,longitude,show_map,occupancy,cap_rate,biz_category,biz_tagline,biz_tags,biz_solutions,biz_settings,biz_founded,biz_phone,business_region,biz_services,biz_service_areas,biz_nationwide,biz_remote,biz_projects,biz_logo_url'

// 양도·임대 공개 읽기는 DB 마스킹 뷰(quiet 매물의 상호·사진·정확 위치 제외)에서 읽는다.
// 뷰에는 업체(business) 전용 열이 없어 업체는 원본 테이블의 공개 열을 읽는다 (기존 동작과 같다).
const BUSINESS_ONLY = new Set(['biz_solutions', 'biz_settings', 'biz_founded', 'biz_services', 'biz_service_areas', 'biz_nationwide', 'biz_remote', 'biz_projects', 'biz_logo_url'])
const VIEW_COLUMNS = PUBLIC_COLUMNS.split(',').filter(column => !BUSINESS_ONLY.has(column)).join(',')

export function createLegacyListingReader({ client, viewClient = client }) {
  async function all(makeQuery) {
    const rows = [], ids = new Set()
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await makeQuery().range(offset, offset + 999)
      if (error) throw new Error('기존 자료를 확인하지 못했어요. 다시 시도해 주세요.')
      if (!Array.isArray(data)) throw new Error('기존 자료의 응답을 확인하지 못했어요.')
      for (const row of data) {
        if (!row?.id || ids.has(row.id)) throw new Error('기존 자료의 목록이 변경됐어요. 다시 확인해 주세요.')
        ids.add(row.id); rows.push(row)
      }
      if (data.length < 1000) return rows
      if (offset >= 499000) throw new Error('목록이 너무 커요. 조회 범위를 나눠 확인해 주세요.')
    }
  }
  return {
    async find(id) {
      const { data, error } = await client.from('listings').select('*').eq('id', id).maybeSingle()
      if (error) throw new Error('기존 자료를 확인하지 못했어요. 다시 시도해 주세요.')
      if (data !== null && (!data || Array.isArray(data) || data.id !== id)) throw new Error('기존 자료의 응답을 확인하지 못했어요.')
      return data
    },
    // 세션 없는 읽기 전용 클라이언트가 이미 레거시로 확인한 id의 공개용 행. 개별 공개 대상 판정은
    // 앱 세션 클라이언트(viewClient)의 마스킹 뷰가 하므로 업체가 아닌 행은 그쪽으로 읽는다.
    async findPublic(id) {
      const seen = await viewClient.from('listings_visible').select(VIEW_COLUMNS).eq('id', id).maybeSingle()
      if (seen.error) throw new Error('기존 자료를 확인하지 못했어요. 다시 시도해 주세요.')
      if (seen.data && seen.data.id !== id) throw new Error('기존 자료의 응답을 확인하지 못했어요.')
      if (seen.data && seen.data.listing_type !== 'business') return seen.data
      const table = await client.from('listings').select(PUBLIC_COLUMNS).eq('id', id).eq('listing_type', 'business').maybeSingle()
      if (table.error) throw new Error('기존 자료를 확인하지 못했어요. 다시 시도해 주세요.')
      if (table.data !== null && (!table.data || Array.isArray(table.data) || table.data.id !== id)) throw new Error('기존 자료의 응답을 확인하지 못했어요.')
      return table.data
    },
    async listPublic(filters = {}) {
      const types = filters.listingType ? [filters.listingType] : ['seller', 'landlord', 'business']
      const lists = await Promise.all(types.map(type => all(() => (type === 'business'
        ? client.from('listings').select(PUBLIC_COLUMNS)
        : client.from('listings_visible').select(VIEW_COLUMNS)
      ).in('status', ['published', 'negotiating']).eq('listing_type', type).order('id'))))
      return lists.flat()
    },
    listOwner(identity, filters = {}) {
      const userId = identity?.userId, deviceId = identity?.deviceId
      const safe = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)
      if ((!userId && !deviceId) || (userId && !safe(userId)) || (deviceId && !safe(deviceId))) throw new Error('현재 계정을 확인하지 못했어요.')
      return all(() => {
        let query = client.from('listings').select('*').order('id')
        query = userId && deviceId ? query.or(`user_id.eq.${userId},device_id.eq.${deviceId}`) : userId ? query.eq('user_id', userId) : query.eq('device_id', deviceId)
        if (filters.listingType) query = query.eq('listing_type', filters.listingType)
        return query
      }).then(rows => rows.filter(row => row.user_id ? Boolean(userId && row.user_id === userId) : Boolean(deviceId && row.device_id === deviceId)))
    },
  }
}

export function createSessionlessLegacyClient(url, publishableKey, factory = createClient) {
  return factory(url, publishableKey, {
    auth: {
      persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storageKey: 'modu-legacy-readonly-anon',
      storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    },
  })
}
