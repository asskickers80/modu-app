import { createClient } from '@supabase/supabase-js'

/** Explicit, sessionless development compatibility reader. An anon-visible row
 * is outside the installed managed binding guard; this never approves ownership.
 * No current-session client, token, storage or realtime payload enters it.
 */
const PUBLIC_COLUMNS = 'id,device_id,listing_type,status,title,shop_name,shop_name_public,address,transfer_fee,deposit,monthly_rent,transfer_type,deal_type,sale_price,area,floor,biz_type,category_main,category_sub,is_franchise,franchise_brand_name,image_urls,interior_image_urls,exterior_image_urls,ai_draft,review_choices,edited_texts,item_visibility,sales_proof,owner_nickname,views,created_at,latitude,longitude,show_map,occupancy,cap_rate,biz_category,biz_tagline,biz_tags,biz_solutions,biz_settings,biz_founded,biz_phone,business_region,biz_services,biz_service_areas,biz_nationwide,biz_remote,biz_projects,biz_logo_url'

export function createLegacyListingReader({ client }) {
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
    listPublic(filters = {}) {
      return all(() => {
        let query = client.from('listings').select(PUBLIC_COLUMNS).in('status', ['published', 'negotiating']).order('id')
        if (filters.listingType) query = query.eq('listing_type', filters.listingType)
        return query
      })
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
