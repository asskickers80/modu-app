/**
 * 더보기(⋯) 시트 전면 개편 — [바로가기] + [객체 액션] 2그룹 공통 골격 (2026-07-18 오더)
 *
 * 규칙 검증:
 * - 객체 없으면 항목 미노출, 시트가 비면 ⋯ 버튼 자체 미노출
 * - 링크 복사 삭제 (공유하기로 통합), 시장 동향은 바로가기 그룹으로
 * - D4·미구현 화면 항목은 라우트 존재로 판정 → 현재는 전부 미노출
 * - 프로필 6종 × 노출/미노출
 */
import { test, expect } from './fixtures.js'
import { mockGemini, mockMarketData, rowsForUrl } from './helpers.js'

const SUPABASE_LISTINGS = 'https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1/listings*'
const MY_DEVICE = 'more-sheet-device'

const LISTING = {
  id: 'aaaaaaaa-bbbb-cccc-dddd-111111111111',
  listing_type: 'seller',
  shop_name: '더보기 테스트 카페',
  category_main: '카페·베이커리', category_sub: '카페·커피전문점', // 업종 재질문 비대상
  address: '서울 마포구 서교동 1-1',
  area: '33',
  deposit: '3000',
  monthly_rent: '200',
  transfer_fee: '2500',
  transfer_type: 'full',
  ai_draft: {},
  review_choices: {},
  edited_texts: {},
  image_urls: [],
  facilities: [],
  status: 'published',
  device_id: MY_DEVICE,
  created_at: new Date().toISOString(),
}

function mockListings(page, rows) {
  return page.route(SUPABASE_LISTINGS, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rowsForUrl(rows, route.request().url())) }))
}

function seedProfile(page, category) {
  return page.addInitScript(([id, cat]) => {
    localStorage.setItem('modu_device_id', id)
    localStorage.setItem('modu_user_profile', JSON.stringify({ category: cat }))
  }, [MY_DEVICE, category])
}

// 로그인 세션을 흉내 — supabase-js가 읽는 localStorage 토큰을 심어 useAuth().user를 채운다
function seedSession(page) {
  const future = Math.floor(Date.now() / 1000) + 3600
  return page.addInitScript((exp) => {
    localStorage.setItem('sb-edcqvmgqskeoegpqxlzy-auth-token', JSON.stringify({
      access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer',
      expires_in: 3600, expires_at: exp,
      user: { id: '5e55a000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test@modu.internal', app_metadata: {}, user_metadata: {} },
    }))
  }, future)
}

