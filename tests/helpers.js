/**
 * Playwright 공용 헬퍼
 *
 * - mockGemini: Gemini API를 인터셉트해 더미 응답 반환 (실제 API 키 불필요)
 * - setSellerLocalStorage: 양도자 프로필을 localStorage에 직접 심기
 */

// generateListingDraft 가 기대하는 JSON 구조
const DRAFT_JSON = JSON.stringify({
  description: '서교동 고양이 카페입니다. 보증금 3,000만원, 월세 200만원 조건의 B1층 매물이에요.',
  facility: '에스프레소 머신, 냉장 쇼케이스 등이 구비된 것으로 추정됩니다.',
  salesAnalysis: null,
})

function geminiBody(text) {
  return JSON.stringify({
    candidates: [{ content: { parts: [{ text }] } }],
  })
}

/**
 * 로그인 세션 시드 — useAuth().user 가 채워지도록 supabase auth 토큰을 localStorage에 심는다.
 * 행동 게이트([F])가 계정(세션) 판정으로 통일되어(IDENTITY-MODEL), 문의·찜 흐름 테스트는
 * "로그인한 사용자"를 표현하려면 이 헬퍼로 세션을 시드해야 게이트를 통과한다.
 */
export function seedSession(page, { id = '5e55a000-0000-4000-8000-000000000001' } = {}) {
  const future = Math.floor(Date.now() / 1000) + 3600
  return page.addInitScript(([exp, uid]) => {
    localStorage.setItem('sb-edcqvmgqskeoegpqxlzy-auth-token', JSON.stringify({
      access_token: 't', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
      user: { id: uid, aud: 'authenticated', role: 'authenticated', email: `${uid}@modu.internal`, app_metadata: {}, user_metadata: {} },
    }))
  }, [future, id])
}

/**
 * Gemini REST API 전체를 가로채 더미 응답 반환.
 * generateListingDraft 요청은 JSON, 나머지는 plain text 반환.
 */
export async function mockGemini(page) {
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    const body = JSON.parse(route.request().postData() || '{}')
    const prompt = body.contents?.[0]?.parts?.[0]?.text ?? ''

    const isDraft = prompt.includes('카피라이터') || prompt.includes('초안')
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: isDraft
        ? geminiBody(DRAFT_JSON)
        : geminiBody('사진을 추가하면 양수자 관심이 더 높아져요.'),
    })
  })
}

// 국세청 진위확인(공개 게이트) 유효 사업자번호 — 체크섬 통과값
export const TEST_BIZNO = '1234567891' // 123456789 + 국세청 체크섬 1

/**
 * 공개 게이트의 사업자번호 진위확인(/api/verify-bizno)을 가로채 결과 고정.
 * 기본 'verified' — 공개가 정상 진행된다.
 */
export async function mockBizno(page, result = 'verified') {
  await page.route('**/api/verify-bizno', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result }) }))
}

/**
 * E1 공개 게이트 통과 — 진위확인 mock + 사업자번호 입력 + 확인 버튼.
 * (기존 '휴대폰 본인인증' 클릭 한 줄을 대체)
 */
export async function passPublishGate(page, result = 'verified') {
  await mockBizno(page, result)
  await page.getByTestId('bizno-input').fill(TEST_BIZNO)
  await page.getByTestId('bizno-submit').click()
}

/**
 * 국토부 실거래가 API(RTMSDataSvcNrgTrade)를 가로채 고정 성공 XML 반환.
 * 실 API의 응답 지연·실패 여부에 따라 E1 검수 조건이 흔들리는 플레이크 방지.
 * (marketData.js 파서 기준 필수 필드: resultCode, dealAmount, buildingAr, dealYear, dealMonth)
 */
const MARKET_XML = `<?xml version="1.0" encoding="UTF-8"?>
<response>
  <header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>
  <body>
    <items>
      <item><dealAmount>25,000</dealAmount><buildingAr>33</buildingAr><dealYear>2026</dealYear><dealMonth>5</dealMonth></item>
      <item><dealAmount>30,000</dealAmount><buildingAr>40</buildingAr><dealYear>2026</dealYear><dealMonth>4</dealMonth></item>
    </items>
  </body>
</response>`

export async function mockMarketData(page) {
  await page.route('**/RTMSDataSvcNrgTrade/**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/xml',
      body: MARKET_XML,
    })
  })
}

/**
 * 소진공 상권(상가업소) API + 지오코딩 mock — 상권 실데이터 경로 테스트용.
 * fixtures 전역 차단(404·좌표 null)을 LIFO로 오버라이드한다.
 * items 항목 필드: indsMclsNm(업종 중분류명), ksicCd('I56221' 형태), indsSclsNm(소분류명)
 */
