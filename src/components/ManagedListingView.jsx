import { useEffect, useId, useRef, useState } from 'react'
import ListingTermsConfirm from './ListingTermsConfirm'
import { LANDLORD_TERMS, SELLER_TERMS, TERMS_CHECKBOX_LABEL, TERMS_VERSION } from '../lib/listingTerms'

// 공통 서버 API가 돌려준 관리형 매물의 모바일 상세. 공개 응답(coarse DTO)에 없는 항목은 지어내지 않고 숨기며,
// 소유자 항목(상호·소개·사업자번호 등)은 owner.get 응답일 때만 보인다.
const STATUS_LABELS = {
  draft: '초안', example: '예시', published: '공개', negotiating: '협의 중',
  hidden: '비공개', sold: '거래 완료', completed: '완료', deleted: '삭제',
}
const STATUS_ACTIONS = [
  ['hidden', '비공개로 전환'], ['published', '공개하기'], ['negotiating', '협의 중으로 변경'],
  ['sold', '거래 완료'], ['deleted', '삭제'],
]
const isText = value => typeof value === 'string' && value.trim().length > 0
const text = value => isText(value) ? value.trim() : ''
function numeric(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}
const money = value => { const n = numeric(value); return n === null ? '' : n.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '만원' }
const kindOf = row => row?.listing_type === 'business' ? '업체' : row?.listing_type === 'landlord' ? '상가' : '매물'
const titleFor = row => text(row?.title) || (row?.listing_type === 'business' ? text(row.shop_name) : '') || kindOf(row) + ' 정보'
function factRows(row) {
  const values = []
  const add = (label, value) => { if (value !== '' && value !== null && value !== undefined) values.push([label, value]) }
  const area = numeric(row.area)
  add('면적', area === null ? '' : area.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '㎡')
  if (isText(row.floor) || typeof row.floor === 'number') add('층', String(row.floor))
  add('보증금', money(row.deposit)); add('월세', money(row.monthly_rent))
  add('권리금', money(row.transfer_fee)); add('매매가', money(row.sale_price))
  return values
}
const photoUrls = row => Array.isArray(row.image_urls) ? [...new Set(row.image_urls.filter(isText))].slice(0, 20) : []
function descriptionFor(row, owner) {
  if (owner) {
    if (row.edited_texts && Object.hasOwn(row.edited_texts, 'description')) return text(row.edited_texts.description)
    if (isText(row.ai_draft?.description)) return text(row.ai_draft.description)
  }
  return text(row.description)
}

