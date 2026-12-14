import { isManagedListing } from '../../lib/listingClient.js'
import { MANAGED_PHOTO_LIMIT } from '../../lib/listingCutoverCore.js'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useE1 } from './E1Context'
import SpotChips from '../../components/SpotChips'
import PhotoGrid, { deleteStoragePhoto } from '../../components/PhotoGrid'
import { getPhotoLimit, INTERIOR_RECOMMENDED } from '../../lib/memberTier'
import { generatePhotoDraft } from '../../lib/gemini'
import { AI, PHOTO_DRAFT_LABEL } from '../../../config/ai'
import { logEvent } from '../../lib/eventLog'
import EditStepTabs, { E1_EDIT_STEPS } from '../../components/EditStepTabs'

const NAVY = '#1a4d8f'
const NAVY_BG = '#eef2fb'
const GREEN = '#22c55e'

// 업종별 카테고리 → 세부 항목 맵
const FACILITIES_BY_BIZ = {
  '카페·디저트': {
    '커피·음료 장비': ['에스프레소 머신', '그라인더', '커피 드립 장비', '블렌더·믹서기', '원두 보관통'],
    '주방·냉장 설비': ['냉장 쇼케이스', '냉동고', '제빙기', '오븐·워머', '주방 싱크대'],
    '홀 집기': ['의자·테이블 세트', '소파·카우치', '조명·인테리어 집기', '음악·음향 장비'],
    '운영 기기': ['카운터·POS 기기', '냉난방기 (에어컨/히터)', '키오스크'],
  },
  '치킨·피자': {
    '조리 장비': ['튀김기', '피자 오븐', '반죽기', '가스 렌지'],
    '주방 설비': ['대형 냉장고', '냉동고', '싱크대·세척기'],
    '홀 집기': ['의자·테이블 세트', 'POS 기기', '키오스크'],
    '배달 장비': ['배달 가방·보온함', '포장 선반', '컵 홀더'],
  },
  '한식': {
    '조리 장비': ['가스 렌지·인덕션', '업소용 냉장고', '업소용 냉동고', '솥·냄비 세트'],
    '주방 설비': ['싱크대·세척기', '식기 건조기'],
    '홀 집기': ['테이블·의자 세트', 'POS 기기', '서빙 카트'],
    '냉난방': ['에어컨·히터', '환풍기·후드'],
  },
  '분식·떡볶이': {
    '조리 장비': ['인덕션·가스 렌지', '냉장고', '냉동고', '튀김기'],
    '주방 설비': ['싱크대', '조리대'],
    '홀 집기': ['테이블·의자', 'POS 기기', '키오스크'],
    '기타': ['냉난방기', '환풍기'],
  },
  '중식·일식·양식': {
    '조리 장비': ['가스 렌지 (2~4구)', '오븐·그릴', '냉장고·냉동고', '튀김기'],
    '주방 설비': ['싱크대·세척기', '스팀기·워머'],
    '홀 집기': ['테이블·의자 세트', 'POS 기기', '서빙 도구'],
    '냉난방': ['에어컨·히터', '환풍기'],
  },
  '주점·바': {
    '음료 장비': ['생맥주 기기', '칵테일 바 장비', '와인 냉장고', '제빙기'],
    '주방 설비': ['싱크대', '냉장고·냉동고', '간이 조리대'],
    '홀 집기': ['바 스툴·카운터', '의자·테이블 세트'],
    '연출 장비': ['음향·조명 시스템', 'POS 기기'],
  },
  '미용·뷰티': {
    '시술 기기': ['미용 의자·스탠드', '왁싱 베드', '피부 기기', '헤어 드라이어·고데기'],
    '인테리어': ['거울·조명', '진열장·선반', '샴푸대'],
    '운영 기기': ['POS 기기', '에어컨·히터', '음향 장비'],
  },
  '헬스·스포츠': {
    '운동 기구': ['러닝머신', '자전거 (스피닝)', '웨이트 기구 세트', '요가 매트·소도구'],
    '탈의실·편의': ['개인 라커', '샤워 시설', '거울'],
    '운영 장비': ['카운터·데스크', 'POS 기기', '음향·영상 시스템'],
  },
  '교육·학원': {
    '교육 기자재': ['책상·의자 세트', '화이트보드', '프로젝터·스크린', '피아노·악기'],
    '사무 장비': ['PC·노트북', '복합기·프린터', '에어컨·히터'],
    '운영 기기': ['출결 단말기', 'CCTV', 'POS·결제 기기'],
  },
  '편의점·마트': {
    '진열 설비': ['냉장 진열대', '냉동 진열대', '일반 진열대·선반'],
    '결제·운영': ['POS 기기', '키오스크', '카드 단말기'],
    '보안·기타': ['CCTV', '금고', '냉난방기'],
  },
  '의류·패션': {
    '전시 집기': ['행거·옷걸이 세트', '진열대·선반', '마네킹'],
    '결제·운영': ['POS 기기', '거울 (대형)', '피팅룸 설비'],
    '기타': ['에어컨·히터', 'CCTV'],
  },
  '기타': {
    '기본 집기': ['테이블·의자 세트', 'POS 기기', '냉난방기'],
    '운영 장비': ['냉장고', '냉동고', '싱크대'],
    '기타': ['CCTV', '음향 장비', '진열대·선반'],
  },
}

