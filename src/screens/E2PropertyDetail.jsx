import { detailListingQuery, isManagedListing } from '../lib/listingClient.js'
import { copyListingSource } from '../lib/listingSource.js'
import { isMissingSingleRow } from '../lib/publicDataErrors'
import ManagedListingView from '../components/ManagedListingView'
import { useState, useEffect, useRef } from 'react'
import { displayTitle } from '../lib/listingTitle'
import useSafeBack, { homePath } from '../hooks/useSafeBack'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useToast } from '../hooks/useToast'
import Toast from '../components/Toast'
import { supabase } from '../lib/supabase'
import { isOwnerOf } from '../lib/ownership'
import { softDeleteListing, updateListingStatus } from '../lib/listingStatus'
import DeleteListingDialog from '../components/DeleteListingDialog'
import CloseFlowSheet from '../components/CloseFlowSheet'
import PeerStatsCard from '../components/PeerStatsCard'
import CompletenessNextCard from '../components/CompletenessNextCard'
import GovLinkCard, { GovTextLink } from '../components/GovLinkCard'
import WatchButton, { useWatch } from '../components/WatchButton'
import WatchOwnerCard from '../components/WatchOwnerCard'
import RebStatCard from '../components/RebStatCard'
import ListingAskSection from '../components/ListingAskSection'
import { checkedLabel, registeredLabel } from '../lib/listingDates'
import ListingCheckButton from '../components/ListingCheckButton'
import PriceInquirySheet from '../components/PriceInquirySheet'
import { fetchFieldSources } from '../lib/fieldSources'
import ReviewSection from '../components/ReviewSection'
import QuietReactionCard from '../components/QuietReactionCard'
import { labelFor } from '../lib/quietRules'
import { QUIET_COPY } from '../../config/quiet'
import { fetchResponseHours } from '../lib/watchlist'
import { recordInquiry } from '../lib/inquiryLedger'
import { medianResponseHours, dongOf } from '../lib/watchRules'
import { logEvent } from '../lib/eventLog'
import { startOrOpenConversation } from '../lib/dmStart'
import { useAuth } from '../contexts/AuthContext'
import { getProfile } from '../lib/userProfile'
import { DEEP_BLOCKS_ENABLED } from '../lib/memberTier'
import SectionTabs from '../components/SectionTabs'
import { fetchMarketData } from '../lib/marketData'
import { industryLabel } from '../lib/categories'
import TrustBadges from '../components/TrustBadges'

const NAVY = '#1a4d8f'
const NAVY_BG = '#eef2fb'
// 방문자에게 보이는 상태 — 협의중은 문의를 계속 받는다
const VISITOR_VISIBLE = ['published', 'negotiating']

// ── 유틸 ──────────────────────────────────────────────────
const won = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10)
  return isNaN(n) ? null : `${n.toLocaleString()}만원`
}

const TRANSFER_LABEL = { full: '영업양도', bare: '바닥권리', undecided: '방식 미정' }

// ── 하단 DM 토스트 ─────────────────────────────────────────
function DmBottomSheet({ onClose, onGo, loading, quiet = false }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-[390px] bg-white rounded-t-3xl px-5 pt-5 pb-10">
        <div className="w-10 h-1 rounded-full bg-gray-200 mx-auto mb-5" />
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-t22"
            style={{ backgroundColor: NAVY_BG }}>
            💬
          </div>
          <div>
            <p className="text-t16 font-bold text-gray-900">DM으로 문의 시작</p>
            <p className="text-t12 text-gray-400 mt-0.5">전화번호는 공개되지 않아요</p>
          </div>
        </div>
        <div className="rounded-xl px-4 py-3 mb-5" style={{ backgroundColor: NAVY_BG }}>
          <p className="text-t13 leading-relaxed" style={{ color: NAVY }}>
            문의는 <strong>앱 내 DM</strong>으로만 시작돼요. 번호는 양쪽이 합의해야만 공개됩니다.
            양도자도 여러 문의에 자유롭게 응대할 수 있어요.
          </p>
        </div>
        {quiet && (
          <p className="text-t12 text-gray-500 mb-2" data-testid="quiet-inquiry-attach">{QUIET_COPY.inquiryAttach}</p>
        )}
        <button
          onClick={onGo}
          disabled={loading}
          className="w-full py-[16px] rounded-2xl text-t15 font-bold text-white mb-2.5 disabled:opacity-60"
          style={{ backgroundColor: NAVY }}>
          {loading ? '대화방 만드는 중...' : '💬 DM 대화 시작하기'}
        </button>
        <button onClick={onClose}
          className="w-full py-[14px] rounded-2xl text-t14 font-medium text-gray-400">
          취소
        </button>
      </div>
    </div>
  )
}

// ── 메인 ──────────────────────────────────────────────────
const guOfAddress = (addr = '') => String(addr).split(/\s+/).find(t => /(구|군|시)$/.test(t)) ?? null

