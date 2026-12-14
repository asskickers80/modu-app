import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { Link, Outlet, useSearchParams, useNavigate } from 'react-router-dom'
import { loadListingForEdit } from '../../lib/listings'
import { useAuth } from '../../contexts/AuthContext'
import { isOwnerOf } from '../../lib/ownership'
import { listingToLandlordContext } from '../../lib/completeness'

const E1pCtx = createContext(null)

const INITIAL_DATA = {
  // 분기
  listingType: null,      // 'rent' | 'sale' | 'both'
  // 주소·기본
  address: '',
  detailAddress: '',
  floor: '',
  area: '',
  autoFilled: false,
  // 주소 식별자·건축물대장 (address-autofill)
  jibunAddress: '',
  postalCode: '',
  bcode: '',
  daumBuildingName: '',
  buildingRegistry: null,
  // 임대 필드
  deposit: '',
  monthlyRent: '',
  maintenance: '',
  recommendedBiz: [],
  // 입지 칩 (ad-frame) — 도로 접면·주차·전면 노출. 저장 컬럼 spot_frontage/spot_parking/spot_visibility
  spotFrontage: '',
  spotParking: '',
  spotVisibility: '',
  title: '',            // 상가 제목 — 소유주의 것(listing-title)
  // 시설 현황 (e1p-facility) — interior_state: 물리 상태(occupancy=임차 계약 관점과 분리)
  interiorState: null,      // 'empty'(공실) | 'equipped'(설비·집기 잔존)
  remainingFacilities: [],  // 잔존 설비 칩 (equipped일 때만)
  prevBiz: '',              // 이전 업종 라벨 (선택)
  buildingFacilities: [],   // 건물 설비 칩 (상태 무관)
  // 매각 필드
  salePrice: '',
  capRate: '',
  occupancy: null,        // 'occupied'(현 임차인 있음) | 'vacant'(공실) — 매각·둘다 필수

  // AI 초안
  aiDraft: null,
  // 검수
  reviewChoices: {},
  editedTexts: {},
  itemVisibility: {},   // 블록별 공개/비공개 (검수 1화면 — E1 방식)
  // 도면·서류 — 실업로드 [{url, path}] (components/PhotoGrid 공용)
  floorPlanPhotos: [],    // 도면 → interior_image_urls 재사용(신설 컬럼 없음, SQL 매핑표 확정)
  exteriorPhotos: [],     // 외관 → exterior_image_urls
  floorPlanAdded: false,
  registryDone: true,     // 등기 자동열람: 더미로 완료
  extras: [],
  showMap: true,          // 지도·거리뷰 공개 opt-in (기본 ON — 임대인은 위치가 상품)
  isDemo: false,          // 예시✦ 채움 여부 — true면 status='example'로 저장 (마켓 미노출 연습용, 양도인 E1과 동형)
  editingListingId: null, // 수정 모드면 해당 상가 id → 저장 시 UPDATE
}

export function E1pProvider() {
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')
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

  const [data, setData] = useState(INITIAL_DATA)
  // 수정 모드 로드 완료 전에는 Step2가 aiDraft=null을 보고 Gemini를 재호출하지 않도록 막는다
  const [editLoading, setEditLoading] = useState(!!editId)
  const editSessionRef = useRef(!!editId)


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
        if (!result?.ok || !row?.id || String(row.id).toLowerCase() !== String(editId).toLowerCase() || (row.listing_type && row.listing_type !== 'landlord') || !isOwnerOf(row, actorId)) {

          originalListingRef.current = null
          editingActorIdRef.current = null
          setEditLoading(false)
          navigateRef.current('/e2l/' + encodeURIComponent(editId), { replace: true })
          return
        }
        originalListingRef.current = row
        editingActorIdRef.current = actorId

        dirtyRef.current = false
        setData({ ...INITIAL_DATA, ...listingToLandlordContext(row), editingListingId: row.id, originalListing: row })
        setEditLoading(false)
      } catch (error) {
        if (!current()) return
        if ([401, 403, 404].includes(error?.status) || ['AUTH_REQUIRED', 'UNAUTHENTICATED', 'FORBIDDEN', 'ACCESS_REVOKED', 'OWNERSHIP_NOT_APPROVED', 'NOT_FOUND', 'ACCOUNT_CHANGED'].includes(error?.code)) {
          originalListingRef.current = null
          editingActorIdRef.current = null
          setEditLoading(false)
          navigateRef.current('/e2l/' + encodeURIComponent(editId), { replace: true })
          return
        }

        setLoadFailure('상가 정보를 불러오지 못했어요. 잠시 후 다시 확인해 주세요.')
        setEditLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [editId, actorId, authPending, loadAttempt])


  // 미저장 변경 추적 (edit-unsaved-warn, B안) — 수정 세션에서 값이 바뀌면 dirty.
  // 저장은 마지막 단계에서만 이뤄지므로, dirty 상태로 이탈하면 경고를 띄운다.
  const update = patch => {
    if (editSessionRef.current) dirtyRef.current = true
    setData(prev => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }))
  }
  const clearDirty = () => { dirtyRef.current = false }
  const confirmLeaveIfDirty = () => {
    if (!dirtyRef.current) return true
    const ok = window.confirm('고친 내용이 아직 저장되지 않았어요.\n저장하려면 마지막 "저장" 단계에서 수정 완료를 눌러주세요.\n\n저장하지 않고 나갈까요?')
    if (ok) dirtyRef.current = false
    return ok
  }
  // 새로고침·탭 닫기 — 브라우저 표준 경고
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
    <E1pCtx.Provider value={{ data, update, editLoading, confirmLeaveIfDirty, clearDirty, creationIdRef, submissionRef, resetSubmission, originalListingRef, editingActorIdRef }}>
      {editId && !loadFailure && (editLoading || String(originalListingRef.current?.id ?? '').toLowerCase() !== String(editId).toLowerCase()) ? <main className="p-8" role="status">수정 정보를 불러오는 중이에요.</main> : loadFailure || (editId && originalListingRef.current && editingActorIdRef.current !== actorId) ? <main className="p-8">
        <p role="alert">{loadFailure || '계정이 변경됐어요. 대시보드에서 다시 확인해 주세요.'}</p>
        <button type="button" className="min-h-11 mr-5" onClick={() => setLoadAttempt(value => value + 1)}>다시 시도</button>
        <Link className="inline-flex min-h-11 items-center" to="/a7/landlord">대시보드로 이동</Link>
      </main> : <Outlet />}
    </E1pCtx.Provider>
  )
}

export const useE1p = () => useContext(E1pCtx)
