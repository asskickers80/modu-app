import { useState, useRef, useEffect } from 'react'
import TitleEditField from '../../components/TitleEditField'
import { buildSellerTitleDraft } from '../../lib/listingTitle'
import { useNavigate } from 'react-router-dom'
import { useE1, clearE1Draft } from './E1Context'
import { saveListing as persistListing, retireLegacyDraft } from '../../lib/listings'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { queueChangeNotifications, countWatchers, fetchOwnerMessageState } from '../../lib/watchlist'
import { hasPriceDrop, ownerPushAllowed } from '../../lib/watchRules'
import PriceNotifyPrompt from '../../components/PriceNotifyPrompt'
import { recordFieldSources } from '../../lib/fieldSources'
import PublishModeChoice from '../../components/PublishModeChoice'
import { quietPayload, fetchMyQuietCount } from '../../lib/quiet'
import { logEvent } from '../../lib/eventLog'
import { geocodeAddress } from '../../lib/geocode'
import { autofillMeta } from '../../lib/autofillMeta'
import { calcScore } from '../../lib/completeness'
import { findPlaceholderBlocks, BLOCK_LABEL } from '../../lib/draftQuality'
import { normalizeBizno, isValidBiznoFormat, verifyBizno } from '../../lib/bizno'
import { getProfile } from '../../lib/userProfile'
import ListingTermsConfirm from '../../components/ListingTermsConfirm'
import { SELLER_TERMS, TERMS_VERSION } from '../../lib/listingTerms'
import ModuSpinner from '../../components/ModuSpinner'
import EditStepTabs, { E1_EDIT_STEPS } from '../../components/EditStepTabs'

const NAVY = '#1a4d8f'
const NAVY_BG = '#eef2fb'
const GREEN = '#22c55e'
const AMBER = '#d68b2a'

function ProgressBar({ step }) {
  return (
    <div className="flex gap-1.5 px-5 pb-4">
      {[1, 2, 3, 4].map(s => (
        <div key={s} className="flex-1 h-1 rounded-full"
          style={{ backgroundColor: s <= step ? NAVY : '#e5e7eb' }} />
      ))}
    </div>
  )
}


// 실입력 기반 체크리스트 — calcScore(lib/completeness.js)와 동일한 data 필드를 판정에 사용
function buildChecklist(data) {
  return [
    { id: 'address',  label: '주소 입력',      impact: null,            done: !!data.address },
    { id: 'shop',     label: '상호·층·면적',   impact: null,            done: !!data.shopName && !!data.floor && !!data.area },
    { id: 'lease',    label: '임대 조건',      impact: null,            done: !!data.deposit && !!data.monthlyRent },
    { id: 'fee',      label: '희망 권리금',    impact: null,            done: !!data.transferFee },
    { id: 'interior', label: '내부 사진 3장',  impact: '노출 순위 ↑↑',  done: (data.interiorPhotos?.length ?? 0) >= 3 },
    { id: 'exterior', label: '외부 사진',      impact: '신뢰도 ↑',      done: (data.exteriorPhotos?.length ?? 0) > 0 },
    { id: 'proof',    label: '매출 증빙 연동', impact: '신뢰도 ↑↑',     done: !!data.salesProof },
    { id: 'facility', label: '시설·집기 목록', impact: '검색 정확도 ↑', done: (data.facilities?.length ?? 0) > 0 },
  ]
}