export default function E2PropertyDetail() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const safeBack = useSafeBack('/a7/seller') // 인증 콜백 등 막다른 곳으로 되돌아가지 않게 (back-nav-fix)
  const { user } = useAuth()
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadProblem, setLoadProblem] = useState(false) // 조회 실패 — 없는 매물과 구분해 [다시 시도]를 보인다
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [responseHours, setResponseHours] = useState(null) // "보통 h시간 안에 답해요" — 이력 5건 이상일 때만
  const [showDm, setShowDm] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [showCloseFlow, setShowCloseFlow] = useState(false) // 마감 흐름 시트 (close-flow-peer-stats)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  // 화면(id·계정)이 바뀐 뒤 늦게 끝난 변경이 다른 화면에 반영되지 않도록 현재 화면 표식을 비교한다.
  const scopeRef = useRef('')
  scopeRef.current = id + '|' + (user?.id ?? '')
  const scopeNow = () => { const mine = scopeRef.current; return () => scopeRef.current === mine }

  // 매물 내리기(소프트 삭제) — status='deleted', 되돌릴 수 없음. E2L과 동일 정책(공용 lib).
  const handleDelete = async () => {
    setShowDeleteConfirm(false)
    if (listing?.id !== id) return
    const stillHere = scopeNow()
    const { error } = await softDeleteListing(listing.id)
    if (!stillHere()) return
    if (error) { showToast('내리기에 실패했어요. 다시 시도해 주세요.'); return }
    showToast('매물을 내렸어요')
    navigate('/a7/seller', { replace: true })
  }
  const [showShare, setShowShare] = useState(false)
  const [showDmGate, setShowDmGate] = useState(false)
  const [gateMode, setGateMode] = useState('inquiry') // 'inquiry' | 'bookmark'
  const [dmLoading, setDmLoading] = useState(false)
  const [photoIdx, setPhotoIdx] = useState(0)
  const [market, setMarket] = useState(null)       // 실거래 컨텍스트 (API 성공 시에만)
  const [district, setDistrict] = useState(null)   // 상권(300m) — 모두에 질문하기 답변 재료
  const [askPrice, setAskPrice] = useState(false)  // ③ 시세·권리금 질문 → 모두에 시세 물어보기
  const [fieldSourceMap, setFieldSourceMap] = useState({}) // auto 필드는 답변 재료에서 제외 (파트 A4)
  const [marketOpen, setMarketOpen] = useState(false)
  const scrollRef = useRef(null) // 섹션 앵커 탭 점프 기준 (ad-frame)
  const { toast, showToast } = useToast()
  // 찜 — 서버 저장(watchlist) + 즉시 토스트 (파트 A2). 게이트는 handleBookmark 가 담당
  const watch = useWatch({ type: 'listing', id, listing, showToast })
  const bookmarked = watch.watched

  useEffect(() => {
    let active = true
    setLoading(true)
    setListing(null)
    setNotFound(false)
    setLoadProblem(false)
    detailListingQuery(id)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          // 없는 매물(404)만 '찾을 수 없어요'. 인증·네트워크·서버 오류는 다시 시도할 수 있게 구분한다.
          if (isMissingSingleRow(error)) setNotFound(true)
          else setLoadProblem(true)
        } else if (!data) {
          setNotFound(true)
        } else if (data.status === 'draft') {
          // 초안은 상세 화면이 아니라 등록 이어하기로 (게시 전 매물)
          navigate(`/e1/1?edit=${data.id}`, { replace: true })
        } else if (data.status === 'deleted') {
          setNotFound(true) // 내린(소프트 삭제) 매물 = 소유자에게도 비노출(영구)
        } else if (!VISITOR_VISIBLE.includes(data.status) && !isOwnerOf(data, user?.id)) {
          // 숨김·거래완료 매물은 주인에게만 보임 — 남이면 없는 매물 취급.
          // 협의중은 탐색에 계속 노출되므로 방문자도 볼 수 있다 (협의 결렬 대비 대기 수요).
          setNotFound(true)
        } else {
          // 비공개 컬럼은 상세 화면에서 쓰지 않으므로 클라이언트 객체에서 떼어낸다.
          // (네트워크 레벨 완전 차단은 RLS 몫 — PROGRESS 보안 부채 참조)
          const { business_number, bizno_verified_at, ...safe } = data // eslint-disable-line no-unused-vars
          setListing(copyListingSource(safe, data))
          // 본인 매물이 아닌 레거시 매물만 조회수 증가 (관리형 매물의 조회수는 서버 집계 전까지 올리지 않는다)
          if (!isManagedListing(data) && !isOwnerOf(data, user?.id)) {
            supabase.from('listings')
              .update({ views: (data.views ?? 0) + 1 })
              .eq('id', id)
              .then().catch()
          }
        }
        setLoading(false)
      })
      .catch(() => { if (active) { setLoadProblem(true); setLoading(false) } })
    return () => { active = false }
  }, [id, user?.id, loadAttempt]) // user 로드 후 소유 판정(isOwnerOf user_id) 재평가 — 렌더 isOwner와 일치

  // 주변 실거래 컨텍스트 — 실데이터(dataSource 'api')일 때만 카드 표시, 실패·더미는 숨김
  // 응답 시간(파트 A7) — 이 양도인의 첫 답장 이력 중앙값, 5건 미만이면 표시 안 함
  useEffect(() => {
    if (!listing?.device_id || isManagedListing(listing) || isOwnerOf(listing, user?.id)) return
    let alive = true
    fetchResponseHours(listing.device_id).then(hs => { if (alive) setResponseHours(medianResponseHours(hs)) })
    return () => { alive = false }
  }, [listing?.device_id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!listing?.id || isManagedListing(listing)) return
    let alive = true
    fetchFieldSources(listing.id).then(m => { if (alive) setFieldSourceMap(m ?? {}) })
    return () => { alive = false }
  }, [listing?.id])

  useEffect(() => {
    if (!listing?.address || isManagedListing(listing)) return
    fetchMarketData({ address: listing.address, area: listing.area })
      .then(({ priceData, districtData }) => {
        if (priceData?.dataSource === 'api' && priceData.transactionCount > 0) {
          setMarket(priceData)
        }
        if (districtData?.dataSource === 'api') setDistrict(districtData)
      })
      .catch(() => {})
  }, [listing])

  // 문의 게이트에서 가입하고 돌아온 경우(?contact=1) 문의 시트를 자동으로 다시 연다.
  // 단 돌아와 보니 본인 매물이면(소유자 모드) 문의는 무의미 → 열지 않는다.
  useEffect(() => {
    if (!listing || isManagedListing(listing)) return // 관리형 매물의 직접 문의는 준비 중
    if (searchParams.get('contact') === '1' && !isOwnerOf(listing, user?.id)) setShowDm(true)
  }, [listing, searchParams, user?.id])

  // 열람은 비로그인 개방. 행동(문의=DM)만 [F] 게이트 — 역할 미확정/방문자는 가입 유도.
  const handleContact = () => {
    // [F] 행동 게이트 = 계정(세션) 판정 하나로 통일 (IDENTITY-MODEL). 역할/category 신호 폐기.
    // 비로그인이면 역할이 뭐든 가입 유도, 로그인(세션)이면 통과.
    if (!user) { setGateMode('inquiry'); setShowDmGate(true); return }
    setShowDm(true)
  }

  const handleBookmark = () => {
    // 찜도 동일 행동 게이트 — 비로그인은 저장 불가(로그인 유도), 로그인이면 토글.
    if (!user) { setGateMode('bookmark'); setShowDmGate(true); return }
    watch.toggle()
  }

  const handleStartDm = async () => {
    setDmLoading(true)
    // 대화 시작 공통 로직(lib/dmStart) — E2L과 공유(복제 금지)
    if (bookmarked) logEvent('inquiry_after_watch', { listingId: listing.id })
    if (listing.visibility === 'quiet') recordInquiry({ source: 'other', channel: 'app', status: 'sent', stage: 'quiet' }).catch(() => {}) // 비공개 단계 문의 기록 (파트 B7)
    logEvent('inquiry_sent', { stage: listing.visibility === 'quiet' ? 'quiet' : 'public', listingId: listing.id })
    const { ok } = await startOrOpenConversation({ listing, navigate, from: bookmarked ? 'watch' : 'search' })
    if (!ok) {
      setDmLoading(false)
      showToast('문의 시작 중 오류가 났어요. 다시 시도해 주세요.')
    }
  }

  // ── 로딩 스켈레톤 ──
  if (loading) {
    return (
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="h-[240px] bg-gray-100 animate-pulse shrink-0" />
        <div className="px-5 pt-5 space-y-3">
          <div className="h-6 bg-gray-200 rounded animate-pulse w-2/3" />
          <div className="h-4 bg-gray-100 rounded animate-pulse w-full" />
          <div className="h-4 bg-gray-100 rounded animate-pulse w-1/2" />
          <div className="h-32 bg-gray-50 rounded-2xl animate-pulse mt-4" />
        </div>
      </div>
    )
  }

  // ── 조회 실패 (없는 매물과 구분) ──
  if (loadProblem) {
    return (
      <div className="h-screen flex flex-col items-center justify-center px-6 gap-5 text-center" role="alert">
        <div className="text-[40px]">⚠️</div>
        <p className="text-t17 font-bold text-gray-900">매물을 불러오지 못했어요</p>
        <p className="text-t14 text-gray-500 leading-relaxed">잠시 후 다시 시도해 주세요</p>
        <button onClick={() => setLoadAttempt(n => n + 1)}
          className="w-full max-w-xs py-4 rounded-2xl text-t15 font-bold text-white"
          style={{ backgroundColor: NAVY }}>
          다시 시도
        </button>
        <button onClick={safeBack} className="text-t14 text-gray-500 min-h-11">돌아가기</button>
      </div>
    )
  }

  // ── 매물 없음 ──
  if (notFound || !listing) {
    return (
      <div className="h-screen flex flex-col items-center justify-center px-6 gap-5 text-center">
        <div className="text-[40px]">🔍</div>
        <p className="text-t17 font-bold text-gray-900">매물을 찾을 수 없어요</p>
        <p className="text-t14 text-gray-500 leading-relaxed">
          삭제됐거나 잘못된 주소일 수 있어요
        </p>
        <button onClick={safeBack}
          className="w-full max-w-xs py-4 rounded-2xl text-t15 font-bold text-white"
          style={{ backgroundColor: NAVY }}>
          돌아가기
        </button>
      </div>
    )
  }

  const photos = listing.image_urls ?? []
  // 소유자 모드 — 본문은 방문자와 동일하게 두고 액션만 교체한다 (공개 모습 확인 목적).
  // 판정은 조회 단계(useEffect)와 같은 isOwnerOf(단일 소스) 기준.
  const isOwner = isOwnerOf(listing, user?.id)

  // 상태 전환 — A7 더보기 시트와 같은 규칙·같은 소유권 조건
  const changeStatus = async (next, msg) => {
    if (listing?.id !== id) return
    const stillHere = scopeNow()
    setStatusBusy(true)
    const { error } = await updateListingStatus(listing.id, next)
    if (!stillHere()) return
    setStatusBusy(false)
    if (error) {
      showToast('상태 변경에 실패했어요. 다시 시도해 주세요.')
      return
    }
    setListing(l => copyListingSource({ ...l, status: next }, l))
    showToast(msg)
  }

  // 관리형(공통 API) 매물 — 공개 응답에 없는 항목은 지어내지 않는 전용 화면. 소유자는 정보 수정·상태 변경.
  if (isManagedListing(listing)) return (
    <ManagedListingView row={listing} viewerIsOwner={isOwner} busy={statusBusy} onBack={safeBack}
      onEdit={() => navigate('/e1/1?edit=' + encodeURIComponent(listing.id))}
      onStatus={async (next, consent) => {
        if (listing.id !== id) return false
        const stillHere = scopeNow()
        setStatusBusy(true)
        try {
          const { error } = await updateListingStatus(listing.id, next, { consent })
          if (!stillHere()) return false
          if (error) throw error
          if (next === 'deleted') { navigate('/a7/seller', { replace: true }); return true }
          const result = await detailListingQuery(listing.id)
          if (!stillHere()) return false
          if (result.error) throw result.error
          setListing(result.data)
          return true
        } catch (error) {
          if (stillHere()) showToast(error?.message || '변경하지 못했어요. 다시 확인해 주세요.')
          throw error
        } finally { if (stillHere()) setStatusBusy(false) }
      }} />
  )

  // 전환 규칙: published ↔ negotiating, 숨기기 ↔ 공개. 거래 종료(팔림 포함)는
  // '매물 내리기' 마감 흐름 하나로 통일 — 별도 '거래 완료' 버튼 없음 (close-flow-peer-stats).
  const statusActions = !isOwner ? [] : [
    listing.status === 'published' && {
      id: 'negotiate', label: '🤝 협의 시작',
      onClick: () => changeStatus('negotiating', '협의 중으로 바꿨어요'),
    },
    listing.status === 'negotiating' && {
      id: 'republish', label: '↩️ 공개 중으로',
      onClick: () => changeStatus('published', '다시 공개 중으로 바꿨어요'),
    },
    listing.status === 'published' && {
      id: 'hide', label: '🙈 숨기기',
      onClick: () => changeStatus('hidden', '매물을 숨겼어요'),
    },
    listing.status === 'hidden' && {
      id: 'publish', label: '👀 공개 전환',
      onClick: () => changeStatus('published', '매물을 다시 공개했어요'),
    },
  ].filter(Boolean)
  // 옛 매물(device_id 없이 저장된 익명 매물)은 양도자를 특정할 수 없어 문의 불가
  const canContact = !!listing.device_id
  const transferLabel = TRANSFER_LABEL[listing.transfer_type] ?? null
  const isBusinessTransfer = listing.transfer_type === 'full'

  // AI 초안 블록: 항목별 비공개(item_visibility[key]===false) 또는 검수 '숨김'이면 미표시
  const draft = listing.ai_draft || {}
  const choices = listing.review_choices || {}
  const edited = listing.edited_texts || {}
  const visibility = listing.item_visibility || {}
  // draftKey: ai_draft 안의 키가 블록 id와 다를 때(camelCase) 명시 — location_spot ↔ locationSpot
  // (블록 id는 검수·edited_texts·item_visibility의 키, ai_draft는 Gemini 응답 스키마 키)
  const blockText = (key, draftKey = key) => {
    if (visibility[key] === false) return null
    if (choices[key] === 'hide') return null
    return edited[key] ?? draft[draftKey] ?? null
  }
  const description = blockText('description')
  const facilityText = blockText('facility')
  const salesText = blockText('salesAnalysis')
  // 프랜차이즈 블록(draft-quality) — 매물이 프랜차이즈이고 초안에 있을 때만
  const franchiseText = listing.is_franchise ? blockText('franchise') : null
  // 심화 블록(특이사항·경쟁력) — 멤버십 플래그 게이트 (memberTier.DEEP_BLOCKS_ENABLED 전환 시 활성)
  const highlightsText = DEEP_BLOCKS_ENABLED ? blockText('highlights') : null
  const competitivenessText = DEEP_BLOCKS_ENABLED ? blockText('competitiveness') : null
  // 입지 블록 (ad-frame) — 이 건물·이 자리
  const spotText = blockText('location_spot', 'locationSpot')
  // 섹션 그룹 (ad-frame): 기본 정보 → 시설 → 영업 → 입지 → 상권 → 경쟁력. 내용 있는 것만.
  const hasFacility = (listing.facilities?.length > 0 || facilityText)
  const hasBiz = !!(won(listing.monthly_sales) || franchiseText)
  const SECTIONS = [
    { id: 'basic', label: '기본 정보' },
    hasFacility && { id: 'facility', label: '시설' },
    hasBiz && { id: 'biz', label: '영업' },
    spotText && { id: 'spot', label: '입지' },
    market && { id: 'market', label: '상권' },
    (highlightsText || competitivenessText) && { id: 'edge', label: '경쟁력' },
  ].filter(Boolean)

  const facts = [
    transferLabel && { label: '양도방식', value: transferLabel },
    (industryLabel(listing) ?? listing.biz_type) &&
      { label: '업종', value: industryLabel(listing) ?? listing.biz_type },
    listing.is_franchise === true && {
      label: '프랜차이즈',
      value: listing.franchise_brand_name || '가맹점',
    },
    (listing.floor || listing.area) && {
      label: '층 / 면적',
      value: [listing.floor, listing.area && `${listing.area}㎡`].filter(Boolean).join(' / '),
    },
    won(listing.deposit) && { label: '보증금', value: won(listing.deposit) },
    won(listing.monthly_rent) && { label: '월세', value: won(listing.monthly_rent) },
    won(listing.maintenance) && { label: '관리비', value: won(listing.maintenance) },
  ].filter(Boolean)

  return (
    <div className="h-screen flex flex-col overflow-hidden">

      {/* ── 소유자 안내 바 — 지금 보는 화면이 방문자에게 보이는 모습임을 알린다 ── */}
      {isOwner && (
        <div
          data-testid="owner-notice-bar"
          className="shrink-0 px-5 py-2 text-center"
          style={{ backgroundColor: NAVY_BG }}>
          <p className="text-t12 font-medium" style={{ color: NAVY }}>
            내 매물이에요 · 방문자에게 이렇게 보여요
          </p>
          {/* 등록일은 본인 화면에만 (판매자 우선, 2026-09-15) */}
          {registeredLabel(listing) && (
            <p className="text-t11 mt-0.5" style={{ color: NAVY, opacity: 0.7 }} data-testid="owner-registered-at">{registeredLabel(listing)}</p>
          )}
          {/* 아직 있다는 신호 — 방문자에게 보이는 유일한 시간 정보를 판매자가 직접 갱신한다 (2026-09-15) */}
          <div className="flex justify-center">
            <ListingCheckButton listing={listing} accent={NAVY} showToast={showToast}
              onChecked={at => setListing(l => ({ ...l, last_checked_at: at }))} />
          </div>
        </div>
      )}

      {/* 최근 확인일 — 방문자에게 보여주는 유일한 시간 정보. 기록이 없으면 줄 자체가 없다 (판매자 우선, 2026-09-15) */}
      {!isOwner && checkedLabel(listing) && (
        <div className="shrink-0 px-5 pt-2">
          <p className="text-t11 text-gray-500" data-testid="listing-checked-at">{checkedLabel(listing)}</p>
        </div>
      )}

      {/* quiet 라벨 — 창업준비자 화면 고정 1줄 (2026-09-12 파트 B5) */}
      {!isOwner && listing.visibility === 'quiet' && (
        <div className="shrink-0 px-5 py-2" style={{ backgroundColor: '#fbf0e0' }} data-testid="quiet-label">
          <p className="text-t12 font-medium" style={{ color: '#A65A0C' }}>{labelFor('seller')}</p>
        </div>
      )}

      {/* ── 스크롤 영역 ── */}
      <SectionTabs sections={SECTIONS} scrollRef={scrollRef} accent={NAVY} accentBg={NAVY_BG} />

      <main ref={scrollRef} className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>

        {/* 문의 동향 (소유자 전용) — 표본 부족이면 스스로 침묵 (close-flow-peer-stats §4) */}
        {isOwner && (
          <div className="px-5 pt-3">
            <PeerStatsCard listing={listing} axis="seller" />
            {/* 완성도 '다음 1개' 카드 (파트 C2) + 정부 지원 연결 (파트 D3) — 등록 완료 화면이 없어 소유자 뷰 상단에 */}
            <div className="mt-3">
              <QuietReactionCard listing={listing} showToast={showToast} onChanged={() => setListing(l => ({ ...l, visibility: 'public' }))} />
              <WatchOwnerCard listing={listing} showToast={showToast} />
              <CompletenessNextCard listing={listing} />
              <GovLinkCard place="listing_owner" keys={['sbiz365_ai', 'sbiz24']} title="양도·폐업 관련 정부 지원을 확인할 수 있어요" accent={NAVY} />
            </div>
          </div>
        )}

        {/* ① 히어로 이미지 */}
        <div className="relative h-[240px] shrink-0 overflow-hidden"
          style={{ backgroundColor: '#e5e7eb' }}>
          {photos.length > 0 ? (
            <img
              src={photos[photoIdx]}
              alt={listing.shop_name}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2">
              <svg width="36" height="36" viewBox="0 0 20 20" fill="none">
                <rect x="1" y="3" width="18" height="14" rx="2" stroke="#9ca3af" strokeWidth="1.2" />
                <circle cx="7.5" cy="9" r="2" stroke="#9ca3af" strokeWidth="1.2" />
                <path d="M1 14l5-4 4 3 2.5-2 6.5 5.5" stroke="#9ca3af" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
              <span className="text-t12 text-gray-400">등록된 사진이 없어요</span>
            </div>
          )}

          {/* 상단 버튼들 */}
          <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 pt-12">
            <div className="flex gap-2">
              <button onClick={safeBack}
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'rgba(0,0,0,0.25)' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M11 14l-5-5 5-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {/* 홈으로 — 하단 탭이 없는 깊은 화면의 탈출구 (back-nav-fix) */}
              <button onClick={() => navigate(homePath(), { replace: true })}
                data-testid="go-home"
                aria-label="홈으로"
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'rgba(0,0,0,0.25)' }}>
                <svg width="17" height="17" viewBox="0 0 22 22" fill="none">
                  <path d="M3 9.5L11 3l8 6.5V19a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z" stroke="white" strokeWidth="1.7" strokeLinejoin="round" />
                  <path d="M8 20v-7h6v7" stroke="white" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="flex gap-2">
              {/* 찜은 방문자 전용 — 내 매물엔 뜨지 않는다 */}
              {!isOwner && (
                <button
                  onClick={handleBookmark}
                  aria-label="찜"
                  aria-pressed={bookmarked}
                  className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: 'rgba(0,0,0,0.25)' }}>
                  <svg width="16" height="18" viewBox="0 0 16 18" fill={bookmarked ? 'white' : 'none'}>
                    <path d="M2 2h12v14l-6-4-6 4V2z" stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
              <button
                onClick={() => setShowShare(true)}
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'rgba(0,0,0,0.25)' }}>
                <svg width="17" height="17" viewBox="0 0 17 17" fill="none">
                  <circle cx="3" cy="8.5" r="2" stroke="white" strokeWidth="1.5" />
                  <circle cx="14" cy="3" r="2" stroke="white" strokeWidth="1.5" />
                  <circle cx="14" cy="14" r="2" stroke="white" strokeWidth="1.5" />
                  <path d="M5 7.5l7-4M5 9.5l7 4" stroke="white" strokeWidth="1.4" />
                </svg>
              </button>
            </div>
          </div>

          {/* 양도방식 배지 */}
          {transferLabel && (
            <div className="absolute bottom-3 left-4">
              <span className="px-2.5 py-1 rounded-lg text-t11 font-bold text-white"
                style={{ backgroundColor: isBusinessTransfer ? NAVY : '#374151' }}>
                {transferLabel}
              </span>
            </div>
          )}

          {/* 사진 인디케이터 */}
          {photos.length > 1 && (
            <div className="absolute bottom-3 right-4 flex items-center gap-1.5">
              {photos.map((_, i) => (
                <button key={i} onClick={() => setPhotoIdx(i)}
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: i === photoIdx ? 'white' : 'rgba(255,255,255,0.45)' }} />
              ))}
            </div>
          )}
        </div>

        <div className="px-5 pt-5 pb-36">

          {/* 비공개 상태 안내 (주인에게만 보이는 경우) */}
          {listing.status !== 'published' && (
            <div
              data-testid="status-banner"
              className="mb-4 px-4 py-3 rounded-xl" style={{ backgroundColor: '#fef3e2' }}>
              <p className="text-t12 font-bold" style={{ color: '#d68b2a' }}>
                {listing.status === 'negotiating'
                  // 협의중은 방문자에게도 보이는 상태 — 주인/방문자 문구를 나눈다
                  ? (isOwner
                      ? '🤝 협의 중이에요 — 탐색에 계속 노출되고 문의도 받을 수 있어요'
                      : '🤝 협의 중인 매물이에요 — 문의는 계속 받고 있어요')
                  : listing.status === 'completed'
                  ? '🤝 거래완료된 매물이에요 — 나에게만 보여요'
                  : listing.status === 'example'
                  ? '✦ 예시 매물이에요 — 실제 등록하려면 상호명·주소를 실제 값으로 바꿔 다시 등록해주세요'
                  : '🙈 숨김 상태예요 — 탐색에 노출되지 않고 나에게만 보여요'}
              </p>
            </div>
          )}

          {/* ② 핵심 헤드라인 */}
          <div className="mb-5">
            <h1 className="text-t22 font-bold text-gray-900 mb-1">
              {displayTitle(listing)}
            </h1>
            {listing.address && (
              <p className="text-t13 text-gray-400">{listing.address}</p>
            )}
            {/* 동네 찜 — 이 동네 새 매물 주 1회 (파트 A1 area). 내 매물엔 없음 */}
            {listing.address && !isOwner && (
              <div className="mt-2">
                <WatchButton type="area" id={listing.bjd_code || dongOf(listing.address)} showToast={showToast}
                  label={`${dongOf(listing.address) ?? '이 동네'} 새 매물 알림`} accent={NAVY} testId="watch-area" />
              </div>
            )}
            <TrustBadges listing={listing} />
            {won(listing.transfer_fee) && (
              <div className="flex items-end gap-2 mt-3">
                <span className="text-t13 text-gray-500">희망 권리금</span>
                <span className="text-[28px] font-black leading-none" style={{ color: NAVY }}>
                  {won(listing.transfer_fee)}
                </span>
              </div>
            )}
          </div>

          {/* ③ 기본 팩트 그리드 */}
          <div id="sec-basic" className="scroll-mt-2" />
          {facts.length > 0 && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4">
              <p className="text-t12 font-bold text-gray-400 mb-3">기본 팩트</p>
              <div className="grid grid-cols-2 gap-y-3 gap-x-4">
                {facts.map(({ label, value }) => (
                  <div key={label}>
                    <p className="text-t11 text-gray-400">{label}</p>
                    <p className="text-t13 font-semibold text-gray-800 mt-0.5">{value}</p>
                  </div>
                ))}
              </div>

              {/* 양도방식 설명 */}
              {transferLabel && listing.transfer_type !== 'undecided' && (
                <div className="mt-3 pt-3 border-t border-gray-50 flex items-start gap-2">
                  <span className="text-t10 font-bold px-1.5 py-0.5 rounded mt-0.5 shrink-0"
                    style={{ backgroundColor: NAVY_BG, color: NAVY }}>ⓘ</span>
                  <p className="ad-note text-gray-400">
                    {isBusinessTransfer
                      ? '영업양도: 매출·단골·브랜드까지 통째로 넘겨요. 매출 증빙을 요청할 수 있어요.'
                      : '바닥권리: 자리값과 시설 잔존가만 넘겨요. 영업 내용은 포함 안 돼요.'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ④ 모두가 쓴 설명문 */}
          {description && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="px-2 py-0.5 rounded-md text-t11 font-bold text-white bg-gray-700">
                  모두 작성 ✦
                </span>
                <span className="text-t11 text-gray-400">
                  {Object.keys(listing.review_choices ?? {}).length > 0
                    ? '모두가 쓰고 양도자가 검수했어요'
                    : '모두가 써본 초안이에요'}
                </span>
              </div>
              <p className="ad-body text-gray-700">
                {description}
              </p>
            </div>
          )}

          {/* ⑤ 시설 정보 */}
          {hasFacility && <div id="sec-facility" className="scroll-mt-2" />}
          {(listing.facilities?.length > 0 || facilityText) && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4">
              <p className="text-t15 font-bold text-gray-900 mb-3">🔧 시설 정보</p>
              {listing.facilities?.length > 0 && (
                <div className="flex flex-col gap-2 mb-2">
                  {listing.facilities.map((f, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: NAVY }} />
                      <p className="text-t13 text-gray-700">{f}</p>
                    </div>
                  ))}
                </div>
              )}
              {facilityText && (
                <p className="ad-body text-gray-600">{facilityText}</p>
              )}
            </div>
          )}

          {/* ⑤-1 영업(프랜차이즈·매출) 섹션 시작 */}
          {hasBiz && <div id="sec-biz" className="scroll-mt-2" />}
          {/* 프랜차이즈 — 공정위 등록 정보 기반 (독립 점포는 미표시) */}
          {franchiseText && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4" data-testid="e2-franchise">
              <p className="text-t15 font-bold text-gray-900 mb-2">🏪 프랜차이즈</p>
              <p className="ad-body text-gray-700">{franchiseText}</p>
              <p className="mt-2 text-t11 text-gray-400">ⓘ 공정거래위원회 가맹사업 등록 정보와 확인된 사실 기반이에요</p>
            </div>
          )}

          {/* 입지 — 이 건물·이 자리 (상권 카드 앞) */}
          {spotText && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4" id="sec-spot" data-testid="e2-location-spot">
              <p className="text-t15 font-bold text-gray-900 mb-2">📍 입지</p>
              <p className="ad-body text-gray-700">{spotText}</p>
              <p className="ad-note mt-2 text-gray-400">ⓘ 층수·접면·주차 등 입력하신 조건과 반경 100m 실데이터 기반이에요</p>
            </div>
          )}

          {/* ⑤-2 심화 블록(특이사항·경쟁력) — 멤버십 출시 시 플래그 전환만으로 활성 */}
          {(highlightsText || competitivenessText) && <div id="sec-edge" className="scroll-mt-2" />}
          {highlightsText && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4" data-testid="e2-highlights">
              <p className="text-t15 font-bold text-gray-900 mb-2">📌 특이사항</p>
              <p className="ad-body text-gray-700">{highlightsText}</p>
            </div>
          )}
          {competitivenessText && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4" data-testid="e2-competitiveness">
              <p className="text-t15 font-bold text-gray-900 mb-2">🏆 경쟁력 분석</p>
              <p className="ad-body text-gray-700">{competitivenessText}</p>
              <p className="mt-2 text-t11 text-gray-400">ⓘ 상권 실데이터 기반 참고 해석이에요</p>
            </div>
          )}

          {/* 상권 섹션 끝 — 정부 데이터로 더 보기 (파트 D3, 소개글 본문에는 넣지 않는다) */}
          {market && (
            <GovTextLink place="listing_market" linkKey="sbiz365_home" text="이 동네 상권을 더 자세히 보려면 소상공인365" />
          )}

          {/* ⑥ 매출 정보 */}
          {won(listing.monthly_sales) && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-4">
              <div className="flex items-center gap-2 mb-3">
                <p className="text-t15 font-bold text-gray-900">💰 매출 정보</p>
                {listing.sales_proof && (
                  <span className="text-t10 px-2 py-0.5 rounded-full font-bold"
                    style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
                    증빙 연동
                  </span>
                )}
              </div>
              <div className="flex items-end gap-2 mb-2">
                <span className="text-t13 text-gray-500">월 평균 매출</span>
                <span className="text-[24px] font-black leading-none text-gray-900">
                  {won(listing.monthly_sales)}
                </span>
              </div>
              {salesText && (
                <p className="ad-body text-gray-600 mb-2">{salesText}</p>
              )}
              <div className="mt-2 pt-3 border-t border-gray-50">
                <p className="text-t11 text-gray-400">
                  ⓘ DM 문의 후 진지한 양수자에게만 세부 내역을 공개합니다.
                </p>
              </div>
            </div>
          )}

          {/* 주변 실거래 참고 — 접을 수 있는 카드, 실데이터 있을 때만 */}
          {/* 상권 섹션 첫 줄 — 한국부동산원 비교선 (파트 A2-b). 통계가 없으면 아무것도 없음 */}
          <RebStatCard source={listing} monthlyRent={listing.monthly_rent} area={listing.area} place="listing_detail" mineLabel="listing" accent={NAVY} compact />
          {market && <div id="sec-market" className="scroll-mt-2" />}
          {market && (
            <div className="rounded-2xl border border-gray-100 mb-4 overflow-hidden">
              <button
                onClick={() => setMarketOpen(o => !o)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left">
                <p className="text-t13 font-bold text-gray-900">📊 주변 실거래 참고</p>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"
                  style={{ transform: marketOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                  <path d="M3 5l4 4 4-4" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {marketOpen && (
                <div className="px-4 pb-4">
                  <div className="flex gap-4">
                    <div>
                      <p className="text-t11 text-gray-400">최근 3개월 실거래</p>
                      <p className="text-t15 font-bold text-gray-900 mt-0.5">{market.transactionCount}건</p>
                    </div>
                    {market.avgPricePerM2 && (
                      <div>
                        <p className="text-t11 text-gray-400">㎡당 평균 매매가</p>
                        <p className="text-t15 font-bold text-gray-900 mt-0.5">
                          {market.avgPricePerM2.toLocaleString()}만원
                        </p>
                      </div>
                    )}
                  </div>
                  <p className="text-t11 text-gray-400 mt-3">
                    국토교통부 실거래가 공개시스템 · 같은 시군구 상업용 부동산 기준 참고용
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 모두에 질문하기 — 상권 섹션 아래 (2026-09-13 파트 A6). 공개 정보 창구이고, 주인에게 묻는 건 [문의하기] */}
          {!isOwner && (
            <ListingAskSection
              listing={listing}
              extra={{ sbizRadius: district?.similarBizCount, sbizMix: district?.topCategories?.map(c => c.name ?? c.category ?? c), gu: guOfAddress(listing.address), roadFace: listing.spot_frontage, fieldSources: fieldSourceMap }}
              accent={NAVY}
              showToast={showToast}
              onPriceInquiry={() => setAskPrice(true)}
            />
          )}

          {/* 주의 문구 */}
          <p className="text-t11 text-gray-300 text-center leading-relaxed">
            이 페이지의 정보는 양도자가 직접 입력했습니다.<br />
            모두는 거래 당사자가 아니며, 계약 전 반드시 직접 확인하세요.
          </p>

        </div>
        {/* 방문 후기 — 가서 본 것의 기록. 평가·별점 없음. 로그인 회원만, 내려간 매물은 비노출 (2026-09-12 파트 A3·A4) */}
        <div className="px-5 pb-6">
          <ReviewSection targetType="listing" targetId={listing.id} listing={listing} user={user} role={isOwner ? 'owner' : 'visitor'} deletedBy="seller" showToast={showToast} accent={NAVY} />
        </div>
      </main>
      {askPrice && (
        <PriceInquirySheet origin="listing_ask" accent={NAVY} showToast={showToast}
          place={{ address: listing.address, industry: listing.category_main, area: listing.area, floor: listing.floor, monthlyRent: listing.monthly_rent }}
          onClose={() => setAskPrice(false)} />
      )}

      {/* ── 하단 고정 액션 바 — 소유자는 관리 액션, 방문자는 DM ── */}
      <div className="shrink-0 bg-white border-t border-gray-100 px-5 py-4">
        {isOwner ? (
          <div data-testid="owner-actions">
            {/* 상태 전환 — 현행 정의(published↔hidden, →completed)를 그대로 따른다 */}
            {statusActions.length > 0 && (
              <div className="flex gap-2 mb-3">
                {statusActions.map(a => (
                  <button
                    key={a.id}
                    onClick={a.onClick}
                    disabled={statusBusy}
                    data-testid={`owner-status-${a.id}`}
                    className="flex-1 py-3 rounded-xl text-t13 font-semibold border active:scale-[0.98] transition-transform disabled:opacity-50"
                    style={{ borderColor: '#e5e7eb', color: '#374151' }}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
            {['completed', 'sold'].includes(listing.status) ? (
              <div className="w-full py-[18px] rounded-2xl text-center bg-gray-100">
                <p className="text-t15 font-bold text-gray-400">
                  {listing.status === 'sold' ? '거래가 끝난 매물이에요' : '거래완료된 매물이에요'}
                </p>
                <p className="text-t11 text-gray-400 mt-1">거래가 끝난 매물은 수정할 수 없어요</p>
              </div>
            ) : (
              <button
                onClick={() => navigate(`/e1/1?edit=${listing.id}`)}
                data-testid="owner-edit-button"
                className="w-full py-[18px] rounded-2xl text-t16 font-bold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                style={{ backgroundColor: NAVY }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M12 2.5l3.5 3.5L6 15.5H2.5V12L12 2.5z"
                    stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
                매물 수정하기
              </button>
            )}
            {/* 내리기 — 마감 흐름 시트(어떻게 됐어요?) 진입. 그냥 삭제는 시트 안 링크. */}
            {listing.status !== 'sold' && (
              <button
                onClick={() => setShowCloseFlow(true)}
                data-testid="owner-delete"
                className="w-full mt-2 py-3 rounded-2xl text-t13 font-bold bg-white border-2 active:scale-[0.98] transition-transform"
                style={{ borderColor: '#ef4444', color: '#ef4444' }}>
                매물 내리기 (삭제하기)
              </button>
            )}
          </div>
        ) : canContact ? (
          <>
            <div className="flex items-center gap-2 mb-3">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <rect x="2" y="4" width="10" height="7" rx="1.5" stroke="#9ca3af" strokeWidth="1.3" />
                <path d="M5 4V3a2 2 0 014 0v1" stroke="#9ca3af" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <p className="text-t12 text-gray-400">
                전화번호는 공개되지 않아요 — 양쪽 합의 후에만 교환됩니다
              </p>
            </div>
            {responseHours && (
              <p className="text-t12 text-gray-500 mb-2" data-testid="owner-response-time">이 양도인은 보통 {responseHours}시간 안에 답해요</p>
            )}
            <button
              onClick={handleContact}
              className="w-full py-[18px] rounded-2xl text-t16 font-bold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              style={{ backgroundColor: NAVY }}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M3 4h14a1 1 0 011 1v8a1 1 0 01-1 1H6l-3 2V5a1 1 0 011-1z"
                  stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
              DM으로 문의하기
            </button>
          </>
        ) : (
          <div className="w-full py-[18px] rounded-2xl text-center bg-gray-100">
            <p className="text-t15 font-bold text-gray-400">이 매물은 문의할 수 없어요</p>
            <p className="text-t11 text-gray-400 mt-1">양도자 연결 정보가 없는 옛 매물이에요</p>
          </div>
        )}
      </div>

      {showDm && (
        <DmBottomSheet
          onClose={() => setShowDm(false)}
          onGo={handleStartDm}
          quiet={listing.visibility === 'quiet'}
          loading={dmLoading}
        />
      )}

      {/* 방문자 문의 게이트 — 튕기지 않고 현재 화면 유지, 가입 후 이 매물로 복귀(returnTo) */}
      {showDmGate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowDmGate(false)} />
          <div className="relative w-full max-w-[430px] bg-white rounded-t-3xl px-5 pt-5 pb-10 shadow-2xl">
            <div className="w-10 h-1 rounded-full bg-gray-200 mx-auto mb-5" />
            <p className="text-t19 font-bold text-gray-900 text-center mb-1.5">
              {gateMode === 'bookmark' ? '찜하려면 가입이 필요해요' : '문의하려면 가입이 필요해요'}
            </p>
            <p className="text-t14 text-gray-400 text-center leading-relaxed mb-6">
              {gateMode === 'bookmark'
                ? <>매물은 계속 둘러보실 수 있어요.<br />가입하면 관심 매물을 찜해 모아둘 수 있어요.</>
                : <>매물은 계속 둘러보실 수 있어요.<br />문의를 남기면 판매자와 대화가 시작돼요.</>}
            </p>
            <button
              onClick={() => {
                // 찜은 원래 매물로만, 문의는 문의 재개(contact=1)로 되돌린다
                localStorage.setItem('modu_return_to', gateMode === 'bookmark' ? `/e2/${id}` : `/e2/${id}?contact=1`)
                // 행동 게이트 발 가입 — 온보딩(역할 선택) 생략, 이미 선택된 역할(방문자 포함) 유지한 채
                // 가입 화면 직행. state.category가 없으면 A4가 seller로 오설정하므로 명시 전달.
                navigate('/a4', { state: { category: getProfile().category || 'browsing' } })
              }}
              className="w-full py-[16px] rounded-2xl text-t15 font-bold text-white mb-2.5"
              style={{ backgroundColor: NAVY }}>
              {gateMode === 'bookmark' ? '가입하고 찜하기' : '가입하고 문의하기'}
            </button>
            <button onClick={() => setShowDmGate(false)}
              className="w-full py-[14px] rounded-2xl text-t14 font-medium text-gray-400">
              계속 둘러보기
            </button>
          </div>
        </div>
      )}

      {/* 마감 흐름 — 내리기 탭 시 "어떻게 됐어요?" 3단계 (close-flow-peer-stats) */}
      {showCloseFlow && (
        <CloseFlowSheet
          listing={listing}
          axis="seller"
          onClose={() => setShowCloseFlow(false)}
          onPlainDelete={() => { setShowCloseFlow(false); setShowDeleteConfirm(true) }}
          showToast={showToast}
        />
      )}

      {/* 그냥 삭제 — 기존 확인 다이얼로그 (질문 없이 deleted) */}
      {showDeleteConfirm && (
        <DeleteListingDialog noun="매물" onConfirm={handleDelete} onCancel={() => setShowDeleteConfirm(false)} />
      )}

      <Toast message={toast} />

      {/* ── 공유 바텀시트 ── */}
      {showShare && (
        <div className="absolute inset-0 z-50" onClick={() => setShowShare(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl px-5 pt-3 pb-8"
            onClick={e => e.stopPropagation()}>
            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-5" />
            <p className="text-t14 font-bold text-gray-900 mb-5">공유하기</p>
            <div className="flex justify-around mb-6">
              {[
                { icon: '🔗', label: '링크 복사' },
                { icon: '💬', label: '카카오톡' },
                { icon: '📸', label: '인스타그램' },
                { icon: '✉️', label: '문자' },
              ].map(item => (
                <button key={item.label}
                  onClick={() => { setShowShare(false); showToast(`${item.label} 공유 준비 중 🚧`) }}
                  className="flex flex-col items-center gap-2">
                  <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-[28px] bg-gray-100">
                    {item.icon}
                  </div>
                  <p className="text-t11 text-gray-500">{item.label}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
