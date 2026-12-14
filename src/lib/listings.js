import { supabase, getDeviceId } from './supabase'
import { listingClient } from './listingClient.js'

// 신규 등록과 관리형 매물의 수정은 공통 서버 API로 보낸다. 기존 개발 자료(레거시)의 수정은 listingClient가
// 레거시로 확인된 경우에만 기존 방식으로 처리한다. API·인증·네트워크 오류 때문에 직접 저장으로 넘어가지 않는다.
export const loadListingForEdit = (...args) => listingClient.loadListingForEdit(...args)

// 조용히 올리기(quiet)는 공통 서버 계약에 없는 열(quiet_*, ai_draft_masked)을 쓴다. 계약에 들어오기 전까지
// quiet 공개는 기존 직접 저장을 유지한다. 서버 쪽 보안 보완(공개 숨김 적용)이 끝나기 전 관리형으로 옮기지 않는다.
const isQuiet = payload => payload?.visibility === 'quiet'

// 이후 컬럼 부재 시에도 저장이 깨지지 않게 — 저장 실패 시 이들만 빼고 재시도
const OPTIONAL_NEW = [
  'occupancy', 'latitude', 'longitude', 'show_map', 'terms_agreed_at', 'terms_version',
  'bjd_code', 'postal_code', 'building_name', 'use_approval_date', 'main_purpose', 'autofill',
  'biz_founded', 'biz_solutions', 'biz_settings',
]

async function saveQuietDirect({ payload, editingListingId, isDemo, creationId }) {
  const doWrite = row => editingListingId
    ? supabase.from('listings').update(row).eq('id', editingListingId)
    : supabase.from('listings').insert(row)
  const attempt = async row => {
    let { error } = await doWrite(row)
    if (error && OPTIONAL_NEW.some(k => k in row)) {
      const rest = { ...row }; OPTIONAL_NEW.forEach(k => delete rest[k])
      ;({ error } = await doWrite(rest))
    }
    if (error) throw new Error(error.message)
  }
  if (editingListingId) {
    await attempt({ ...payload, updated_at: new Date().toISOString() })
    return { id: editingListingId, status: null }
  }
  const { data: { session } } = await supabase.auth.getSession()
  const id = creationId ?? globalThis.crypto.randomUUID()
  const status = isDemo ? 'example' : 'published'
  await attempt({ ...payload, id, device_id: getDeviceId(), user_id: session?.user?.id ?? null, status })
  return { id, status }
}

export async function saveListing(args) {
  if (isQuiet(args?.payload)) return saveQuietDirect(args)
  return listingClient.saveListing(args)
}

// 서버 초안(status='draft', 기존 직접 저장 행)으로 시작한 등록이 관리형으로 게시되면 그 초안은 더 이상 쓰이지 않는다.
// 이어쓰기 카드에 남지 않도록 소프트 삭제한다. 실패해도 게시는 이미 끝났으므로 호출부는 침묵한다.
export async function retireLegacyDraft(draftId) {
  if (!draftId) return false
  try { await listingClient.updateStatus(draftId, 'deleted'); return true } catch (_) { return false }
}