// 공개 인증 게이트 모달
function AuthGateModal({ onSave, onConfirm, onCancel, isEdit, initialBizno }) {
  const [step, setStep] = useState('gate') // 'gate' | 'verifying' | 'success' | 'error'
  const [errorMsg, setErrorMsg] = useState('')
  const isSubmitting = useRef(false)       // 이중 제출 방어 — 동기 클릭도 차단
  const [submitting, setSubmitting] = useState(false) // 버튼 disabled 상태
  const [bizno, setBizno] = useState(initialBizno ?? '')
  const [biznoError, setBiznoError] = useState('')

  const handleAuth = async () => {
    if (isSubmitting.current) return       // 이미 진행 중이면 즉시 차단
    const normalized = normalizeBizno(bizno)
    if (!isValidBiznoFormat(normalized)) {
      setBiznoError('사업자등록번호 10자리를 정확히 입력해주세요')
      return
    }
    isSubmitting.current = true
    setSubmitting(true)
    setBiznoError('')
    setStep('verifying')
    try {
      // 공개 직전 진위확인 — 불일치는 차단, 장애는 미검증 통과(완화안)
      const result = await verifyBizno(normalized)
      if (result === 'mismatch') {
        setBiznoError('국세청에 등록되지 않았거나 폐업한 번호예요. 번호를 확인해주세요.')
        setStep('gate')
        isSubmitting.current = false
        setSubmitting(false)
        return
      }
      await onSave({ businessNumber: normalized, biznoVerified: result === 'verified' })
      setStep('success')
    } catch (e) {
      setErrorMsg(e.message ?? '저장 중 오류가 발생했어요')
      setStep('error')
      isSubmitting.current = false         // 에러 시 재시도 허용
      setSubmitting(false)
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
          <h3 className="text-t20 font-bold text-gray-900 mb-2">
            {isEdit ? '매물이 수정됐어요!' : '매물이 공개됐어요!'}
          </h3>
          <p className="text-t14 text-gray-500 mb-6">
            {isEdit ? '변경 내용이 바로 반영됐어요' : '이제 양수자들이 내 매물을 볼 수 있어요'}
          </p>
          <button onClick={onConfirm} className="w-full py-[16px] rounded-2xl text-t16 font-bold text-white"
            style={{ backgroundColor: NAVY }}>
            대시보드로 이동
          </button>
        </div>
      </div>
    )
  }

  if (step === 'error') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <div className="bg-white rounded-3xl mx-5 p-8 text-center">
          <div className="w-16 h-16 rounded-full mx-auto mb-4 flex items-center justify-center"
            style={{ backgroundColor: '#fee2e2' }}>
            <span style={{ fontSize: '28px' }}>❌</span>
          </div>
          <h3 className="text-t18 font-bold text-gray-900 mb-2">저장 실패</h3>
          <p className="text-t13 text-red-500 mb-6 break-all">{errorMsg}</p>
          <button onClick={() => setStep('gate')} className="w-full py-[16px] rounded-2xl text-t16 font-bold text-white"
            style={{ backgroundColor: NAVY }}>
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="bg-white w-full max-w-[390px] rounded-t-3xl px-5 pt-6 pb-10">
        {/* 핸들 */}
        <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-6" />

        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: NAVY_BG }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="11" width="18" height="11" rx="2" stroke={NAVY} strokeWidth="1.6" />
              <path d="M7 11V7a5 5 0 0110 0v4" stroke={NAVY} strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h3 className="text-t16 font-bold text-gray-900">본인인증이 필요해요</h3>
            <p className="text-t12 text-gray-400 mt-0.5">매물 공개 전 1회만 진행해요</p>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 px-4 py-3 mb-4">
          <p className="text-t13 text-gray-600 leading-relaxed">
            공개 전 <strong>사업자등록번호</strong>를 한 번 확인해요. 국세청에 등록된 번호인지만
            보고, 번호는 다른 사람에게 보이지 않아요.
          </p>
        </div>

        {/* 공개 직전 사업자번호 입력 — [F] 게이트 (온보딩엔 안 묻는다) */}
        <div className="mb-5">
          <input
            type="text"
            inputMode="numeric"
            value={bizno}
            onChange={e => { setBizno(e.target.value); setBiznoError('') }}
            placeholder="사업자등록번호 10자리"
            data-testid="bizno-input"
            className="w-full border rounded-2xl px-4 py-3.5 text-t15 outline-none"
            style={{ borderColor: biznoError ? '#dc2626' : '#e5e7eb' }}
          />
          {biznoError && (
            <p className="text-t12 text-red-500 mt-1.5" data-testid="bizno-error">{biznoError}</p>
          )}
        </div>

        {step === 'verifying' ? (
          <div className="flex items-center justify-center gap-3 py-[18px] rounded-2xl border border-gray-100">
            <ModuSpinner size={28} />
            <span className="text-t15 font-semibold text-gray-500">국세청 확인 중...</span>
          </div>
        ) : (
          <button
            disabled={submitting}
            onClick={handleAuth}
            data-testid="bizno-submit"
            className="w-full py-[18px] rounded-2xl text-t16 font-bold text-white transition-all active:scale-[0.98]"
            style={{ backgroundColor: submitting ? '#9ca3af' : NAVY }}>
            확인하고 공개하기
          </button>
        )}

        <button onClick={onCancel} className="w-full py-3 mt-2 text-t14 text-gray-400">
          취소
        </button>
      </div>
    </div>
  )
}