test.describe('더보기 시트 — 프로필 6종 노출/미노출', () => {
  test.beforeEach(async ({ page }) => {
    await mockGemini(page)
    await mockMarketData(page)
  })

  test('양도인(매물 보유): 2그룹 구조 — 바로가기(시장 동향) + 매물 관리(공유·수정·숨기기)', async ({ page }) => {
    await seedProfile(page, 'seller')
    await mockListings(page, [LISTING])

    await page.goto('/a7/seller')
    await expect(page.getByText('더보기 테스트 카페')).toBeVisible()

    await page.getByRole('button', { name: '···' }).click()

    // 그룹 라벨
    await expect(page.getByText('바로가기', { exact: true })).toBeVisible()
    await expect(page.getByText('매물 관리', { exact: true })).toBeVisible()
    // 바로가기
    await expect(page.getByText('시장 동향', { exact: true })).toBeVisible()
    // 매물 관리 (published)
    await expect(page.getByText('내 매물 공유하기')).toBeVisible()
    await expect(page.getByText('내 매물 수정하기')).toBeVisible()
    await expect(page.getByText('내 매물 숨기기')).toBeVisible()
    // '거래 완료 처리' 제거 — 거래 종료는 E2 '매물 내리기' 마감 흐름 (close-flow-peer-stats)
    await expect(page.getByText('거래 완료 처리')).toHaveCount(0)
    // 폐기·미구현 항목
    await expect(page.getByText('링크 복사')).toHaveCount(0)
    await expect(page.getByText('시장 동향 보기')).toHaveCount(0) // 옛 라벨 경로 사멸
    // exact — 본문 안내 문구("받은 문의는 메시지 탭에서…")와 구분해 시트 항목만 겨냥
    await expect(page.getByText('받은 문의', { exact: true })).toHaveCount(0) // /messages 라우트 생기면 자동 노출
    await expect(page.getByText('내 매물 공개 전환')).toHaveCount(0) // published 상태에선 숨기기만
  })

  test('양도인 신규(매물 0): ⋯ 버튼 자체 미노출', async ({ page }) => {
    await seedProfile(page, 'seller')
    await mockListings(page, [])

    await page.goto('/a7/seller')
    await expect(page.getByText('양도 준비 중')).toBeVisible()
    await expect(page.getByRole('button', { name: '···' })).toHaveCount(0)
  })

  test('소유주(임대인): 상가 관리 시트 미연결 — ⋯ 미노출', async ({ page }) => {
    await seedProfile(page, 'landlord')
    await mockListings(page, []) // 임대인 홈이 내 상가를 조회 — 빈 결과 mock

    await page.goto('/a7/landlord')
    await expect(page.getByText('상가 관리 중')).toBeVisible() // 0건·의도미상 헤드라인
    await expect(page.getByRole('button', { name: '···' })).toHaveCount(0)
  })

  test('창업자: 관심 목록 화면(/favorites) 개설 → ⋯ 노출 + 관심 목록 항목', async ({ page }) => {
    await seedProfile(page, 'startup')
    await mockListings(page, [])

    await page.goto('/a7/startup')
    await expect(page.getByText('매물·브랜드 검색')).toBeVisible()
    // 라우트 존재(hasRoute)로 자동 노출 — 찜 양방향 신호(2026-09-10)에서 화면이 생겼다
    await page.getByRole('button', { name: '···' }).click()
    await expect(page.getByRole('button', { name: /관심 목록/ }).first()).toBeVisible()
  })

  test('사장님(운영중): 가게 프로필·D4 도입 전 — ⋯ 미노출', async ({ page }) => {
    await seedProfile(page, 'operating')

    await page.goto('/a7/operating')
    await expect(page.getByText('내 가게').first()).toBeVisible()
    await expect(page.getByRole('button', { name: '···' })).toHaveCount(0)
  })

  test('기업회원: 상세 화면(/e2b/:id) 개설 → ⋯ 노출', async ({ page }) => {
    await seedProfile(page, 'business')

    await page.goto('/a7/business')
    await expect(page.getByText('검증됨')).toBeVisible()
    // 기업회원 상세 라우트가 생겨(후기·한마디 칸, 2026-09-12) hasRoute 판정으로 자동 노출
    await expect(page.getByRole('button', { name: '···' })).toHaveCount(1)
  })

  test('방문자(그냥구경): ⋯ = 앱 공유하기 단일 항목', async ({ page }) => {
    await seedProfile(page, 'browsing')
    await mockListings(page, []) // 화제의 매물 조회 — 실 네트워크 차단

    await page.goto('/a7/browsing')
    await expect(page.getByText('자영업자들의 이야기')).toBeVisible()

    await page.getByRole('button', { name: '···' }).click()
    await expect(page.getByText('앱 공유하기')).toBeVisible()
    // 단일 항목 — 그룹 라벨 없음
    await expect(page.getByText('바로가기', { exact: true })).toHaveCount(0)
    await expect(page.getByText('링크 복사')).toHaveCount(0)
  })

  test('로그인 상태: ⋯ 최하단에 로그아웃 노출 → 탭하면 방문자 홈으로 + 세션 정리', async ({ page }) => {
    await seedProfile(page, 'seller')
    await seedSession(page)
    await mockListings(page, [LISTING])
    await page.route('**/auth/v1/logout*', r => r.fulfill({ status: 204, body: '' }))

    await page.goto('/a7/seller')
    await page.getByRole('button', { name: '···' }).click()
    await expect(page.getByTestId('more-logout')).toBeVisible()

    await page.getByTestId('more-logout').click()
    await expect(page).toHaveURL('/a7/browsing')
    // 세션 토큰이 정리됐는지
    const token = await page.evaluate(() => localStorage.getItem('sb-edcqvmgqskeoegpqxlzy-auth-token'))
    expect(token).toBeNull()
  })

  test('비로그인 상태: ⋯에 로그아웃 미노출', async ({ page }) => {
    await seedProfile(page, 'seller')
    await mockListings(page, [LISTING])

    await page.goto('/a7/seller')
    await page.getByRole('button', { name: '···' }).click()
    await expect(page.getByTestId('more-logout')).toHaveCount(0)
  })
})
