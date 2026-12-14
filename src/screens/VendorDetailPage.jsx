/**
 * 기업회원 상세 (/e2b/:id) — 이번 오더에서 신설(ORDER 2026-09-12 파트 A5·C4).
 * 업체명·소개·태그 + [문의하기]/[전화하기] + 후기 칸(회원 후기, 업체가 고르지 않음) + '함께 일한 사장님 한마디' 칸(업체 승인제).
 * 두 칸은 순서 고정(후기 위, 한마디 아래)이고 각각 고정 문안 1줄로 구분한다.
 */
import { detailListingQuery, isManagedListing } from '../lib/listingClient.js'
import { isMissingSingleRow } from '../lib/publicDataErrors'
import { isOwnerOf } from '../lib/ownership'
import { updateListingStatus } from '../lib/listingStatus'
import ManagedListingView from '../components/ManagedListingView'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import useSafeBack from '../hooks/useSafeBack'
import { useToast } from '../hooks/useToast'
import Toast from '../components/Toast'
import { useAuth } from '../contexts/AuthContext'
import VendorContactButtons from '../components/VendorContactButtons'
import ReviewSection from '../components/ReviewSection'
import VendorTakesSection from '../components/VendorTakesSection'
import { REVIEW_COPY } from '../../config/reviews'
import ModuSpinner from '../components/ModuSpinner'
import { vendorDetailView } from '../lib/vendorDetailView'

const PURPLE = '#7d4ba3'