const DEFAULT_CATEGORIES = {
  '기본 집기': ['테이블·의자 세트', 'POS 기기', '냉난방기'],
  '운영 장비': ['냉장고', '냉동고', '싱크대'],
  '기타': ['CCTV', '음향 장비', '진열대·선반'],
}

// categories.ts 소분류 → 위 시설 묶음 키. 장비 구성이 실제로 다른 것만 구분한다.
const FACILITY_KEY_BY_SUB = {
  '카페·커피전문점': '카페·디저트', '제과·베이커리': '카페·디저트',
  '아이스크림·빙수': '카페·디저트', '도넛·디저트': '카페·디저트',
  '주스·음료 테이크아웃': '카페·디저트', '기타 카페·간식': '카페·디저트',
  '치킨': '치킨·피자', '피자·버거·샌드위치': '치킨·피자',
  '한식': '한식', '고깃집': '한식', '횟집·해물': '한식', '뷔페': '한식',
  '분식': '분식·떡볶이', '김밥·돈까스·우동': '분식·떡볶이',
  '중식': '중식·일식·양식', '일식': '중식·일식·양식', '양식·레스토랑': '중식·일식·양식',
  '편의점': '편의점·마트', '슈퍼마켓·마트': '편의점·마트', '무인점포': '편의점·마트',
  '의류·패션': '의류·패션',
  '헬스장': '헬스·스포츠', '요가·필라테스': '헬스·스포츠',
  '골프연습장': '헬스·스포츠', '스크린골프': '헬스·스포츠',
  '학원·교습소': '교육·학원', '독서실·스터디카페': '교육·학원',
}

// 소분류가 없거나 위에 없을 때 — 대분류로 폴백
const FACILITY_KEY_BY_MAIN = {
  '요식업': '한식',
  '카페·베이커리': '카페·디저트',
  '주점': '주점·바',
  '도소매·판매': '편의점·마트',
  '미용·뷰티': '미용·뷰티',
  '오락·레저': '헬스·스포츠',
  '교육·서비스': '교육·학원',
  '숙박·사무·기타': '기타',
}

/** 신규 3필드 우선, 없으면 옛 biz_type(평면 12종) 폴백 */
function resolveFacilityKey(data) {
  return FACILITY_KEY_BY_SUB[data.categorySub]
    ?? FACILITY_KEY_BY_MAIN[data.categoryMain]
    ?? data.bizType
    ?? null
}

const PROOF_OPTS = [
  { id: 'pos',  label: 'POS·카드단말기 연동 (예정)', icon: '💳', desc: '실시간 매출 데이터 자동 동기화' },
  { id: 'card', label: '카드사 매출 확인서',   icon: '📄', desc: '발급 후 업로드 (PDF·이미지)' },
  { id: 'tax',  label: '세금계산서·영수증',    icon: '🧾', desc: '3개월 치 업로드 추천' },
]

