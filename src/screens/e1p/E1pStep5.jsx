import { useState, useRef, useEffect } from 'react'
import PublishModeChoice from '../../components/PublishModeChoice'
import { quietPayload, fetchMyQuietCount } from '../../lib/quiet'
import { logEvent } from '../../lib/eventLog'
import TitleEditField from '../../components/TitleEditField'
import { buildLandlordTitleDraft } from '../../lib/listingTitle'
import { useNavigate } from 'react-router-dom'
import { useE1p } from './E1pContext'
import { saveListing } from '../../lib/listings'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { countWatchers, fetchOwnerMessageState } from '../../lib/watchlist'
import { hasPriceDrop, ownerPushAllowed } from '../../lib/watchRules'
import PriceNotifyPrompt from '../../components/PriceNotifyPrompt'
import { getProfile } from '../../lib/userProfile'
import { computeCapRate } from '../../lib/format'
import { geocodeAddress } from '../../lib/geocode'
import ListingTermsConfirm from '../../components/ListingTermsConfirm'
import { LANDLORD_TERMS, TERMS_VERSION } from '../../lib/listingTerms'
import EditStepTabs, { E1P_EDIT_STEPS } from '../../components/EditStepTabs'
import { calcScoreLandlord } from '../../lib/completeness'
import { autofillMeta } from '../../lib/autofillMeta'

// E1p 데이터 → listings 임대인 payload (재사용 컬럼 + landlord 신설 컬럼)
const DEAL_MAP = { rent: 'lease', sale: 'sale', both: 'both' }
function landlordPayload(data) {
  return {
    listing_type: 'landlord',
    deal_type: DEAL_MAP[data.listingType] ?? null,
    address: [data.address, data.detailAddress].filter(Boolean).join(' ') || null,
    address_detail: data.detailAddress || null,
    floor: data.floor || null,
    area: data.area === '' ? null : data.area ?? null,
    deposit: data.deposit === '' ? null : data.deposit ?? null,
    monthly_rent: data.monthlyRent === '' ? null : data.monthlyRent ?? null,
    maintenance: data.maintenance === '' ? null : data.maintenance ?? null,
    sale_price: data.salePrice === '' ? null : data.salePrice ?? null,
    // 수익률 자동 계산(연 월세÷매매가) — occupancy로 현/예상 라벨 구분. 매매가 없으면 null.
    cap_rate: computeCapRate(data.monthlyRent, data.salePrice) ?? null,
    occupancy: data.occupancy ?? null, // 임차 현황(공실/현임차인) — 홈 공실 집계·수익률 라벨
    recommended_biz: data.recommendedBiz ?? [],
    ai_draft: data.aiDraft ?? {},
    review_choices: data.reviewChoices ?? {},
    edited_texts: data.editedTexts ?? {},
    item_visibility: data.itemVisibility ?? {},
    // 실업로드 사진 — 도면→interior, 외관→exterior, image_urls 합본(E1 정책과 동일, 신설 컬럼 없음)
    image_urls: [...(data.floorPlanPhotos || []), ...(data.exteriorPhotos || [])].map(p => p.url),
    interior_image_urls: (data.floorPlanPhotos || []).map(p => p.url),
    exterior_image_urls: (data.exteriorPhotos || []).map(p => p.url),
    owner_nickname: getProfile().name ?? null,
    show_map: data.showMap !== false, // 지도·거리뷰 공개 opt-in (기본 ON)
    extras: data.extras ?? [], // 권리관계 서류 체크(arch·contract·tax) — 완성도 부가 5점 판정
    // 입지 칩 (ad-frame)
    spot_frontage: data.spotFrontage || null,
    spot_parking: data.spotParking || null,
    spot_visibility: data.spotVisibility || null,
    title: (data.title || buildLandlordTitleDraft(data) || null), // 소유주 미수정 시 초안 저장(listing-title)
    // 시설 현황 (e1p-facility) — interior_state는 물리 상태(occupancy와 분리)
    interior_state: data.interiorState ?? null,
    remaining_facilities: data.interiorState === 'equipped' ? (data.remainingFacilities ?? []) : [],
    prev_biz: data.prevBiz || null,
    building_facilities: data.buildingFacilities ?? [],
    // 주소 식별자·건축물대장 (address-autofill) — 컬럼 부재 시 OPTIONAL_NEW가 빼고 재시도
    bjd_code: data.bcode || null,
    postal_code: data.postalCode || null,
    building_name: data.buildingRegistry?.buildingName || data.daumBuildingName || null,
    use_approval_date: data.buildingRegistry?.useApprovalDate || null,
    main_purpose: data.buildingRegistry?.mainPurpose || null,
    autofill: autofillMeta(data),
  }
}