export default function VendorDetailPage() {
  const { id } = useParams()
  const safeBack = useSafeBack('/explore')
  const { toast, showToast } = useToast()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [vendor, setVendor] = useState(undefined) // undefined=불러오는 중, null=없는 업체
  const [problem, setProblem] = useState(false)   // 조회 실패 — 없는 업체와 구분
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const scopeRef = useRef('')
  scopeRef.current = id + '|' + (user?.id ?? '')

  useEffect(() => {
    let active = true
    setVendor(undefined); setProblem(false); setBusy(false)
    detailListingQuery(id).then(({ data, error }) => {
      if (!active) return
      if (error) { if (isMissingSingleRow(error)) setVendor(null); else setProblem(true); return }
      // 업체가 아닌 매물, 내린 업체, 비공개 업체(소유자 외)는 없는 업체와 같다
      const open = ['published', 'negotiating'].includes(data?.status) || isOwnerOf(data, user?.id)
      setVendor(data && data.listing_type === 'business' && data.status !== 'deleted' && open ? data : null)
    }).catch(() => { if (active) setProblem(true) })
    return () => { active = false }
  }, [id, user?.id, attempt])

  if (problem) return <div className="h-screen flex flex-col items-center justify-center gap-2 px-8" role="alert"><p className="text-t15 font-bold text-gray-700">업체 정보를 불러오지 못했어요</p><button onClick={() => setAttempt(n => n + 1)} className="min-h-11 text-t14 font-bold underline" style={{ color: PURPLE }}>다시 시도</button><button onClick={safeBack} className="text-t13 text-gray-500 min-h-11">돌아가기</button></div>
  if (vendor === undefined) return <div className="h-screen flex items-center justify-center"><ModuSpinner size={56} /></div>
  if (!vendor) return <div className="h-screen flex flex-col items-center justify-center gap-2 px-8"><p className="text-t15 font-bold text-gray-700">업체를 찾지 못했어요</p><button onClick={safeBack} className="text-t13 underline" style={{ color: PURPLE }}>돌아가기</button></div>

  const isOwner = isOwnerOf(vendor, user?.id)
  // 관리형(공통 API) 업체 — 공개 응답에 없는 항목은 지어내지 않는다. 소유자는 상태 변경(업체 수정 화면은 별도 단계).
  if (isManagedListing(vendor)) return (
    <ManagedListingView row={vendor} viewerIsOwner={isOwner} busy={busy} onBack={safeBack}
      onStatus={async (next, consent) => {
        const mine = scopeRef.current
        if (vendor.id !== id) return false
        setBusy(true)
        try {
          const { error } = await updateListingStatus(vendor.id, next, { consent })
          if (scopeRef.current !== mine) return false
          if (error) throw error
          if (next === 'deleted') { navigate('/a7/business', { replace: true }); return true }
          const result = await detailListingQuery(vendor.id)
          if (scopeRef.current !== mine) return false
          if (result.error) throw result.error
          setVendor(result.data)
          return true
        } catch (error) {
          if (scopeRef.current === mine) showToast(error?.message || '변경하지 못했어요. 다시 확인해 주세요.')
          throw error
        } finally { if (scopeRef.current === mine) setBusy(false) }
      }} />
  )
  const v = { id: vendor.id, name: vendor.shop_name ?? '업체', deviceId: vendor.device_id, phone: vendor.biz_phone ? String(vendor.biz_phone).trim() : null }
  const detail = vendorDetailView(vendor)

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-white">
      <header className="shrink-0 flex items-center gap-2 px-3 pt-12 pb-3 border-b border-gray-50">
        <button onClick={safeBack} aria-label="뒤로" className="w-11 h-11 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M12 4l-6 6 6 6" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <h1 className="text-t17 font-bold text-gray-900 truncate flex-1" data-testid="vendor-name">{v.name}</h1>
        <span className="text-t10 font-bold px-2 py-0.5 rounded-full text-white shrink-0" style={{ backgroundColor: PURPLE }}>모두 입점</span>
      </header>
      <main className="flex-1 overflow-y-auto px-5 py-4" style={{ scrollbarWidth: 'none' }}>
        {vendor.biz_tagline && <p className="text-t14 text-gray-700">{vendor.biz_tagline}</p>}
        {Array.isArray(vendor.biz_tags) && vendor.biz_tags.length > 0 && <p className="text-t12 mt-1" style={{ color: PURPLE }}>{vendor.biz_tags.map(t => `#${t}`).join(' ')}</p>}
        {detail.category && <p className="text-t13 font-bold mt-3" style={{ color: PURPLE }} data-testid="vendor-category">{detail.category}</p>}
        {detail.services.length > 0 && <p className="text-t13 text-gray-700 mt-1" data-testid="vendor-services">{detail.services.join(' · ')}</p>}
        {detail.address && <p className="text-t12 text-gray-500 mt-3" data-testid="vendor-address">소재지 · {detail.address}</p>}
        {detail.serviceAreas.length > 0 && <p className="text-t12 text-gray-500 mt-1" data-testid="vendor-service-areas">서비스 가능 지역 · {detail.serviceAreas.join(' · ')}</p>}
        {(detail.nationwide || detail.remote) && <p className="text-t12 text-gray-500 mt-1" data-testid="vendor-coverage">{[detail.nationwide && '전국', detail.remote && '비대면 가능'].filter(Boolean).join(' · ')}</p>}
        {detail.description && <p className="text-t14 text-gray-700 mt-4 leading-relaxed whitespace-pre-wrap" data-testid="vendor-description">{detail.description}</p>}
        {!isOwner && (
          <div className="mt-4"><VendorContactButtons vendor={v} source="vendor_profile" accent={PURPLE} showToast={showToast} /></div>
        )}
        {/* 후기 칸 — 모두 회원이 남긴 후기, 업체가 고르지 않는다 (파트 A5). 기업회원 본인은 [이의신청]만 */}
        <ReviewSection targetType="vendor" targetId={vendor.id} user={user} role={isOwner ? 'vendor_owner' : 'visitor'} showToast={showToast} accent={PURPLE} foot={REVIEW_COPY.vendorReviewFoot} />
        {/* 한마디 칸 — 업체가 초대한 분들이 남긴 말, 업체가 골라서 올린다 (파트 C4). 항상 후기 아래 */}
        <VendorTakesSection vendor={vendor} isOwner={isOwner} user={user} showToast={showToast} />
      </main>
      {toast && <Toast message={toast} />}
    </div>
  )
}
