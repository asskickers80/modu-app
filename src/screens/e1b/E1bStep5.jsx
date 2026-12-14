import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { TERMS_CHECKBOX_LABEL, TERMS_VERSION } from '../../lib/listingTerms'
import { useNavigate } from 'react-router-dom'
import { useE1b } from './E1bContext'
import { publishVendor } from '../../lib/vendorListing'
import { VENDOR_CATEGORIES } from '../../../config/salesCardCategories'
import { logEvent } from '../../lib/eventLog'

const PURPLE = '#7d4ba3'
const PURPLE_BG = '#f5eefb'
const PURPLE_DARK = '#5c3478'

function ProgressBar() {
  return (
    <div className="flex gap-1.5 px-5 pb-4">
      {[1, 2, 3, 4, 5].map(s => (
        <div key={s} className="flex-1 h-1 rounded-full" style={{ backgroundColor: PURPLE }} />
      ))}
    </div>
  )
}

const SPEED_OPTS = [
  { id: 'instant', label: '즉시 응답', sub: '1시간 내', icon: '⚡' },
  { id: 'fast', label: '빠름', sub: '4시간 내', icon: '🏃' },
  { id: 'normal', label: '보통', sub: '영업일 기준 1일', icon: '🚶' },
]

export default function E1bStep5() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data, update, creationId, submissionRef } = useE1b()
  const inFlight = useRef(false)
  const [agreed, setAgreed] = useState(false)

  const [speed, setSpeed] = useState(data.dmSpeed)
  const [deposit, setDeposit] = useState(data.dmDeposit)
  const [active, setActive] = useState(data.dmActive)
  const [modal, setModal] = useState(false)
  const [done, setDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const foundedYear = /^\d{4}$/.test(String(data.founded)) ? parseInt(data.founded, 10) : null
  const years = foundedYear ? new Date().getFullYear() - foundedYear : null
  const categoryLabel = VENDOR_CATEGORIES.find(c => c.key === data.category)?.label ?? ''

  const handlePublish = () => {
    update({ dmSpeed: speed, dmDeposit: deposit, dmActive: active })
    setError(null)
    setModal(true)
  }

  // 여기서 처음으로 실제 저장이 일어난다(listings, listing_type='business').
  // 저장이 끝나야 시세 문의 배정·기업회원 상세·찜·전화가 이 업체를 찾을 수 있다.
  const handleDone = async () => {
    if (inFlight.current || saving || done || !agreed) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const expectedActorId = user?.id ?? null
      const { data: auth, error: authError } = await supabase.auth.getSession()
      if (authError || (auth?.session?.user?.id ?? null) !== expectedActorId) { setError('계정이 변경됐어요. 현재 계정에서 다시 확인해 주세요.'); return }
      // 이미 한 번 보낸 등록은 보낸 계정으로만 다시 확인한다 — 다른 계정으로 같은 ID를 저장하지 않는다.
      if (submissionRef.current?.actorId && submissionRef.current.actorId !== expectedActorId) { setError('이 등록의 저장 결과를 원래 계정에서 확인해야 해요. 입력 내용은 유지돼요.'); return }
      const r = await publishVendor({ ...data, dmSpeed: speed, dmDeposit: deposit, dmActive: active, categoryLabel }, {
        creationId, expectedActorId, submissionRef, consent: { accepted: true, version: TERMS_VERSION },
      })
      if (!r.ok) {
        setError(r.missing?.length ? `${r.missing.join('·')}이 없어 등록할 수 없어요` : (r.error ?? '저장에 실패했어요'))
        return
      }
      logEvent('vendor_published', { biz_category: data.category })
      setDone(true)
      setTimeout(() => navigate('/a7/business'), 1200)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <div className="shrink-0 bg-white">
        <div className="flex items-center px-5 pt-12 pb-2 gap-2">
          <button onClick={() => navigate('/e1b/4')} className="text-gray-400">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M11 14l-5-5 5-5" stroke="#9ca3af" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="flex-1 text-center text-t16 font-bold text-gray-900">노출 페이지</h1>
          <span className="text-t13 font-bold" style={{ color: PURPLE }}>5 / 5</span>
        </div>
        <ProgressBar />
        <div className="px-5 pb-5 border-b border-gray-50">
          <h2 className="text-t20 font-bold text-gray-900">⑤ 견적·문의 설정</h2>
          <p className="text-t13 text-gray-400 mt-1">연락처 비공개 · DM으로만 문의받아요</p>
        </div>
      </div>

      <main className="flex-1 overflow-y-auto px-5 pt-5 pb-32" style={{ scrollbarWidth: 'none' }}>

        {/* 페이지 미리보기 */}
        <div className="mb-5">
          <p className="text-t12 font-bold text-gray-400 mb-2">노출 페이지 미리보기</p>
          <div className="rounded-2xl border-2 p-4 overflow-hidden"
            style={{ borderColor: PURPLE + '40' }}>
            {/* 업체 카드 */}
            <div className="flex items-start gap-3 mb-3">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: PURPLE_BG }}>
                <span className="text-t22">🔨</span>
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-t14 font-black text-gray-900">{data.bizName}</p>
                  {data.verified && (
                    <span className="text-t9 font-bold px-1.5 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: PURPLE }}>사업자 확인</span>
                  )}
                </div>
                <p className="text-t11 text-gray-500 mt-0.5">
                  {[
                    data.region ? String(data.region).split(/\s+/).slice(0, 2).join(' ') : null,
                    years != null && years >= 0 ? `업력 ${years}년` : null,
                    categoryLabel || null,
                  ].filter(Boolean).join(' · ')}
                </p>
                <div className="flex gap-1.5 mt-1.5 flex-wrap">
                  {(data.triggers.slice(0, 2)).map(t => (
                    <span key={t} className="text-t9 px-2 py-0.5 rounded-full border"
                      style={{ borderColor: PURPLE + '40', color: PURPLE }}>{t.slice(0, 15)}…</span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-gray-50">
              <div>
                <p className="text-t10 text-gray-400">응답 속도</p>
                <p className="text-t12 font-bold" style={{ color: PURPLE }}>
                  {SPEED_OPTS.find(s => s.id === speed)?.sub}
                </p>
              </div>
              <button className="px-4 py-2 rounded-xl text-t13 font-bold text-white"
                style={{ backgroundColor: PURPLE }}>
                DM 문의
              </button>
            </div>
          </div>
        </div>

        {/* 응답 속도 */}
        <div className="mb-5">
          <p className="text-t12 font-bold text-gray-400 mb-2">응답 속도</p>
          <div className="flex gap-2">
            {SPEED_OPTS.map(opt => (
              <button key={opt.id}
                onClick={() => setSpeed(opt.id)}
                className="flex-1 py-3 rounded-xl border-2 flex flex-col items-center gap-1 transition-all"
                style={{
                  borderColor: speed === opt.id ? PURPLE : '#e5e7eb',
                  backgroundColor: speed === opt.id ? PURPLE_BG : '#ffffff',
                }}>
                <span className="text-t16">{opt.icon}</span>
                <p className="text-t12 font-bold" style={{ color: speed === opt.id ? PURPLE : '#374151' }}>
                  {opt.label}
                </p>
                <p className="text-t10" style={{ color: speed === opt.id ? PURPLE : '#9ca3af' }}>
                  {opt.sub}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* 예약금 */}
        <div className="mb-5">
          <div className="flex items-center justify-between px-4 py-3.5 rounded-2xl border"
            style={{ borderColor: deposit ? PURPLE + '40' : '#e5e7eb', backgroundColor: deposit ? PURPLE_BG : '#ffffff' }}>
            <div className="flex items-center gap-2.5">
              <span className="text-t18">💳</span>
              <div>
                <p className="text-t13 font-semibold text-gray-800">예약금 받기</p>
                <p className="text-t11 text-gray-400">노쇼 방지 · 금액 직접 협의</p>
              </div>
            </div>
            <button onClick={() => setDeposit(!deposit)}
              className="w-12 h-6 rounded-full transition-all relative"
              style={{ backgroundColor: deposit ? PURPLE : '#e5e7eb' }}>
              <div className="w-5 h-5 rounded-full bg-white shadow-sm absolute top-0.5 transition-all"
                style={{ left: deposit ? 'calc(100% - 22px)' : '2px' }} />
            </button>
          </div>
        </div>

        {/* DM 활성화 */}
        <div className="mb-5">
          <div className="flex items-center justify-between px-4 py-3.5 rounded-2xl border"
            style={{ borderColor: active ? PURPLE + '40' : '#e5e7eb', backgroundColor: active ? PURPLE_BG : '#ffffff' }}>
            <div className="flex items-center gap-2.5">
              <span className="text-t18">💬</span>
              <div>
                <p className="text-t13 font-semibold text-gray-800">DM 문의 수신 활성화</p>
                <p className="text-t11 text-gray-400">OFF 시 문의를 받지 않아요</p>
              </div>
            </div>
            <button onClick={() => setActive(!active)}
              className="w-12 h-6 rounded-full transition-all relative"
              style={{ backgroundColor: active ? PURPLE : '#e5e7eb' }}>
              <div className="w-5 h-5 rounded-full bg-white shadow-sm absolute top-0.5 transition-all"
                style={{ left: active ? 'calc(100% - 22px)' : '2px' }} />
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-gray-50 px-4 py-3 text-t12 text-gray-400 leading-relaxed">
          전화번호는 공개되지 않아요. 자영업자가 DM으로 문의하고, 양쪽이 연락처 교환에 동의했을 때만 번호가 공개돼요.
        </div>

        <div className="mt-5 rounded-2xl border border-gray-200 px-4 py-4" data-testid="listing-terms">
          <p className="text-t13 font-bold text-gray-900 mb-2">등록 확인사항</p>
          <p className="text-t12 text-gray-500 mb-3">입력한 업체 정보와 공개 상태를 확인해 주세요.</p>
          <label className="flex items-start gap-2.5 cursor-pointer" data-testid="terms-agree-row">
            <input type="checkbox" checked={agreed} disabled={saving} onChange={event => setAgreed(event.target.checked)} data-testid="terms-agree-checkbox" className="mt-1 w-4 h-4 shrink-0" style={{ accentColor: PURPLE }} />
            <span className="text-t12 font-semibold text-gray-700 leading-relaxed">{TERMS_CHECKBOX_LABEL}</span>
          </label>
          {!agreed && <p className="text-t11 text-gray-400 mt-2">확인사항에 동의해야 공개할 수 있습니다</p>}
        </div>

      </main>

      <div className="shrink-0 px-5 py-4 bg-white border-t border-gray-50">
        <button onClick={handlePublish} disabled={saving || !agreed}
          className="w-full py-[18px] rounded-2xl text-t16 font-bold text-white transition-all"
          style={{ backgroundColor: PURPLE }}>
          노출 시작하기
        </button>
        <p className="text-center text-t11 text-gray-300 mt-2">언제든 비공개로 전환 가능해요</p>
      </div>

      {/* 노출 시작 모달 */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 flex items-end justify-center z-50 px-5 pb-8">
          <div className="w-full bg-white rounded-3xl p-6 text-center">
            {done ? (
              <>
                <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                  style={{ backgroundColor: PURPLE_BG }}>
                  <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                    <path d="M5 14l6 6L23 8" stroke={PURPLE} strokeWidth="2.5"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <p className="text-t18 font-black text-gray-900">노출이 시작됐어요!</p>
                <p className="text-t13 text-gray-400 mt-1">대시보드로 이동 중...</p>
              </>
            ) : (
              <>
                <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                  style={{ backgroundColor: PURPLE_BG }}>
                  <span className="text-[30px]">🚀</span>
                </div>
                <p className="text-t18 font-black text-gray-900">이제 자영업자에게<br />노출돼요</p>
                <p className="text-t13 text-gray-500 mt-2 mb-5 leading-relaxed">
                  모두가 딱 맞는 수요를 찾아 알림을 보내드려요.<br />
                  연락처는 DM 교환 후에만 공개돼요.
                </p>
                {error && (
                  <p className="text-t12 mb-3" data-testid="vendor-publish-error" style={{ color: '#A65A0C' }}>{error}</p>
                )}
                <div className="flex gap-2">
                  <button onClick={() => setModal(false)} disabled={saving}
                    className="flex-1 py-3.5 rounded-2xl border-2 text-t14 font-bold text-gray-500 disabled:opacity-40"
                    style={{ borderColor: '#e5e7eb' }}>
                    더 수정할게요
                  </button>
                  <button onClick={handleDone} disabled={saving || !agreed} data-testid="vendor-publish-confirm"
                    className="flex-1 py-3.5 rounded-2xl text-t14 font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: PURPLE }}>
                    {saving ? '등록하는 중…' : '등록하고 시작하기'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
