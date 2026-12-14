import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { Link, Outlet, useSearchParams, useNavigate, useLocation } from 'react-router-dom'
import { loadListingForEdit } from '../../lib/listings'
import { useAuth } from '../../contexts/AuthContext'
import { isOwnerOf } from '../../lib/ownership'
import { listingToContext } from '../../lib/completeness'
import { saveListingDraft } from '../../lib/listingDraft'
import { draftPayload } from './draftPayload'

export const E1Ctx = createContext(null)
export const useE1 = () => useContext(E1Ctx)

// 같은 탭 새로고침에서만 살아남으면 되므로 sessionStorage 사용
// (localStorage는 며칠 뒤 옛 초안이 떠서 오히려 혼란)
const DRAFT_KEY = 'modu_e1_draft'

const INITIAL_DATA = {
  address: '',
  detailAddress: '',
  shopName: '',
  floor: '',
  area: '',
  deposit: '',
  monthlyRent: '',
  maintenance: '',
  transferFee: '',
  transferType: null,   // 'bare' | 'full' | 'undecided'
  monthlySales: '',
  bizType: '',          // 표시용 라벨 (병행 기간 — 옛 화면·필터가 계속 읽는다)
  categoryMain: null,   // categories.ts 대분류 (필수)
  categorySub: null,    // categories.ts 소분류 (선택 — null 정상)
  ksicCode: null,       // 소분류에 딸린 KSIC 코드
  businessNumber: '',   // 사업자등록번호 — 공개 게이트에서 국세청 진위확인 (비공개 정보)
  biznoVerified: false, // 진위확인 통과 여부 (미검증 공개도 허용 — 완화안)
  isFranchise: null,    // null=미선택 true=프랜차이즈 false=비프랜차이즈
  franchiseBrandId: null,
  franchiseBrandName: '',
  autoFilled: false,    // true when building registry auto-filled
  // 주소 식별자·건축물대장 (address-autofill) — 주소 검색 콜백/대장 조회로 채워진다
  jibunAddress: '',     // 지번주소 (대장 조회 파라미터 원본)
  postalCode: '',       // 우편번호 (Daum zonecode)
  bcode: '',            // 법정동코드 10자리 (Daum bcode)
  daumBuildingName: '', // 주소 검색이 준 건물명
  buildingRegistry: null, // { buildingName, mainPurpose, useApprovalDate, useApprovalYear, floor, area, ... }
  // 소개글 확인 이력 — E1은 { confirmedAt, editedCount } 를 기록한다 (E1Step2 '다음').
  // 옛 매물·E1p(임대인)는 { blockId: 'keep'|'edit'|'hide' } 형태라 두 모양이 공존한다.
  reviewChoices: {},
  editedTexts: {},      // { blockId: string }
  itemVisibility: {},   // { blockId: false } — false인 항목은 비공개. 없으면 전체 공개.
  photosAdded: false,
  salesProof: false,
  facilities: [],
  facilityAge: '',
  // 입지 칩 (ad-frame) — 도로 접면·주차·전면 노출. 저장 컬럼 spot_frontage/spot_parking/spot_visibility
  spotFrontage: '',
  spotParking: '',
  spotVisibility: '',      // 시설 연차 라벨('3개월'/'2년'/'5년 이상') — draft-quality, 저장 컬럼은 facility_age
  interiorPhotos: [],   // [{ url, path }] — Supabase Storage 업로드 후 url만 저장 (File 객체 없음)
  exteriorPhotos: [],   // [{ url, path }]
  isDemo: false,        // 예시✦ 채움 여부 — true면 status='example'로 저장 (마켓 미노출 연습용)
  aiDraft: null,        // generateListingDraft 결과 → Step3에서 사용
  marketData: null,     // fetchMarketData 결과 → Step3에서 사용
  marketInsight: null,  // generateMarketInsight 결과 → Step3에서 사용
  shopNamePublic: true,  // 상호 공개 여부 — true=공개(기본), false=비공개
  title: '',            // 매물 제목 — 소유주의 것(listing-title). 빈값이면 공개 단계에서 초안 조합
  editingListingId: null, // 수정 모드: 편집 중인 기존 매물 id (null이면 신규 등록)
  draftListingId: null,   // 서버 초안 id (status='draft') — 로그인 상태에서만 생성 (작업 D)
  // 상호·주소 시작 등록 (2026-09-11 파트 B) — 필드별 출처·확정 상태, 사진 초안(확정분), 시작 모드·시각
  fieldSources: {},       // { field: { source, status:'auto'|'user_confirmed'|'user_edited' } }
  photoDraft: null,       // { items: { key: value } } — 사용자가 [맞아요]한 항목만
  regStartMode: null,     // name | address | manual
  regStartAt: null,       // 등록 시작 시각(ms) — reg_time_to_publish
}

function loadDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null')
    if (saved && typeof saved === 'object') return { ...INITIAL_DATA, ...saved }
  } catch {}
  return INITIAL_DATA
}

// 제출 성공 시 호출 — 안 지우면 다음 등록 때 이전 값이 복원돼 혼란
export function clearE1Draft() {
  try { sessionStorage.removeItem(DRAFT_KEY) } catch {}
}

export function E1Provider() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  // 단계 컴포넌트가 바뀌어도 같은 등록의 ID와 제출 snapshot을 유지한다.
  const creationIdRef = useRef(null)
  const submissionRef = useRef(null)
  const newSubmissionActorRef = useRef(null)
  const dirtyRef = useRef(false)
  const originalListingRef = useRef(null)
  const editingActorIdRef = useRef(null)
  const loadGeneration = useRef(0)
  const lastActor = useRef(undefined)
  const auth = useAuth()
  const authPending = Boolean(auth) && auth.user === undefined
  const actorId = auth?.user?.id ?? null
  const currentActor = useRef(authPending ? undefined : actorId)
  currentActor.current = authPending ? undefined : actorId
  const [loadFailure, setLoadFailure] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const resetSubmission = () => { creationIdRef.current = null; submissionRef.current = null; newSubmissionActorRef.current = null }
  const editId = searchParams.get('edit')
  // 읽기 전용 미리보기(사장님 서비스 카드 '양도 상담' → /e1/1?preview=1): 빈 값으로 열고 draft 저장·복원 없음
  const preview = searchParams.get('preview') === '1'
  // 수정 세션 여부 — 수정 모드는 DB가 진실이므로 draft 저장/복원을 아예 쓰지 않는다
  // (수정 중 내용이 다음 신규 등록 draft로 새는 오염 방지)
  const editSessionRef = useRef(!!editId)
  const [data, setData] = useState(() => (editId || preview ? INITIAL_DATA : loadDraft()))
  const [editError, setEditError] = useState(false)
  // DB 로드가 끝나기 전에 각 단계가 판단하지 않도록 하는 신호.
  // 이게 없으면 E1Step2가 aiDraft=null인 초기 state를 보고 Gemini를 재호출해
  // 기존 소개글을 덮어썼다.
  const [editLoading, setEditLoading] = useState(!!editId)


  // Preserve the original row object: managed ownership is held in a WeakMap.
  // A changed actor or edit ID invalidates every outstanding load.
  useEffect(() => {
    if (authPending) return
    let cancelled = false
    const generation = ++loadGeneration.current
    const current = () => !cancelled && generation === loadGeneration.current && currentActor.current === actorId
    const previousActor = lastActor.current
    lastActor.current = actorId
    if (!editId && creationIdRef.current && previousActor && previousActor !== actorId && !newSubmissionActorRef.current) {
      // A response may have timed out after creating this UUID. Keep its actor
      // and exact submission snapshot until the original account confirms it.
      newSubmissionActorRef.current = { id: creationIdRef.current, actorId: previousActor }
    }
    if (!editId && newSubmissionActorRef.current?.id === creationIdRef.current && newSubmissionActorRef.current.actorId !== actorId) {
      setEditLoading(false)
      setLoadFailure('이 등록의 저장 결과를 원래 계정에서 확인해야 해요. 입력 내용은 유지돼요. 원래 계정으로 돌아온 뒤 다시 시도해 주세요.')
      return () => { cancelled = true }
    }
    if (previousActor !== undefined && previousActor !== actorId) {
      originalListingRef.current = null
      editingActorIdRef.current = null
      if (editId) {
        resetSubmission()
        dirtyRef.current = false
        setData(INITIAL_DATA)
        setEditError(true)
        setEditLoading(false)
        setLoadFailure('계정이 변경됐어요. 대시보드에서 다시 확인해 주세요.')
        return () => { cancelled = true }
      }
    }
    if (!editId) {
      if (editSessionRef.current) setData(INITIAL_DATA)
      editSessionRef.current = false
      originalListingRef.current = null
      editingActorIdRef.current = null
      setEditLoading(false)
      setLoadFailure('')
      return () => { cancelled = true }
    }
    editSessionRef.current = true
    setEditLoading(true)
    setLoadFailure('')
    clearE1Draft()
    if (originalListingRef.current && originalListingRef.current.id !== editId) {
      originalListingRef.current = null
      editingActorIdRef.current = null
      setData(INITIAL_DATA)
      resetSubmission()
      dirtyRef.current = false
    }
    ;(async () => {
      try {
        const result = await loadListingForEdit(editId)
        if (!current()) return
        const row = result?.row
        if (!result?.ok || !row?.id || String(row.id).toLowerCase() !== String(editId).toLowerCase() || (row.listing_type && row.listing_type !== 'seller') || !isOwnerOf(row, actorId)) {
          setEditError(true)
          originalListingRef.current = null
          editingActorIdRef.current = null
          setEditLoading(false)
          navigateRef.current('/e2/' + encodeURIComponent(editId), { replace: true })
          return
        }
        originalListingRef.current = row
        editingActorIdRef.current = actorId
        setEditError(false)
        dirtyRef.current = false
        setData({ ...INITIAL_DATA, ...listingToContext(row), editingListingId: row.id, originalListing: row })
        setEditLoading(false)
      } catch (error) {
        if (!current()) return
        if ([401, 403, 404].includes(error?.status) || ['AUTH_REQUIRED', 'UNAUTHENTICATED', 'FORBIDDEN', 'ACCESS_REVOKED', 'OWNERSHIP_NOT_APPROVED', 'NOT_FOUND', 'ACCOUNT_CHANGED'].includes(error?.code)) {
          originalListingRef.current = null
          editingActorIdRef.current = null
          setEditLoading(false)
          navigateRef.current('/e2/' + encodeURIComponent(editId), { replace: true })
          return
        }
        setEditError(true)
        setLoadFailure('매물 정보를 불러오지 못했어요. 잠시 후 다시 확인해 주세요.')
        setEditLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [editId, actorId, authPending, loadAttempt])


  useEffect(() => {
    if (editSessionRef.current || preview) return // 수정 모드·미리보기는 draft 미사용
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data)) } catch {}
  }, [data])

  // 서버 초안 저장 (작업 D) — 주소가 생긴 뒤부터, 단계 이동마다 갱신.
  // 로그인 사용자만(비로그인은 위 sessionStorage가 담당하고 finishLogin이 승계).
  // 실패는 삼킨다 — 등록 흐름을 막지 않는다(sessionStorage가 대비책, D-5).
  const location = useLocation()
  useEffect(() => {
    if (editSessionRef.current || preview) return
    if (!data.address) return
    let alive = true
    saveListingDraft(draftPayload(data), data.draftListingId).then(saved => {
      if (alive && saved?.id && saved.id !== data.draftListingId) {
        setData(d => ({ ...d, draftListingId: saved.id }))
      }
    })
    return () => { alive = false }
  }, [location.pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // 미저장 변경 추적 (edit-unsaved-warn, B안) — 수정 세션에서 값이 바뀌면 dirty.
  const update = patch => {
    if (editSessionRef.current) dirtyRef.current = true
    setData(prev => ({ ...prev, ...patch }))
  }
  const clearDirty = () => { dirtyRef.current = false }
  const confirmLeaveIfDirty = () => {
    if (!dirtyRef.current) return true
    const ok = window.confirm('고친 내용이 아직 저장되지 않았어요.\n저장하려면 마지막 "저장·공개" 단계에서 수정 완료를 눌러주세요.\n\n저장하지 않고 나갈까요?')
    if (ok) dirtyRef.current = false
    return ok
  }
  useEffect(() => {
    const onBeforeUnload = e => {
      if (!dirtyRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  return (
    <E1Ctx.Provider value={{ data, update, editError, editLoading, confirmLeaveIfDirty, clearDirty, creationIdRef, submissionRef, resetSubmission, originalListingRef, editingActorIdRef }}>
      {editId && !loadFailure && (editLoading || String(originalListingRef.current?.id ?? '').toLowerCase() !== String(editId).toLowerCase()) ? <main className="p-8" role="status">수정 정보를 불러오는 중이에요.</main> : loadFailure || (editId && originalListingRef.current && editingActorIdRef.current !== actorId) ? <main className="p-8">
        <p role="alert">{loadFailure || '계정이 변경됐어요. 대시보드에서 다시 확인해 주세요.'}</p>
        <button type="button" className="min-h-11 mr-5" onClick={() => setLoadAttempt(value => value + 1)}>다시 시도</button>
        <Link className="inline-flex min-h-11 items-center" to="/a7/seller">대시보드로 이동</Link>
      </main> : <Outlet />}
    </E1Ctx.Provider>
  )
}