export default function ManagedListingView({ row, viewerIsOwner = false, onEdit, onStatus, onBack, busy = false }) {
  const [publication, setPublication] = useState(null)
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState('')
  const inFlight = useRef(null)
  const mounted = useRef(true)
  const rowId = row?.id
  const currentId = useRef(rowId)
  currentId.current = rowId
  const inquiryId = useId()
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; inFlight.current = null } }, [])
  useEffect(() => { setPublication(null); setAgreed(false); setFailure(''); setSubmitting(false); inFlight.current = null }, [rowId, viewerIsOwner])

  const locked = busy || submitting
  const terminal = row.status === 'deleted' || row.status === 'completed'
  const images = photoUrls(row)
  const description = descriptionFor(row, viewerIsOwner)
  const facts = factRows(row)
  const actions = row.listing_type === 'business' ? STATUS_ACTIONS.filter(([s]) => ['hidden', 'published', 'deleted'].includes(s)) : STATUS_ACTIONS
  const terms = row.listing_type === 'business' ? null : row.listing_type === 'landlord' ? LANDLORD_TERMS : SELLER_TERMS

  const changeStatus = async (status, consent) => {
    if (inFlight.current || busy || !viewerIsOwner || typeof onStatus !== 'function' || terminal) return
    const operation = { rowId }
    const current = () => mounted.current && inFlight.current === operation && currentId.current === rowId
    inFlight.current = operation
    setSubmitting(true); setFailure('')
    try {
      const result = await onStatus(status, consent)
      if (!current()) return
      if (result === false) { setFailure('처리하지 못했어요. 다시 확인해 주세요.'); return }
      setPublication(null); setAgreed(false)
    } catch { if (current()) setFailure('처리하지 못했어요. 다시 확인해 주세요.') }
    finally { if (current()) { inFlight.current = null; setSubmitting(false) } }
  }
  const requestStatus = status => {
    if (locked) return
    if (status === 'published' || status === 'negotiating') { setAgreed(false); setFailure(''); setPublication(status) }
    else if (status !== 'deleted' || window.confirm('삭제할까요? 삭제한 ' + kindOf(row) + '은 목록에서 보이지 않아요.')) void changeStatus(status)
  }

  return (
    <div className="min-h-screen bg-white pb-10" data-testid="managed-listing-view">
      <header className="flex items-center gap-2 px-4 h-14 border-b border-gray-100">
        {typeof onBack === 'function' && <button type="button" onClick={onBack} aria-label="뒤로" className="min-w-11 min-h-11 text-t18">←</button>}
        <p className="text-t14 text-gray-500">{kindOf(row)}{STATUS_LABELS[row.status] ? ' · ' + STATUS_LABELS[row.status] : ''}</p>
      </header>
      <main className="px-5 pt-5 space-y-5">
        <div>
          <h1 className="text-t20 font-bold text-gray-900">{titleFor(row)}</h1>
          {isText(row.address) && <p className="text-t14 text-gray-500 mt-1">{row.address}</p>}
          {viewerIsOwner && <span className="inline-block mt-2 text-t12 font-semibold text-gray-600 bg-gray-100 rounded-full px-3 py-1">내 {kindOf(row)}</span>}
        </div>
        {images.length > 0 && (
          <section aria-label="사진" className="flex gap-2 overflow-x-auto">
            {images.map((url, index) => <img key={url} src={url} alt={'사진 ' + (index + 1)} className="h-40 rounded-xl object-cover shrink-0" />)}
          </section>
        )}
        {facts.length > 0 && (
          <section><h2 className="text-t15 font-bold text-gray-900 mb-2">기본 정보</h2>
            <dl className="rounded-2xl border border-gray-100 divide-y divide-gray-100">
              {facts.map(([label, value]) => <div key={label} className="flex justify-between px-4 py-3 text-t14"><dt className="text-gray-500">{label}</dt><dd className="font-semibold text-gray-900">{value}</dd></div>)}
            </dl>
          </section>
        )}
        {viewerIsOwner && isText(row.shop_name) && <section><h2 className="text-t15 font-bold text-gray-900 mb-1">상호</h2><p className="text-t14 text-gray-700">{row.shop_name}</p></section>}
        {description && <section><h2 className="text-t15 font-bold text-gray-900 mb-1">{row.listing_type === 'business' ? '업체 소개' : '소개'}</h2><p className="text-t14 text-gray-700 leading-relaxed whitespace-pre-line">{description}</p></section>}
        {viewerIsOwner && Array.isArray(row.biz_services) && row.biz_services.filter(isText).length > 0 && <section><h2 className="text-t15 font-bold text-gray-900 mb-1">세부 서비스</h2><p className="text-t14 text-gray-700">{row.biz_services.filter(isText).join(' · ')}</p></section>}
        {viewerIsOwner && (isText(row.business_number) || isText(row.biz_phone)) && (
          <section><h2 className="text-t15 font-bold text-gray-900 mb-2">내 정보</h2>
            <dl className="rounded-2xl border border-gray-100 divide-y divide-gray-100">
              {isText(row.business_number) && <div className="flex justify-between px-4 py-3 text-t14"><dt className="text-gray-500">사업자번호</dt><dd>{text(row.business_number)}</dd></div>}
              {isText(row.biz_phone) && <div className="flex justify-between px-4 py-3 text-t14"><dt className="text-gray-500">연락처</dt><dd>{text(row.biz_phone)}</dd></div>}
            </dl>
          </section>
        )}
        <section aria-label={viewerIsOwner ? '내 정보 관리' : '문의'} className="space-y-2">
          {viewerIsOwner ? (<>
            <h2 className="text-t15 font-bold text-gray-900">내 {kindOf(row)} 관리</h2>
            {typeof onEdit === 'function' && <button type="button" disabled={locked || terminal} onClick={onEdit} className="w-full min-h-12 rounded-2xl bg-gray-900 text-white text-t15 font-bold disabled:opacity-50">정보 수정</button>}
            {typeof onStatus === 'function' && (
              <div className="grid grid-cols-2 gap-2">
                {actions.filter(([s]) => s !== row.status).map(([s, label]) => (
                  <button type="button" key={s} disabled={locked || terminal} onClick={() => requestStatus(s)}
                    className={'min-h-11 rounded-xl border text-t13 font-semibold disabled:opacity-50 ' + (s === 'deleted' ? 'border-red-200 text-red-600' : 'border-gray-200 text-gray-700')}>{label}</button>
                ))}
              </div>
            )}
            {locked && <p role="status" className="text-t13 text-gray-500">처리 중…</p>}
          </>) : (<>
            <h2 className="text-t15 font-bold text-gray-900">문의</h2>
            <button type="button" disabled aria-describedby={inquiryId} className="w-full min-h-12 rounded-2xl bg-gray-200 text-gray-500 text-t15 font-bold">문의하기</button>
            <p id={inquiryId} className="text-t13 text-gray-500">문의 연결을 준비 중이에요.</p>
          </>)}
          {failure && <p role="alert" className="text-t13 text-red-600">{failure}</p>}
        </section>
      </main>
      {publication && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end" role="dialog" aria-modal="true" aria-label={publication === 'negotiating' ? '협의 중으로 변경' : '공개하기'}>
          <div className="w-full bg-white rounded-t-3xl px-5 pt-5 pb-8 max-h-[85vh] overflow-y-auto">
            <h2 className="text-t17 font-bold text-gray-900">{publication === 'negotiating' ? '협의 중으로 변경' : '공개하기'}</h2>
            <p className="text-t13 text-gray-500 mt-1 mb-3">{titleFor(row)}{isText(row.address) ? ' · ' + row.address : ''}</p>
            <fieldset disabled={locked}>
              {terms
                ? <ListingTermsConfirm terms={terms} agreed={agreed} onToggle={setAgreed} />
                : <label className="flex items-start gap-2 text-t13"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />{TERMS_CHECKBOX_LABEL}</label>}
            </fieldset>
            {failure && <p role="alert" className="text-t13 text-red-600 mt-2">{failure}</p>}
            <div className="flex gap-2 mt-4">
              <button type="button" disabled={locked} onClick={() => { setPublication(null); setAgreed(false) }} className="flex-1 min-h-12 rounded-2xl border border-gray-200 text-t14 font-semibold">취소</button>
              <button type="button" disabled={!agreed || locked} onClick={() => void changeStatus(publication, { accepted: true, version: TERMS_VERSION })} className="flex-1 min-h-12 rounded-2xl bg-gray-900 text-white text-t14 font-bold disabled:opacity-50">{locked ? '처리 중…' : '확인하고 변경하기'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