export default function E1Step5() {
  const { user: submittingUser } = useAuth()
  const navigate = useNavigate()
  const { data, update, clearDirty, creationIdRef, submissionRef, resetSubmission, editingActorIdRef } = useE1()
  const editQ = data.editingListingId ? `?edit=${data.editingListingId}` : '' // 단계 이동 시 수정 모드 URL 보존(edit-stability)
  const [showGate, setShowGate] = useState(false)
  const isEdit = !!data.editingListingId
  // 등록 확인사항 동의 — 수정 재공개는 저장된 문안 버전이 현재와 같으면 재동의 불요
  const needsTerms = !(isEdit && data.termsVersion === TERMS_VERSION)
  const [termsAgreed, setTermsAgreed] = useState(false)
  // 공개 방식(파트 B2) — public | quiet. 수정 모드는 선택 없음(공개 상태 유지). 동시 quiet 상한이면 카드 비활성
  const [publishMode, setPublishMode] = useState('public')
  const [quietCount, setQuietCount] = useState(0)
  // 가격 인하 저장 직후 1회 묻는 시트 (2026-09-15 B2). 값이 없으면 시트 자체가 없다
  const [pricePrompt, setPricePrompt] = useState(null)
  const [toast, setToast] = useState('')
  useEffect(() => { if (!isEdit) fetchMyQuietCount().then(setQuietCount) }, [isEdit])

  // 가드 목적: 상호·주소 없는 빈 매물 insert 방지.
  // AI 초안(aiDraft)은 필수 아님 — Gemini 장애 시에도 핵심 사실만 있으면 등록을 완주할 수 있어야 한다.
  if (!data.shopName || !data.address) {
    return (
      <div className="h-screen flex flex-col items-center justify-center px-6 gap-5 text-center">
        <div className="text-[40px]">🏠</div>
        <p className="text-t17 font-bold text-gray-900">아직 매물 작성이 완료되지 않았어요</p>
        <p className="text-t14 text-gray-500 leading-relaxed">
          상호명과 주소는 있어야<br />매물을 공개할 수 있어요
        </p>
        <button onClick={() => navigate(`/e1/1${editQ}`)}
          className="w-full max-w-xs py-4 rounded-2xl text-t15 font-bold text-white"
          style={{ backgroundColor: NAVY }}>
          처음부터 시작
        </button>
      </div>
    )
  }

  const saveListing = async (bizno = {}) => {
    const expectedActorId = submittingUser?.id ?? null
    const { data: initialAuth, error: initialProblem } = await supabase.auth.getSession()
    if (initialProblem || (initialAuth?.session?.user?.id ?? null) !== expectedActorId || (data.editingListingId && editingActorIdRef.current !== expectedActorId)) throw new Error('계정이 변경됐어요. 현재 계정에서 자료를 다시 확인해 주세요.')
    // 조용히 올리기는 공통 서버 계약 밖(기존 직접 저장)이라 비로그인도 허용한다. 일반 공개 신규 등록은 계정이 필요하다.
    const quiet = !data.editingListingId && publishMode === 'quiet'
    if (!data.editingListingId && !expectedActorId && !quiet) throw new Error('로그인한 뒤 다시 시도해 주세요.')
    if (!data.editingListingId && !creationIdRef.current) creationIdRef.current = crypto.randomUUID()
    const submissionId = creationIdRef.current

    // 품질 가드 — 빈칸 문장("(주소)에 위치한 (업종) 점포")이 공개되는 것을 막는다.
    // 생성 경로를 고쳐도 이미 만들어진 글은 여기서만 걸린다.
    const badBlocks = findPlaceholderBlocks(data.aiDraft, data.editedTexts)
    if (badBlocks.length > 0) {
      const names = badBlocks.map(k => BLOCK_LABEL[k] ?? k).join('·')
      throw new Error(
        `${names}에 아직 채워지지 않은 빈칸이 있어요. ` +
        '2단계에서 "모두가 새로 써드릴까요?"로 다시 만들거나 직접 고쳐주세요.'
      )
    }

    // 같은 입력의 재시도는 동의·확인 시각과 좌표까지 같은 제출값을 보존한다(같은 명령 재전송).
    const submissionKey = JSON.stringify({ data, bizno, needsTerms })
    const cachedPayload = submissionRef.current?.key === submissionKey ? submissionRef.current.payload : null
    const payload = cachedPayload ?? {
      // 신규 등록만 유형을 보낸다. 기존 매물 수정은 유형을 바꾸지 않는다(레거시 수정 payload 보존).
      ...(data.editingListingId ? {} : { listing_type: 'seller' }),
      // 등록 확인사항 동의 기록 — 이번에 동의했을 때만 갱신(재동의 불요 재공개는 기존 기록 유지)
      ...(needsTerms ? { terms_agreed_at: new Date().toISOString(), terms_version: TERMS_VERSION } : {}),
      address:        [data.address, data.detailAddress].filter(Boolean).join(' '),
      address_detail: data.detailAddress || null,
      shop_name:        data.shopName,
      shop_name_public: data.shopNamePublic ?? true,
      title: (data.title || buildSellerTitleDraft(data) || null), // 소유주 미수정 시 초안 저장(listing-title)
      floor:          data.floor,
      area:           data.area,
      deposit:        data.deposit,
      monthly_rent:   data.monthlyRent,
      maintenance:    data.maintenance,
      transfer_fee:   data.transferFee,
      transfer_type:  data.transferType,
      monthly_sales:  data.monthlySales,
      biz_type:            data.bizType || null,   // 병행 기간 — 표시용 라벨 유지
      category_main:       data.categoryMain ?? null,
      category_sub:        data.categorySub ?? null,
      ksic_code:           data.ksicCode ?? null,
      is_franchise:        data.isFranchise ?? false,
      franchise_brand_id:  data.franchiseBrandId ?? null,
      franchise_brand_name: data.franchiseBrandName || null,
      ai_draft:       data.aiDraft,
      review_choices: data.reviewChoices,
      edited_texts:   data.editedTexts,
      photos_added:   data.photosAdded,
      image_urls:     [
        ...(data.interiorPhotos || []),
        ...(data.exteriorPhotos || []),
      ].map(p => p.url),
      interior_image_urls: (data.interiorPhotos || []).map(p => p.url),
      exterior_image_urls: (data.exteriorPhotos || []).map(p => p.url),
      sales_proof:    data.salesProof,
      facilities:     data.facilities ?? [],
      facility_age:   data.facilityAge || null, // 시설 연차 (draft-quality — 라벨 그대로 저장)
      // 입지 칩 (ad-frame) — 라벨 그대로 저장, 미입력은 null
      spot_frontage:  data.spotFrontage || null,
      spot_parking:   data.spotParking || null,
      spot_visibility: data.spotVisibility || null,
      item_visibility: data.itemVisibility ?? {},
      // 사업자번호 — 게이트에서 넘어온 값 우선, 없으면 기존 값 유지 (비공개 정보)
      business_number: bizno.businessNumber ?? data.businessNumber ?? null,
      bizno_verified_at: (bizno.biznoVerified ?? data.biznoVerified)
        ? new Date().toISOString() : null,
      // 저장 시점의 주인 닉네임 스냅샷 — DM receiver_name에 사용 (수정 재저장 시 자동 갱신)
      owner_nickname: getProfile().name ?? null,
      // 주소 식별자·건축물대장 (address-autofill) — 컬럼 부재 시 lib/listings OPTIONAL_NEW가 빼고 재시도
      bjd_code: data.bcode || null,
      postal_code: data.postalCode || null,
      building_name: data.buildingRegistry?.buildingName || data.daumBuildingName || null,
      use_approval_date: data.buildingRegistry?.useApprovalDate || null,
      main_purpose: data.buildingRegistry?.mainPurpose || null,
      // 자동 채움 출처 — 표시값은 언제나 floor/area가 단일 소스, 여기는 근거 기록
      autofill: autofillMeta(data),
    }
    // 좌표 저장 — 소유주(E1p)만 하던 것을 양도인에도 적용 (address-autofill §2).
    // 인근 실거래·동향 비교의 위치 키. 지오코딩 1회, 실패는 null(저장을 막지 않는다).
    if (!cachedPayload) {
      const coords = await geocodeAddress(payload.address)
      if (coords?.lat) { payload.latitude = coords.lat; payload.longitude = coords.lng }
      submissionRef.current = { key: submissionKey, payload, actorId: expectedActorId }
    }
    // 저장 공통 헬퍼(seller·landlord 공유). 수정=UPDATE / 신규=INSERT(device_id+status)
    // 초안(status='draft')이 있으면 그 행을 그대로 게시한다 — 데이터 이동 없음(D-1)
    // 찜한 사람 알림 재료 — 수정 모드만: 저장 전 값(가격·사진·증빙)을 읽어 두고 저장 뒤 비교 (파트 A3)
    let before = null
    if (data.editingListingId) {
      try {
        const { data: row } = await supabase.from('listings')
          .select('id, device_id, status, address, shop_name, area, transfer_fee, deposit, monthly_rent, transfer_type, category_main, biz_type, image_urls, sales_proof, review_choices')
          .eq('id', data.editingListingId).maybeSingle()
        before = row ?? null
      } catch (_) { before = null }
    }
    const finalPayload = quiet ? quietPayload(payload, data) : payload
    const { data: currentAuth, error: authProblem } = await supabase.auth.getSession()
    if (authProblem || (currentAuth?.session?.user?.id ?? null) !== expectedActorId || (data.editingListingId && editingActorIdRef.current !== expectedActorId) || (!data.editingListingId && submissionId !== creationIdRef.current)) throw new Error('계정이 변경됐어요. 현재 계정에서 자료를 다시 확인해 주세요.')
    // 일반 공개 신규는 서버 초안(기존 직접 저장 행)을 쓰지 않고 새 ID로 만든다. 조용히 올리기만 초안 행을 그대로 게시한다.
    const saved = await persistListing({
      payload: finalPayload,
      editingListingId: data.editingListingId ?? (quiet ? data.draftListingId ?? null : null),
      isDemo: data.isDemo,
      creationId: submissionId,
      expectedActorId,
    })
    if (!saved?.id) throw new Error('저장 결과를 확인하지 못했어요. 다시 시도해주세요.')
    if (!isEdit && !quiet && data.draftListingId) retireLegacyDraft(data.draftListingId)
    if (!isEdit) logEvent('listing_publish_mode', { mode: publishMode })
    if (before) queueChangeNotifications({ before, after: payload }).catch(() => {})
    // 가격을 내렸을 때만 판매자에게 한 번 물어본다 — 자동 발송은 없다 (판매자 우선, 2026-09-15 B2)
    if (before && hasPriceDrop(before, { ...before, ...payload })) {
      try {
        const n = await countWatchers(before.id)
        if (n > 0) {
          const st = await fetchOwnerMessageState(before.id)
          setPricePrompt({ listing: { ...before, ...payload, id: before.id }, watchers: n, cooldown: !ownerPushAllowed(st.lastPushAt) })
        }
      } catch (_) { /* 물어보지 못해도 저장은 끝난다 */ }
    }
    // 자동 채움 출처 기록(파트 B1) — id 를 아는 경우(수정·서버 초안)만. 실패는 침묵
    const savedId = saved.id
    if (savedId && data.fieldSources && Object.keys(data.fieldSources).length) recordFieldSources(savedId, data.fieldSources).catch(() => {})
    if (data.regStartAt && !data.editingListingId) logEvent('reg_time_to_publish', { sec: Math.round((Date.now() - data.regStartAt) / 1000), mode: data.regStartMode ?? 'manual' })
    clearDirty() // 저장 완료 — 이탈 경고 해제 (edit-unsaved-warn)
    clearE1Draft() // 제출 성공 — 임시저장 초안 삭제
    return saved
  }

  const score = calcScore(data)
  const checklist = buildChecklist(data)
  const doneItems = checklist.filter(c => c.done)
  const missing = checklist.filter(c => !c.done)

  return (
    <div className="h-screen flex flex-col overflow-hidden">

      {/* 헤더 */}
      <div className="shrink-0 bg-white">
        <div className="flex items-center px-5 pt-12 pb-2 gap-2">
          <button onClick={() => navigate(`/e1/3${editQ}`)} className="flex items-center gap-0.5 text-gray-400">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M11 14l-5-5 5-5" stroke="#9ca3af" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="flex-1 text-center text-t16 font-bold text-gray-900">
            {isEdit ? '매물 수정' : '매물 등록'}
          </h1>
          <span className="text-t13 font-bold" style={{ color: NAVY }}>4 / 4</span>
        </div>
        <ProgressBar step={4} />
        <EditStepTabs editId={data.editingListingId} steps={E1_EDIT_STEPS} accent={'#1a4d8f'} />
        <div className="px-5 pb-5 border-b border-gray-50">
          <h2 className="text-t20 font-bold text-gray-900">매물 완성도를 확인해요</h2>
          <p className="text-t13 text-gray-400 mt-1">지금 바로 공개하거나, 더 채운 뒤 공개할 수 있어요</p>
        </div>
      </div>

      {/* 스크롤 영역 */}
      <main className="flex-1 overflow-y-auto px-5 pb-32" style={{ scrollbarWidth: 'none' }}>

        {/* ─── 매물 제목 — 소유주의 것 (listing-title) ─── */}
        <TitleEditField
          value={data.title}
          draft={buildSellerTitleDraft(data)}
          onChange={v => update({ title: v })}
          accent={NAVY}
        />

        {/* ─── 완성도 게이지 ─── */}
        <div className="mt-6 px-5 py-6 rounded-3xl border border-gray-100 text-center"
          style={{ background: 'linear-gradient(135deg, #f7f9ff 0%, #eef2fb 100%)' }}>
          {/* 원형 게이지 */}
          <div className="relative w-32 h-32 mx-auto mb-4">
            <svg width="128" height="128" viewBox="0 0 128 128">
              {/* 배경 원 */}
              <circle cx="64" cy="64" r="54" fill="none" stroke="#e5e7eb" strokeWidth="10" />
              {/* 진행 원 */}
              <circle cx="64" cy="64" r="54" fill="none" stroke={NAVY} strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 54}`}
                strokeDashoffset={`${2 * Math.PI * 54 * (1 - score / 100)}`}
                transform="rotate(-90 64 64)" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[32px] font-black" style={{ color: NAVY }}>{score}%</span>
              <span className="text-t11 text-gray-400 font-medium">완성도</span>
            </div>
          </div>

          <p className="text-t15 font-bold text-gray-900">
            {score >= 80 ? '매물이 거의 완성됐어요!' : score >= 60 ? '기본 정보는 충분해요' : '기본 정보를 더 채워봐요'}
          </p>
          <p className="text-t12 text-gray-400 mt-1">
            {score >= 80 ? '지금 공개해도 좋아요' : '더 채울수록 노출이 올라가요'}
          </p>
        </div>

        {/* ─── 체크리스트 ─── */}
        <div className="mt-6">
          <p className="text-t13 font-bold text-gray-700 mb-3">입력 현황</p>
          <div className="rounded-2xl border border-gray-100 overflow-hidden">
            {checklist.map((item, i) => (
              <div key={item.id}
                data-testid={`check-${item.id}`} data-done={item.done}
                className={`flex items-center gap-3 px-4 py-3.5 ${i < checklist.length - 1 ? 'border-b border-gray-50' : ''}`}>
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

        {/* ─── 더 채우면 ─── */}
        {missing.length > 0 && (
          <div className="mt-5">
            <p className="text-t13 font-bold text-gray-700 mb-3">더 채우면 좋아요</p>
            <div className="flex flex-col gap-2">
              {missing.map(item => (
                <div key={item.id}
                  className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-dashed border-gray-200">
                  <div className="w-5 h-5 rounded-full border-2 border-gray-200 shrink-0" />
                  <span className="text-t13 text-gray-600 flex-1">{item.label}</span>
                  {item.impact && (
                    <span className="text-t11 font-bold px-2 py-0.5 rounded-full shrink-0"
                      style={{ backgroundColor: '#fef3e2', color: AMBER }}>
                      {item.impact}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── 지금 공개해도 되는 이유 ─── */}
        <div className="mt-5 px-4 py-4 rounded-2xl" style={{ backgroundColor: NAVY_BG }}>
          <p className="text-t13 font-bold mb-2" style={{ color: NAVY }}>지금 공개해도 괜찮아요</p>
          <ul className="space-y-1">
            {[
              '기본 팩트 + 모두 초안 = 충분한 정보',
              '공개 후에도 사진·증빙 추가 가능',
              '완성도 높이면 노출 순위 자동 상승',
            ].map(t => (
              <li key={t} className="flex items-start gap-1.5 text-t12 text-gray-600">
                <span style={{ color: NAVY }}>✓</span>
                {t}
              </li>
            ))}
          </ul>
        </div>

        {/* 공개 방식 두 갈래 — 좋은 점·대신 항상 나란히 (파트 B2). 수정 모드는 없음 */}
        {!isEdit && <PublishModeChoice mode={publishMode} onChange={setPublishMode} axis="seller" quietCount={quietCount} accent={NAVY} accentBg={NAVY_BG} />}

        {/* 등록 확인사항 — 공개 직전 동의(법적 고지, 전문 노출 원칙). 버전 동일 재공개는 생략 */}
        {needsTerms && (
          <ListingTermsConfirm terms={SELLER_TERMS} agreed={termsAgreed} onToggle={setTermsAgreed} accent={NAVY} />
        )}

      </main>

      {/* 하단 버튼 */}
      <div className="shrink-0 px-5 py-4 bg-white border-t border-gray-50">
        <button
          onClick={() => setShowGate(true)}
          disabled={needsTerms && !termsAgreed}
          className="w-full py-[18px] rounded-2xl text-t16 font-bold transition-all active:scale-[0.99]"
          style={{
            backgroundColor: (needsTerms && !termsAgreed) ? '#e5e7eb' : NAVY,
            color: (needsTerms && !termsAgreed) ? '#9ca3af' : '#ffffff',
          }}>
          {isEdit ? '수정 완료하기' : publishMode === 'quiet' ? '조용히 올리기' : '매물 공개하기'}
        </button>
        <p className="text-center text-t11 text-gray-400 mt-2">
          공개 전 본인인증 1회 필요 · 언제든 비공개 전환 가능
        </p>
      </div>

      {/* 인증 게이트 모달 */}
      {showGate && (
        <AuthGateModal
          isEdit={isEdit}
          initialBizno={data.businessNumber}
          onSave={saveListing}
          onConfirm={() => {
            resetSubmission() // 다음 등록은 새 등록 ID로
            update({ editingListingId: null }) // 수정 세션 종료
            navigate('/a7/seller')
          }}
          onCancel={() => setShowGate(false)}
        />
      )}

      {pricePrompt && (
        <PriceNotifyPrompt
          listing={pricePrompt.listing}
          watchers={pricePrompt.watchers}
          cooldown={pricePrompt.cooldown}
          accent={NAVY}
          showToast={setToast}
          onClose={() => setPricePrompt(null)}
        />
      )}
      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-t13 font-semibold z-50" data-testid="price-notify-toast">{toast}</div>}

    </div>
  )
}
