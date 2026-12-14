import { saveListing } from './listings'
import { geocodeAddress } from './geocode'
import { buildVendorPayload, missingRequired } from './vendorListingRules'

/**
 * 기업회원(E1b) 입점 저장 — 양도인·임대인과 같은 listings 테이블에 listing_type='business' 로 저장한다.
 * 소비처가 이 구조를 전제한다:
 *   - 시세 문의 배정  lib/priceInquiry.js  (listing_type='business' + status='published' + biz_category)
 *   - 기업회원 상세   screens/VendorDetailPage.jsx
 *   - 한마디 프로필   lib/vendorTakes.js
 * 순수 룰(payload 조립·검증)은 lib/vendorListingRules.js.
 */

/**
 * 실제 저장. 주소가 있으면 좌표를 1회 변환해 함께 넣는다(배정이 좌표 기준).
 * 신규 등록은 공통 서버 API로 가며 폼 수명 동안 같은 creationId·같은 제출값(submissionRef)을 쓴다.
 * 계정이 없거나 바뀌면 저장하지 않는다(서버가 계정 소유로만 만든다).
 * @returns {{ ok:boolean, missing?:string[], error?:string, row?:object }}
 */
export async function publishVendor(data, { creationId, expectedActorId, submissionRef, consent } = {}) {
  const missing = missingRequired(data)
  if (missing.length) return { ok: false, missing }
  if (!expectedActorId) return { ok: false, error: '로그인한 뒤 다시 시도해 주세요.' }
  if (!creationId) return { ok: false, error: '등록 ID를 확인하지 못했어요. 처음부터 다시 시도해 주세요.' }
  try {
    const key = JSON.stringify({ data, expectedActorId })
    let payload = submissionRef?.current?.key === key ? submissionRef.current.payload : null
    if (!payload) {
      let coords = null
      try { coords = await geocodeAddress(String(data?.region ?? '').trim()) } catch (_) { coords = null }
      payload = buildVendorPayload(data, coords)
      if (submissionRef) submissionRef.current = { key, payload, actorId: expectedActorId, creationId }
    }
    const row = await saveListing({ payload, creationId, expectedActorId, isDemo: false, ...(consent ? { consent } : {}) })
    if (!row?.id) return { ok: false, error: '저장 결과를 확인하지 못했어요. 다시 시도해 주세요.' }
    return { ok: true, row }
  } catch (e) {
    return { ok: false, error: e?.message ?? '저장에 실패했어요' }
  }
}