const TEAL = '#1e6b6b'
const TEAL_BG = '#eef6f6'
const GREEN = '#22c55e'
const AMBER = '#d68b2a'

function ProgressBar() {
  return (
    <div className="flex gap-1.5 px-5 pb-4">
      {[1, 2, 3, 4].map(s => (
        <div key={s} className="flex-1 h-1 rounded-full"
          style={{ backgroundColor: TEAL }} />
      ))}
    </div>
  )
}

function AuthGateModal({ onSave, onConfirm, onCancel, isEdit, busy }) {
  const [step, setStep] = useState('gate')
  const [errorMsg, setErrorMsg] = useState('')
  const running = useRef(false)

  // 본인인증(더미) 뒤 실제 저장이 끝나야 성공 화면을 보여준다. 실패하면 입력을 그대로 두고 다시 시도하게 한다.
  const handleAuth = async () => {
    if (running.current) return
    running.current = true
    setErrorMsg('')
    setStep('verifying')
    try {
      await new Promise(resolve => setTimeout(resolve, 1500))
      await onSave()
      setStep('success')
    } catch (error) {
      setErrorMsg(error?.message || '저장하지 못했어요. 입력한 내용은 유지돼요.')
      setStep('gate')
    } finally {
      running.current = false
    }
  }

  if (step === 'success') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <div className="bg-white rounded-3xl mx-5 p-8 text-center">
          <div className="w-16 h-16 rounded-full mx-auto mb-4 flex items-center justify-center"
            style={{ backgroundColor: '#dcfce7' }}>
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
              <path d="M6 16l8 8 12-14" stroke={GREEN} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h3 className="text-t20 font-bold text-gray-900 mb-2">{isEdit ? '상가가 수정됐어요!' : '상가가 공개됐어요!'}</h3>
          <p className="text-t14 text-gray-500 mb-6">{isEdit ? '변경한 내용이 반영됐어요' : '임차·매수 희망자들이 내 상가를 볼 수 있어요'}</p>
          <button onClick={onConfirm} disabled={busy}
            className="w-full py-[16px] rounded-2xl text-t16 font-bold text-white disabled:opacity-60"
            style={{ backgroundColor: TEAL }}>
            {busy ? '저장 중...' : '대시보드로 이동'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="bg-white w-full max-w-[390px] rounded-t-3xl px-5 pt-6 pb-10">
        <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-6" />
        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: TEAL_BG }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="11" width="18" height="11" rx="2" stroke={TEAL} strokeWidth="1.6" />
              <path d="M7 11V7a5 5 0 0110 0v4" stroke={TEAL} strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h3 className="text-t16 font-bold text-gray-900">본인인증이 필요해요</h3>
            <p className="text-t12 text-gray-400 mt-0.5">상가 공개 전 1회만 진행해요</p>
          </div>
        </div>
        <div className="rounded-2xl border border-gray-100 px-4 py-3 mb-5">
          <p className="text-t13 text-gray-600 leading-relaxed">
            이 인증은 <strong>상가 공개, 연락처 교환</strong> 시 단 한 번만 요청돼요. 이후엔 자동으로 통과해요.
          </p>
        </div>
        {step === 'verifying' ? (
          <div className="flex items-center justify-center gap-3 py-[18px] rounded-2xl border border-gray-100">
            <div className="w-5 h-5 border-2 rounded-full border-t-transparent animate-spin"
              style={{ borderColor: `${TEAL} transparent ${TEAL} ${TEAL}` }} />
            <span className="text-t15 font-semibold text-gray-500">인증 처리 중...</span>
          </div>
        ) : (
          <button onClick={handleAuth}
            className="w-full py-[18px] rounded-2xl text-t16 font-bold text-white transition-all active:scale-[0.98]"
            style={{ backgroundColor: TEAL }}>
            휴대폰 본인인증 (더미)
          </button>
        )}
        {errorMsg && <p role="alert" className="mt-3 text-t13 text-red-500">저장 실패 — {errorMsg}</p>}
        <button onClick={onCancel} disabled={step === 'verifying'} className="w-full py-3 mt-2 text-t14 text-gray-400 disabled:opacity-50">
          취소
        </button>
      </div>
    </div>
  )
}