export async function mockDistrictData(page, { totalCount, items }) {
  await page.route('**/api/geocode', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lat: 37.5561, lng: 126.9214 }) }))
  await page.route('**/api/opendata/B553077/**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        header: { resultCode: '00' },
        body: { totalCount: totalCount ?? items.length, items },
      }),
    }))
}

/**
 * localStorage에 양도자 프로필을 직접 심는다.
 * A7SellerDashboard 에 직접 접근할 때 getProfile() 오류를 방지.
 */
export async function setSellerLocalStorage(page) {
  await page.evaluate(() => {
    localStorage.setItem('modu_user_profile', JSON.stringify({
      category: 'seller',
      bizType: '카페·디저트',
      region: '서울',
      transfer: 'full',
    }))
  })
}

/**
 * daily_contents 테이블 요청을 빈 배열로 mock.
 * A7SellerDashboard가 이 테이블에 요청을 보내므로,
 * 콘솔 에러 0건을 단언하는 테스트에서 반드시 호출해야 함.
 */
export async function mockDailyContents(page) {
  await page.route('https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1/daily_contents*',
    route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
}

/**
 * market_news 테이블 요청을 빈 배열로 mock.
 * A7SellerDashboard 동종 시장 동향 섹션이 이 테이블에 요청을 보내므로,
 * 콘솔 에러 0건을 단언하는 테스트와 ComingSoon 표시 단언 테스트에서 반드시 호출해야 함.
 */
export async function mockMarketNews(page) {
  await page.route('https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1/market_news*',
    route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
}

/**
 * 사진 정책(내부 3장 필수) 통과용 — /e1/3에서 draft에 내부 사진 n장을 주입하고 새로고침.
 * E1 흐름 테스트가 3단계 진행 차단에 걸리지 않게 한다. (E1Context가 sessionStorage draft 복원)
 */
export async function seedInteriorPhotos(page, n = 3) {
  await page.evaluate(count => {
    const draft = JSON.parse(sessionStorage.getItem('modu_e1_draft') ?? '{}')
    draft.interiorPhotos = Array.from({ length: count }, (_, i) => ({
      url: `https://edcqvmgqskeoegpqxlzy.supabase.co/storage/v1/object/public/Modu%20Apps/listings/seed_${i}.jpg`,
      path: `listings/seed_${i}.jpg`,
    }))
    draft.photosAdded = true
    sessionStorage.setItem('modu_e1_draft', JSON.stringify(draft))
  }, n)
  await page.reload()
}

/**
 * A2→A3→A4(네이버 더미)→A7 온보딩을 자동으로 통과.
 * 양도자 경로 기준.
 */
export async function runSellerOnboarding(page) {
  await page.goto('/a2')
  await page.getByText('매각 진행 중, 새로 들어오실 분 찾습니다!').click()
  await page.getByRole('button', { name: '다음' }).click()
  await page.getByText('카페·베이커리').click()
  await page.getByText('서울').click()
  await page.getByText('하루라도 빨리 정리하고 싶어요').click()
  await page.getByRole('button', { name: '다음' }).click()
  await page.getByRole('button', { name: '회원가입' }).click() // 신규 가입 탭 (디폴트는 로그인)
  await page.getByRole('button', { name: '네이버로 시작하기' }).click()
}

/**
 * 등록 확인사항 동의 — 공개 직전 체크박스(E1·E1p). 노출돼 있으면 체크(재동의 불요 재공개면 미노출 → 통과).
 * 공개/수정완료 버튼이 동의 전 비활성이므로, 공개 클릭 전에 호출한다.
 */
export async function agreeListingTerms(page) {
  // check()는 auto-wait — 렌더 완료를 기다린다(count() 즉시판정 레이스 방지).
  // 재동의 불요 재공개(체크박스 미노출)만 타임아웃 후 조용히 통과.
  try {
    await page.getByTestId('terms-agree-checkbox').check({ timeout: 5000 })
  } catch { /* 미노출 = 재동의 불요 */ }
}

/**
 * 기존(레거시) 목록 REST 목 — 공통 API 전환 뒤 앱은 listing_type별로 따로 읽는다.
 * 실제 서버처럼 `listing_type=eq.*` 필터를 지키고, 거래 유형이 없는 목 행은 양도(seller)로 본다.
 */
export function rowsForUrl(rows, url) {
  const type = new URL(url).searchParams.get('listing_type')?.replace(/^eq\./, '')
  return rows.map(row => ({ listing_type: 'seller', ...row })).filter(row => !type || row.listing_type === type)
}