function ProgressBar() {
  return (
    <div className="flex gap-1.5 px-5 pb-4">
      {[1,2,3,4].map(s => (
        <div key={s} className="flex-1 h-1 rounded-full"
          style={{ backgroundColor: s <= 3 ? NAVY : '#e5e7eb' }} />
      ))}
    </div>
  )
}

// 사진 업로드·그리드는 components/PhotoGrid 공용 (E1p와 공유 — 복제 금지)

// ── 메인 ────────────────────────────────────────────────────
export default function E1Step4() {
  const navigate = useNavigate()
  const { data, update, originalListingRef } = useE1()
  const managedForm = !data.editingListingId || isManagedListing(originalListingRef.current)
  const editQ = data.editingListingId ? `?edit=${data.editingListingId}` : '' // 단계 이동 시 수정 모드 URL 보존(edit-stability)

  const [facilities, setFacilities] = useState(data.facilities || [])
  const [salesProof, setSalesProof] = useState(data.salesProof || false)
  const [selectedProof, setSelectedProof] = useState(null)
  const [toast, setToast] = useState('')

  const [selectedCategory, setSelectedCategory] = useState(null)
  const [customInput, setCustomInput] = useState('')

  const categoryMap = FACILITIES_BY_BIZ[resolveFacilityKey(data)] ?? DEFAULT_CATEGORIES
  const categories = Object.keys(categoryMap)

  const interiorPhotos = data.interiorPhotos || []
  const exteriorPhotos = data.exteriorPhotos || []

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 2000) }

  const toggleFacility = (f) => {
    const next = facilities.includes(f) ? facilities.filter(x => x !== f) : [...facilities, f]
    setFacilities(next)
    update({ facilities: next })
  }

  // 사진 상한 — 내부+외부 합산, 등급 config에서만 정의 (memberTier.js)
  const photoLimit = managedForm ? Math.min(getPhotoLimit(), MANAGED_PHOTO_LIMIT) : getPhotoLimit()
  const totalPhotos = interiorPhotos.length + exteriorPhotos.length
  // 사진 초안(파트 B4) — 3장 이상일 때 매물당 1회. 실패는 조용히 생략(에러 문구 없음). 확정한 항목만 data.photoDraft 에.
  const [photoDraft, setPhotoDraft] = useState(null)
  const [photoDraftTried, setPhotoDraftTried] = useState(false)
  const allUrls = [...interiorPhotos, ...exteriorPhotos].map(p => p.url).filter(Boolean)
  const canDraft = allUrls.length >= AI.PHOTO_MIN_COUNT && !data.photoDraft && !photoDraftTried && !data.editingListingId
  const runPhotoDraft = async () => {
    setPhotoDraftTried(true)
    const d = await generatePhotoDraft(allUrls)
    logEvent('reg_photo_draft', { ok: !!d, items: d?.count ?? 0, dropped: d?.dropped ?? 0 })
    if (d && d.count) setPhotoDraft(d)
  }
  const decidePhoto = (key, ok) => {
    setPhotoDraft(prev => {
      const items = { ...prev.items }; delete items[key]
      const confirmed = { ...(data.photoDraft?.items ?? {}), ...(ok ? { [key]: prev.items[key] } : {}) }
      update({ photoDraft: { items: confirmed } })
      return { ...prev, items }
    })
    logEvent('reg_confirm', { field: `photo_${key}`, action: ok ? 'confirm' : 'skip' })
  }
  const remainingTotal = Math.max(0, photoLimit - totalPhotos)
  // 필수 아님 — 권장 미달이어도 진행은 막지 않는다 (유도는 문구·완성도 점수가 담당)
  const interiorShort = Math.max(0, INTERIOR_RECOMMENDED - interiorPhotos.length)

  // 내부 사진
  const addInterior = (newPhotos) => {
    const next = [...interiorPhotos, ...newPhotos].slice(0, interiorPhotos.length + remainingTotal)
    update({ interiorPhotos: next, photosAdded: next.length > 0 })
    showToast(`사진 ${newPhotos.length}장 업로드됐어요`)
  }
  const deleteInterior = async (photo) => {
    await deleteStoragePhoto(photo.path)
    const next = interiorPhotos.filter(p => p.path !== photo.path)
    update({ interiorPhotos: next, photosAdded: next.length + exteriorPhotos.length > 0 })
  }

  // 외부 사진
  const addExterior = (newPhotos) => {
    const next = [...exteriorPhotos, ...newPhotos].slice(0, exteriorPhotos.length + remainingTotal)
    update({ exteriorPhotos: next, photosAdded: interiorPhotos.length + next.length > 0 })
    showToast(`사진 ${newPhotos.length}장 업로드됐어요`)
  }
  const deleteExterior = async (photo) => {
    await deleteStoragePhoto(photo.path)
    const next = exteriorPhotos.filter(p => p.path !== photo.path)
    update({ exteriorPhotos: next, photosAdded: interiorPhotos.length + next.length > 0 })
  }

  return (
    <>
    <div className="h-screen flex flex-col overflow-hidden">

      {/* 헤더 */}
      <div className="shrink-0 bg-white">
        <div className="flex items-center px-5 pt-12 pb-2 gap-2">
          <button onClick={() => navigate(`/e1/2${editQ}`)} className="text-gray-400">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M11 14l-5-5 5-5" stroke="#9ca3af" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <h1 className="flex-1 text-center text-t16 font-bold text-gray-900">매물 등록</h1>
          <span className="text-t13 font-bold" style={{ color: NAVY }}>3 / 4</span>
        </div>
        <ProgressBar />
        <EditStepTabs editId={data.editingListingId} steps={E1_EDIT_STEPS} accent={'#1a4d8f'} />
        <div className="px-5 pb-5 border-b border-gray-50">
          <h2 className="text-t20 font-bold text-gray-900">사진·증빙을 보완해요</h2>
          <p className="text-t13 text-gray-400 mt-1">사진이 많을수록 노출 순위와 문의 수가 올라가요</p>
        </div>
      </div>

      {/* 스크롤 */}
      <main className="flex-1 overflow-y-auto px-5 pb-44" style={{ scrollbarWidth: 'none' }}>

        {/* 사진 품질 규정 (직방 준용) — 검수 자동화는 추후 */}
        <p className="mt-5 px-4 py-3 rounded-xl text-t12 text-gray-500 leading-relaxed"
          style={{ backgroundColor: '#f9fafb' }}>
          📸 직접 촬영한 원본 사진만 올려주세요. 보정·캡처·팜플렛, 워터마크·날짜·전화번호가 담긴 사진은 안 돼요.
        </p>

        {/* ─── 내부 사진 (권장 3장 — 필수 아님) ─── */}
        <div className="mt-5 mb-1 flex items-center justify-between">
          <p className="text-t14 font-bold text-gray-900">
            내부 사진 <span className="text-t13 font-normal text-gray-400">({interiorPhotos.length}장)</span>
          </p>
          <span className="text-t12 font-semibold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: NAVY_BG, color: NAVY }}>
            권장 3장
          </span>
        </div>
        <p className="text-t12 text-gray-400 mb-3">카운터·홀·주방을 골고루 찍어주세요</p>
        <PhotoGrid
          photos={interiorPhotos}
          onAdd={addInterior}
          onDelete={deleteInterior}
          maxCount={interiorPhotos.length + remainingTotal}
          firstLabel="대표 사진"
        />

        {/* ─── 외부 사진 (선택) ─── */}
        <div className="mt-6 mb-1 flex items-center justify-between">
          <p className="text-t14 font-bold text-gray-900">
            외부·간판 사진 <span className="text-t13 font-normal text-gray-400">({exteriorPhotos.length}장)</span>
          </p>
          <span className="text-t12 text-gray-400">선택</span>
        </div>
        <p className="text-t12 text-gray-400 mb-1">건물 외관·간판·입구가 잘 보이게 찍어주세요</p>
        {/* 신상 노출 안내 — 업로드 전 고지 */}
        <p className="text-t12 mb-3 leading-relaxed" style={{ color: '#b45309' }}>
          외부 사진은 가게 위치가 드러날 수 있어요. 조용히 진행하고 싶다면 내부 사진만으로도 충분해요
        </p>
        <PhotoGrid
          photos={exteriorPhotos}
          onAdd={addExterior}
          onDelete={deleteExterior}
          maxCount={exteriorPhotos.length + remainingTotal}
          firstLabel="외관"
        />
        {remainingTotal === 0 && (
          <p className="text-t12 text-gray-400 mt-2">사진은 최대 {photoLimit}장까지 올릴 수 있어요</p>
        )}

        {/* 사진에서 읽은 것 — 제안 가능 항목만 칩으로 (면적·금액·매출·상권 평가는 코드로 차단) */}
        {canDraft && (
          <button type="button" onClick={runPhotoDraft} data-testid="photo-draft-run"
            className="mt-3 w-full py-2.5 rounded-xl text-t13 font-semibold" style={{ color: NAVY, backgroundColor: NAVY_BG }}>
            사진에서 읽을 수 있는 것 미리 채우기
          </button>
        )}
        {photoDraft && Object.keys(photoDraft.items).length > 0 && (
          <div className="mt-3 rounded-2xl border border-gray-100 px-4 py-3" data-testid="photo-draft">
            <p className="text-t12 text-gray-400 mb-2">사진에서 읽은 것 · 맞으면 확인해 주세요</p>
            {Object.entries(photoDraft.items).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 py-1.5" data-testid={`photo-draft-${k}`}>
                <p className="text-t12 text-gray-400 w-20 shrink-0">{PHOTO_DRAFT_LABEL[k] ?? k}</p>
                <p className="text-t13 font-semibold text-gray-900 flex-1 min-w-0 truncate">{v}</p>
                <button type="button" onClick={() => decidePhoto(k, true)} data-testid={`photo-yes-${k}`} className="px-2.5 py-1.5 rounded-lg text-t12 font-bold text-white" style={{ backgroundColor: NAVY }}>맞아요</button>
                <button type="button" onClick={() => decidePhoto(k, false)} data-testid={`photo-no-${k}`} className="px-2.5 py-1.5 rounded-lg text-t12 font-bold bg-gray-100 text-gray-600">아니에요</button>
              </div>
            ))}
          </div>
        )}

        {/* ─── 매출 증빙 ─── */}
        <div className="mt-7">
          <div className="flex items-center justify-between mb-1">
            <div>
              <p className="text-t14 font-bold text-gray-900">매출 증빙 연동</p>
              <p className="text-t12 text-gray-400 mt-0.5">선택 · 연동하면 신뢰도가 크게 올라가요</p>
            </div>
            <button
              onClick={() => { setSalesProof(v => !v); update({ salesProof: !salesProof }) }}
              className="w-12 h-6 rounded-full transition-all duration-300 relative shrink-0"
              style={{ backgroundColor: salesProof ? NAVY : '#d1d5db' }}>
              <div className="absolute w-5 h-5 bg-white rounded-full top-0.5 transition-all duration-300 shadow"
                style={{ left: salesProof ? '26px' : '2px' }} />
            </button>
          </div>
          {salesProof && (
            <div className="mt-3 flex flex-col gap-2">
              {PROOF_OPTS.map(opt => {
                const sel = selectedProof === opt.id
                return (
                  <button key={opt.id}
                    onClick={() => { setSelectedProof(sel ? null : opt.id); showToast('증빙 연동은 준비 중이에요 (예정)') }}
                    className="flex items-center gap-3 px-4 py-3.5 rounded-2xl border-2 text-left transition-all active:scale-[0.99]"
                    style={{ borderColor: sel ? NAVY : '#e5e7eb', backgroundColor: sel ? NAVY_BG : '#fff' }}>
                    <span className="text-t22 shrink-0">{opt.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-t13 font-bold" style={{ color: sel ? NAVY : '#374151' }}>{opt.label}</p>
                      <p className="text-t11 text-gray-400 mt-0.5">{opt.desc}</p>
                    </div>
                    {sel && (
                      <div className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: NAVY }}>
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M2 5l2.5 2.5 3.5-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </div>
                    )}
                  </button>
                )
              })}
              <div className="px-3 py-2.5 rounded-2xl mt-1" style={{ backgroundColor: NAVY_BG }}>
                <p className="text-t12 text-gray-600 leading-relaxed">
                  💡 매출 증빙 연동 → 신뢰도 뱃지 + 진지한 양수자 우선 노출
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ─── 시설·집기 3단 구조 ─── */}
        <div className="mt-7">
          <p className="text-t14 font-bold text-gray-900 mb-1">시설·집기 목록</p>
          <p className="text-t12 text-gray-400 mb-3">양도되는 시설과 집기를 선택해 주세요</p>

          {/* 카테고리 칩 */}
          <div className="flex flex-wrap gap-2 mb-4">
            {categories.map(cat => {
              const sel = selectedCategory === cat
              const hasItems = categoryMap[cat].some(f => facilities.includes(f))
              return (
                <button key={cat}
                  onClick={() => setSelectedCategory(sel ? null : cat)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-t13 font-semibold border transition-all active:scale-[0.97]"
                  style={{
                    borderColor: sel ? NAVY : hasItems ? GREEN : '#e5e7eb',
                    backgroundColor: sel ? NAVY_BG : hasItems ? '#dcfce7' : '#fff',
                    color: sel ? NAVY : hasItems ? '#16a34a' : '#374151',
                  }}>
                  {hasItems && !sel && (
                    <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                      <path d="M2 5.5l2.5 2.5 4.5-4.5" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  )}
                  {cat}
                </button>
              )
            })}
          </div>

          {/* 세부 항목 칩 + 직접 입력 */}
          {selectedCategory && (
            <div className="rounded-2xl border border-gray-100 p-4 mb-3">
              <p className="text-t12 font-bold text-gray-500 mb-3">{selectedCategory}</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {categoryMap[selectedCategory].map(f => {
                  const checked = facilities.includes(f)
                  return (
                    <button key={f}
                      onClick={() => toggleFacility(f)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-t13 font-medium border transition-all active:scale-[0.97]"
                      style={{
                        borderColor: checked ? GREEN : '#e5e7eb',
                        backgroundColor: checked ? '#dcfce7' : '#fff',
                        color: checked ? '#16a34a' : '#374151',
                      }}>
                      {checked && (
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path d="M2 6l3 3 5-5" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      )}
                      {f}
                    </button>
                  )
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customInput}
                  onChange={e => setCustomInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && customInput.trim()) {
                      toggleFacility(customInput.trim())
                      setCustomInput('')
                    }
                  }}
                  placeholder="직접 입력 후 추가"
                  className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-t13 outline-none focus:border-gray-400"
                />
                <button
                  onClick={() => {
                    if (customInput.trim()) {
                      toggleFacility(customInput.trim())
                      setCustomInput('')
                    }
                  }}
                  disabled={!customInput.trim()}
                  className="px-3 py-2 rounded-xl text-t13 font-semibold transition-colors"
                  style={{
                    backgroundColor: customInput.trim() ? NAVY : '#f3f4f6',
                    color: customInput.trim() ? 'white' : '#9ca3af',
                  }}>
                  추가
                </button>
              </div>
            </div>
          )}

          {/* 선택된 전체 항목 */}
          {facilities.length > 0 && (
            <div className="mt-3">
              <p className="text-t11 text-gray-400 mb-2">{facilities.length}개 선택됨 (탭하면 취소)</p>
              <div className="flex flex-wrap gap-1.5">
                {facilities.map(f => (
                  <button key={f} onClick={() => toggleFacility(f)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full text-t12 font-medium border active:scale-[0.95] transition-all"
                    style={{ borderColor: GREEN, backgroundColor: '#dcfce7', color: '#16a34a' }}>
                    {f}
                    <span className="text-t10 opacity-60 ml-0.5">×</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 시설 연차 (draft-quality) — 칩 선택 우선, 1년 미만만 개월 직접 입력.
              라벨 그대로 저장(facilityAge → facility_age) → 시설 블록 프롬프트에 자연 반영 */}
          <div className="mt-6" data-testid="facility-age">
            <p className="text-t14 font-bold text-gray-900 mb-1">시설 연차 <span className="text-t12 font-normal text-gray-400">(선택)</span></p>
            <p className="text-t12 text-gray-400 mb-3">주요 시설을 들인 지 얼마나 됐나요? 소개글에 반영돼요</p>
            <div className="flex flex-wrap gap-2">
              {['1년 미만', '1년', '2년', '3년', '4년', '5년', '5년 이상'].map(label => {
                const isUnder = label === '1년 미만'
                const selected = isUnder
                  ? /^\d+개월$/.test(data.facilityAge ?? '')
                  : data.facilityAge === label
                return (
                  <button key={label} type="button"
                    data-testid={`facility-age-${label}`}
                    onClick={() => update({ facilityAge: selected ? '' : (isUnder ? '6개월' : label) })}
                    className="px-3 py-2 rounded-full text-t13 font-medium border transition-all active:scale-[0.97]"
                    style={selected
                      ? { borderColor: NAVY, backgroundColor: NAVY_BG, color: NAVY, fontWeight: 700 }
                      : { borderColor: '#e5e7eb', backgroundColor: 'white', color: '#4b5563' }}>
                    {label}
                  </button>
                )
              })}
            </div>
            {/^\d+개월$/.test(data.facilityAge ?? '') && (
              <div className="mt-3">
                <p className="text-t12 text-gray-400 mb-2">몇 개월 됐나요?</p>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: 11 }, (_, i) => `${i + 1}개월`).map(m => (
                    <button key={m} type="button"
                      data-testid={`facility-age-month-${m}`}
                      onClick={() => update({ facilityAge: m })}
                      className="px-2.5 py-1.5 rounded-full text-t12 font-medium border active:scale-[0.95] transition-all"
                      style={data.facilityAge === m
                        ? { borderColor: NAVY, backgroundColor: NAVY_BG, color: NAVY, fontWeight: 700 }
                        : { borderColor: '#e5e7eb', backgroundColor: 'white', color: '#6b7280' }}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 입지 칩 (ad-frame) — 상권(동네)과 층위 분리: 이 자리의 조건 */}
          <SpotChips data={data} update={update} accent={NAVY} accentBg={NAVY_BG} />
        </div>

      </main>

      {/* 토스트 */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: '120px',
          left: '50%', transform: 'translateX(-50%)',
          padding: '8px 16px', borderRadius: '999px',
          backgroundColor: '#111827', color: '#fff',
          fontSize: '13px', fontWeight: 500,
          zIndex: 8000, pointerEvents: 'none',
          maxWidth: '320px', textAlign: 'center',
        }}>
          {toast}
        </div>
      )}

    </div>

    {/* 하단 버튼 */}
    <div style={{
      position: 'fixed', bottom: 0, left: '50%',
      transform: 'translateX(-50%)',
      width: '100%', maxWidth: '390px',
      padding: '12px 20px 20px',
      backgroundColor: '#ffffff',
      borderTop: '1px solid #f0f0f0',
      zIndex: 9999,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 2px 8px' }}>
        <span style={{ fontSize: '12px', color: '#9ca3af' }}>
          {interiorShort > 0 ? '내부 사진 3장 이상이면 문의가 크게 늘어요' : '내부 사진 준비 완료 ✓'}
        </span>
        <span style={{ fontSize: '12px', color: '#9ca3af' }}>전체 {totalPhotos}/{photoLimit}장</span>
      </div>
      <button type="button"
        onClick={() => navigate(`/e1/4${editQ}`)}
        style={{
          display: 'block', width: '100%', padding: '18px 0',
          borderRadius: '16px',
          backgroundColor: '#111827',
          color: '#ffffff',
          fontSize: '16px', fontWeight: 700, border: 'none',
          cursor: 'pointer',
          WebkitAppearance: 'none',
        }}>
        다음 — 완성도 확인
      </button>
    </div>
    </>
  )
}