export default function E1pStep5() {
  const { user: submittingUser } = useAuth()
  const navigate = useNavigate()
  const { data, update, clearDirty, creationIdRef, submissionRef, resetSubmission, editingActorIdRef } = useE1p()
  const afterSaveRef = useRef(null)
  const editQ = data.editingListingId ? `?edit=${data.editingListingId}` : '' // 단계 이동 시 수정 모드 URL 보존(edit-stability)
  const [showGate, setShowGate] = useState(false)
  // 저장 이중 실행 차단(listing-duplicate-fix) — 더블탭이 지오코딩 await 사이에 끼면 INSERT가 2번 나가
  // 같은 상가가 2행 생기던 실증 버그. ref는 즉시 차단용, state는 버튼 표시용.
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  // 가격을 내렸을 때만 저장 직후 1회 묻는다 — 자동 발송은 없다 (판매자 우선, 2026-09-15 B2)
  const [pricePrompt, setPricePrompt] = useState(null)
  const [priceToast, setPriceToast] = useState('')
  // 등록 확인사항 동의 — 수정 재공개는 저장된 문안 버전이 현재와 같으면 재동의 불요
  const needsTerms = !(data.editingListingId && data.termsVersion === TERMS_VERSION)
  const [termsAgreed, setTermsAgreed] = useState(false)
  const [publishMode, setPublishMode] = useState('public')
  const [quietCount, setQuietCount] = useState(0)
  useEffect(() => { if (!data.editingListingId) fetchMyQuietCount().then(setQuietCount) }, [data.editingListingId])

  const score = calcScoreLandlord(data) // 대표 확정 배점 (lib/completeness — 홈 카드와 동일 소스)
  const isRent = data.listingType === 'rent' || data.listingType === 'both'
  const isSale = data.listingType === 'sale' || data.listingType === 'both'

  const CHECKLIST = [
    { id: 'addr', label: '주소 입력', done: !!data.address },
    { id: 'area', label: '층수·면적', done: !!(data.floor && data.area) },
    { id: 'cond', label: isRent ? '임대 조건' : '매매가', done: isRent ? !!(data.deposit && data.monthlyRent) : !!data.salePrice },
    { id: 'review', label: '소개글 검수', done: !!data.reviewChoices?.confirmedAt },
    { id: 'floor_plan', label: '도면 사진', done: (data.floorPlanPhotos || []).length > 0, impact: '문의 ↑↑↑' },
    { id: 'registry', label: '등기부등본 (예정)', done: true },
    { id: 'exterior', label: '외관 사진', done: (data.exteriorPhotos || []).length > 0, impact: '신뢰도 ↑' },
    { id: 'extra', label: '추가 서류', done: (data.extras || []).length > 0, impact: '신뢰도 ↑↑' },
  ]

  const missing = CHECKLIST.filter(c => !c.done && c.impact)

  // 자산 카드 미리보기 — 실값만 (더미 주소·지명 폴백 금지). 제목은 listing-title 단일 소스.
  const previewTitle = data.title || buildLandlordTitleDraft(data) || [data.address, '상가'].filter(Boolean).join(' ')
  // 대표 사진 — E2L 히어로와 동일 규칙(image_urls 합본 첫 장 = 도면 → 외관 순)
  const previewPhoto = (data.floorPlanPhotos?.[0] ?? data.exteriorPhotos?.[0])?.url ?? null

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <div className="shrink-0 bg-white">
        <div className="flex items-center px-5 pt-12 pb-2 gap-2">
          <button onClick={() => navigate(`/e1p/3${editQ}`)} className="text-gray-400">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M11 14l-5-5 5-5" stroke="#9ca3af" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="flex-1 text-center text-t16 font-bold text-gray-900">상가 등록</h1>
          <span className="text-t13 font-bold" style={{ color: TEAL }}>4 / 4</span>
        </div>
        <ProgressBar />
        <EditStepTabs editId={data.editingListingId} steps={E1P_EDIT_STEPS} accent={'#1e6b6b'} />
        <div className="px-5 pb-5 border-b border-gray-50">
          <h2 className="text-t20 font-bold text-gray-900">자산 카드를 확인해요</h2>
          <p className="text-t13 text-gray-400 mt-1">공개되면 이렇게 보여요. 지금 공개하거나 나중에 할 수 있어요</p>
        </div>
      </div>

      <main className="flex-1 overflow-y-auto px-5 pb-32" style={{ scrollbarWidth: 'none' }}>

        {/* 상가 제목 — 소유주의 것 (listing-title) */}
        <TitleEditField
          value={data.title}
          draft={buildLandlordTitleDraft(data)}
          onChange={v => update({ title: v })}
          accent={TEAL}
        />

        {/* 자산 카드 미리보기 */}
        <div className="mt-5 mb-6">
          <p className="text-t13 font-bold text-gray-500 mb-3">공개 시 카드 미리보기</p>
          <div className="rounded-3xl border-2 overflow-hidden"
            style={{ borderColor: TEAL, background: 'linear-gradient(135deg, #f7fdfd 0%, #eef6f6 100%)' }}>
            {/* 카드 상단 — 등록한 실사진(E2L 히어로와 동일 소스), 없으면 플레이스홀더 */}
            <div className="h-32 flex items-center justify-center relative overflow-hidden"
              style={{ backgroundColor: '#d0e8e8' }}>
              {previewPhoto
                ? <img src={previewPhoto} alt="" data-testid="asset-card-photo" className="absolute inset-0 w-full h-full object-cover" />
                : <span className="text-[40px]">🏢</span>}
              <div className="absolute top-2.5 right-2.5 flex gap-1.5">
                {isRent && (
                  <span className="text-t10 font-bold px-2 py-0.5 rounded-full bg-white/90"
                    style={{ color: TEAL }}>임대</span>
                )}
                {isSale && (
                  <span className="text-t10 font-bold px-2 py-0.5 rounded-full bg-white/90"
                    style={{ color: '#b07000' }}>매각</span>
                )}
              </div>
            </div>
            {/* 카드 내용 */}
            <div className="px-4 py-4">
              <p className="text-t15 font-bold text-gray-900 mb-1">{previewTitle}</p>
              {/* 실입력만 표시 — 역 거리 데이터 없음(옛 하드코딩 역세권 더미 문구 사망, asset-card-fix) */}
              <p className="text-t12 text-gray-500 mb-3">
                {[data.floor, data.area && `${data.area}㎡`].filter(Boolean).join(' · ')}
              </p>
              <div className="flex gap-3">
                {isRent && data.deposit && (
                  <div>
                    <p className="text-t10 text-gray-400">보증금</p>
                    <p className="text-t15 font-bold" style={{ color: TEAL }}>
                      {Number(data.deposit).toLocaleString()}만
                    </p>
                  </div>
                )}
                {isRent && data.monthlyRent && (
                  <div>
                    <p className="text-t10 text-gray-400">월세</p>
                    <p className="text-t15 font-bold" style={{ color: TEAL }}>
                      {Number(data.monthlyRent).toLocaleString()}만
                    </p>
                  </div>
                )}
                {isSale && data.salePrice && (
                  <div>
                    <p className="text-t10 text-gray-400">매매가</p>
                    <p className="text-t15 font-bold" style={{ color: '#b07000' }}>
                      {Number(data.salePrice).toLocaleString()}만
                    </p>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-100">
                <div className="flex-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${score}%`, backgroundColor: TEAL }} />
                </div>
                <span className="text-t11 font-bold" style={{ color: TEAL }}>완성도 {score}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* 입력 현황 */}
        <div className="mb-5">
          <p className="text-t13 font-bold text-gray-700 mb-3">입력 현황</p>
          <div className="rounded-2xl border border-gray-100 overflow-hidden">
            {CHECKLIST.map((item, i) => (
              <div key={item.id}
                className={`flex items-center gap-3 px-4 py-3.5 ${i < CHECKLIST.length - 1 ? 'border-b border-gray-50' : ''}`}>
                <div className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: item.done ? GREEN : '#e5e7eb' }}>
                  {item.done && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M2 5l2.5 2.5 3.5-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
                <span className={`text-t13 flex-1 ${item.done ? 'text-gray-700' : 'text-gray-400'}`}>
                  {item.label}
                </span>
                {item.impact && !item.done && (
                  <span className="text-t11 font-bold px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: '#fef3e2', color: AMBER }}>
                    {item.impact}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 더 채우면 */}
        {missing.length > 0 && (
          <div className="mb-5">
            <p className="text-t13 font-bold text-gray-700 mb-3">더 채우면 좋아요</p>
            <div className="flex flex-col gap-2">
              {missing.map(item => (
                <div key={item.id}
                  className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-dashed border-gray-200">
                  <div className="w-5 h-5 rounded-full border-2 border-gray-200 shrink-0" />
                  <span className="text-t13 text-gray-600 flex-1">{item.label}</span>
                  <span className="text-t11 font-bold px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: '#fef3e2', color: AMBER }}>
                    {item.impact}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 지도·거리뷰 공개 opt-in — 기본 ON(임대인은 위치가 상품). 끄면 E2L에 지도 미표시. */}
        <div className="px-4 py-3.5 rounded-2xl border border-gray-100 mb-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <p className="text-t13 font-bold text-gray-900">지도·거리뷰 공개</p>
              <p className="text-t11 text-gray-400 mt-0.5">상세에 위치 지도와 거리뷰를 보여줘요</p>
            </div>
          </div>
          <div className="flex gap-2">
            {[{ v: true, label: '공개' }, { v: false, label: '비공개' }].map(o => {
              const sel = (data.showMap !== false) === o.v
              return (
                <button key={o.label} data-testid={`showmap-${o.v ? 'on' : 'off'}`}
                  onClick={() => update({ showMap: o.v })}
                  className="flex-1 py-2.5 rounded-xl text-t13 font-bold border-2 transition-all active:scale-[0.98]"
                  style={{ borderColor: sel ? TEAL : '#e5e7eb', backgroundColor: sel ? TEAL_BG : '#fff', color: sel ? TEAL : '#6b7280' }}>
                  {o.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="px-4 py-4 rounded-2xl" style={{ backgroundColor: TEAL_BG }}>
          <p className="text-t13 font-bold mb-2" style={{ color: TEAL }}>지금 공개해도 괜찮아요</p>
          <ul className="space-y-1">
            {['기본 팩트 + 모두 초안 = 충분한 정보', '공개 후에도 도면·사진 추가 가능', '등기 자동열람으로 신뢰도 기본 확보 (예정)'].map(t => (
              <li key={t} className="flex items-start gap-1.5 text-t12 text-gray-600">
                <span style={{ color: TEAL }}>✓</span>{t}
              </li>
            ))}
          </ul>
        </div>

        {/* 등록 확인사항 — 공개 직전 동의(법적 고지, 전문 노출 원칙). 버전 동일 재공개는 생략 */}
        {needsTerms && (
          <div className="mt-4">
            <ListingTermsConfirm terms={LANDLORD_TERMS} agreed={termsAgreed} onToggle={setTermsAgreed} accent={TEAL} />
          </div>
        )}
        {!data.editingListingId && <PublishModeChoice mode={publishMode} onChange={setPublishMode} axis="landlord" quietCount={quietCount} accent={TEAL} accentBg={TEAL_BG} />}

      </main>

      <div className="shrink-0 px-5 py-4 bg-white border-t border-gray-50">
        <button
          onClick={() => setShowGate(true)}
          disabled={needsTerms && !termsAgreed}
          className="w-full py-[18px] rounded-2xl text-t16 font-bold transition-all active:scale-[0.99]"
          style={{
            backgroundColor: (needsTerms && !termsAgreed) ? '#e5e7eb' : TEAL,
            color: (needsTerms && !termsAgreed) ? '#9ca3af' : '#ffffff',
          }}>
          {data.editingListingId ? '수정 완료하기' : publishMode === 'quiet' ? '조용히 올리기' : '상가 공개하기'}
        </button>
        <p className="text-center text-t11 text-gray-400 mt-2">
          {data.editingListingId ? '저장해도 공개 상태는 바뀌지 않아요' : '공개 전 본인인증 1회 필요 · 언제든 비공개 전환 가능'}
        </p>
      </div>

      {showGate && (
        <AuthGateModal
          isEdit={!!data.editingListingId}
          busy={saving}
          onSave={async () => {
            const expectedActorId = submittingUser?.id ?? null
            const { data: initialAuth, error: initialProblem } = await supabase.auth.getSession()
            if (initialProblem || (initialAuth?.session?.user?.id ?? null) !== expectedActorId || (data.editingListingId && editingActorIdRef.current !== expectedActorId)) throw new Error('계정이 변경됐어요. 현재 계정에서 자료를 다시 확인해 주세요.')
            const quiet = !data.editingListingId && publishMode === 'quiet'
            // 조용히 올리기는 공통 서버 계약 밖(기존 직접 저장)이라 비로그인도 허용한다. 일반 공개 신규 등록은 계정이 필요하다.
            if (!data.editingListingId && !expectedActorId && !quiet) throw new Error('로그인한 뒤 다시 시도해 주세요.')
            if (!data.editingListingId && !creationIdRef.current) creationIdRef.current = crypto.randomUUID()
            const submissionId = creationIdRef.current
            if (savingRef.current) throw new Error('저장하고 있어요. 잠시만 기다려 주세요.') // 두 번째 탭 무시 — 행 복제 금지
            savingRef.current = true
            setSaving(true)
            try {
              const submissionKey = JSON.stringify({ data, needsTerms, publishMode })
              const cached = submissionRef.current?.key === submissionKey ? submissionRef.current : null
              const payload0 = cached?.payload ?? landlordPayload(data)
              if (!cached) {
                if (!data.editingListingId) logEvent('listing_publish_mode', { mode: publishMode })
                // 등록 확인사항 동의 기록 — 이번에 동의했을 때만 갱신(재동의 불요 재공개는 기존 유지)
                if (needsTerms) { payload0.terms_agreed_at = new Date().toISOString(); payload0.terms_version = TERMS_VERSION }
                // 지오코딩 1회(등록/수정 시) — 좌표 저장. 키 미설정·실패 시 null(지도는 폴백). 공개 OFF면 생략.
                if (data.showMap !== false) {
                  const coords = await geocodeAddress(payload0.address)
                  if (coords) { payload0.latitude = coords.lat; payload0.longitude = coords.lng }
                }
                submissionRef.current = { key: submissionKey, payload: payload0, actorId: expectedActorId }
              }
              const payload = quiet ? quietPayload(payload0, data) : payload0
              // 저장 전 값 — 가격 인하 판정 재료(수정 모드만)
              let before = null
              if (data.editingListingId) {
                try {
                  const { data: row } = await supabase.from('listings')
                    .select('id, device_id, status, address, category_main, deposit, monthly_rent, transfer_fee, sale_price')
                    .eq('id', data.editingListingId).maybeSingle()
                  before = row ?? null
                } catch (_) { before = null }
              }
              const { data: currentAuth, error: authProblem } = await supabase.auth.getSession()
              if (authProblem || (currentAuth?.session?.user?.id ?? null) !== expectedActorId || (data.editingListingId && editingActorIdRef.current !== expectedActorId) || (!data.editingListingId && submissionId !== creationIdRef.current)) throw new Error('계정이 변경됐어요. 현재 계정에서 자료를 다시 확인해 주세요.')
              const saved = await saveListing({ payload, editingListingId: data.editingListingId, isDemo: data.isDemo, creationId: submissionId, expectedActorId })
              if (!saved?.id) throw new Error('저장 결과를 확인하지 못했어요. 다시 시도해주세요.')
              clearDirty()
              afterSaveRef.current = { before, payload: payload0, saved }
              return saved
            } finally {
              setSaving(false); savingRef.current = false
            }
          }}
          onConfirm={async () => {
            const { before, payload } = afterSaveRef.current ?? {}
            resetSubmission() // 다음 등록은 새 등록 ID로
            if (before && hasPriceDrop(before, { ...before, ...payload })) {
              try {
                const n = await countWatchers(before.id)
                if (n > 0) {
                  const st = await fetchOwnerMessageState(before.id)
                  setPricePrompt({ listing: { ...before, ...payload, id: before.id }, watchers: n, cooldown: !ownerPushAllowed(st.lastPushAt) })
                  return // 시트를 닫을 때 이동한다
                }
              } catch (_) { /* 물어보지 못해도 저장은 끝났다 */ }
            }
            navigate('/a7/landlord')
          }}
          onCancel={() => setShowGate(false)} />
      )}
      {pricePrompt && (
        <PriceNotifyPrompt
          listing={pricePrompt.listing}
          watchers={pricePrompt.watchers}
          cooldown={pricePrompt.cooldown}
          accent="#1e6b6b"
          showToast={setPriceToast}
          onClose={() => { setPricePrompt(null); navigate('/a7/landlord') }}
        />
      )}
      {priceToast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-t13 font-semibold z-50" data-testid="price-notify-toast">{priceToast}</div>}
    </div>
  )
}
