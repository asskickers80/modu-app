/**
 * 전역 Supabase 쓰기 가드
 *
 * 모든 테스트에서 POST/PATCH/DELETE 요청을 기본 차단한다.
 * 실제 쓰기가 필요한 테스트는 page.route()로 명시적 mock을 추가한다.
 * — Playwright는 LIFO 순서로 route를 처리하므로, 나중에 등록된 spec 레벨
 *   route가 이 가드보다 먼저 실행되어 정상적으로 오버라이드된다.
 */
import { test as base, expect } from '@playwright/test'

const SUPABASE = 'https://edcqvmgqskeoegpqxlzy.supabase.co'
// 공통 매물 API (고정 Edge 주소). 브라우저 spec은 요청을 명시적으로 mock해야 한다.
const LISTING_API = `${SUPABASE}/functions/v1/listings-core*`

export const test = base.extend({
  // 'legacy-readiness': 기존 직접 저장 경로를 검사하는 spec — 공개 목록 준비 확인(public.list)만 빈 결과로 통과시키고
  // 나머지 공통 API 요청은 막는다(기본). false는 모든 공통 API 요청을 막는다. 공통 API 동작을 검사하는 spec은 installListingCutoverMock으로 덮어쓴다(LIFO).
  listingCutover: ['legacy-readiness', { option: true }],
  supabaseWriteGuard: [async ({ page, listingCutover }, use) => {
    await page.route(LISTING_API, route => route.fulfill({
      status: 503, contentType: 'application/json',
      body: JSON.stringify({ ok: false, version: 1, error: { code: 'TEST_API_GUARD', message: 'Explicit API mock required' } }),
    }))
    // 소셜 로그인 토큰 교환·프로필 조회 기본 차단 — 실제 카카오/네이버로 나가지 않는다(HOME-ROLE-ENTRY 점검).
    // 콜백을 검사하는 spec은 해당 엔드포인트를 명시 mock한다(LIFO로 이 가드보다 먼저 처리). 화면 이동(navigation)은 막지 않는다.
    await page.route(/\/api\/(kakao|naver)-auth|\/(kauth|kapi|nid|napi)\/|\/\/(kauth|kapi)\.kakao\.com\/|\/\/openapi\.naver\.com\//, route => {
      if (route.request().isNavigationRequest()) return route.fallback()
      console.warn(`[AUTH-GUARD] provider request blocked: ${route.request().method()} ${route.request().url()}`)
      return route.fulfill({ status: 599, contentType: 'application/json', body: JSON.stringify({ error: 'AUTH-GUARD: mock the provider endpoint in this spec.' }) })
    })
    await page.route(`${SUPABASE}/**`, async route => {
      if (['POST', 'PATCH', 'DELETE'].includes(route.request().method())) {
        console.warn(`[DB-GUARD] ${route.request().method()} blocked: ${route.request().url()}`)
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'DB-GUARD: Supabase write blocked. Add page.route() mock in this test.' }),
        })
      } else {
        await route.continue()
      }
    })
    // Supabase Auth 읽기(/auth/v1/user 등)도 명시 mock이 없으면 실서버로 보내지 않는다 — 가짜 세션 토큰이 실제 Auth로 전송되는 것을 막는다.
    // 위 쓰기 가드가 POST를 이미 막으므로 여기선 GET만 처리(LIFO: spec의 명시 mock이 우선). 응답은 가짜 토큰에 대한 실서버 응답과 같은 401.
    await page.route(`${SUPABASE}/auth/v1/**`, route => {
      if (route.request().method() !== 'GET') return route.fallback()
      console.warn(`[AUTH-GUARD] supabase auth read blocked: ${route.request().url().split('?')[0]}`)
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 401, error_code: 'bad_jwt', msg: 'AUTH-GUARD: mock /auth/v1 in this spec.' }) })
    })
    // 이벤트 로깅(events INSERT — logEvent 부수 기록, 화면 곳곳에서 발생) 기본 성공.
    // 쓰기 가드 400이 콘솔 에러로 남는 소음 제거. 이벤트 검증 테스트는 오버라이드(LIFO).
    await page.route(`${SUPABASE}/rest/v1/events*`, route =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
        : route.fallback())
    // "이번 주 한 줄"(양도인·사장님 홈이 항상 GET) 기본 빈 결과 — 신호 없음 상태.
    // 실서버 유출·가짜 세션 401 콘솔 에러 방지. 한 줄 카드 테스트는 오버라이드(LIFO).
    await page.route(`${SUPABASE}/rest/v1/weekly_one_liners*`, route =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
        : route.fallback())
    // 알림 미읽음 조회(벨 — HomeHeaderBar가 5축 홈에서 항상 GET) 기본 빈 결과.
    // 실서버 유출·가짜 세션 401 콘솔 에러 방지. 알림 테스트는 spec에서 오버라이드(LIFO).
    await page.route(`${SUPABASE}/rest/v1/notifications*`, route =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
        : route.fallback())
    // 찜·원장·노출 이력 테이블(2026-09-09~10 오더) — 상세·홈이 진입 시 GET. 기본 빈 결과(LIFO 오버라이드 가능).
    for (const t of ['watchlist', 'watch_notifications', 'listing_owner_messages', 'inquiry_ledger', 'sales_card_impressions', 'reb_market_stats', 'listing_field_sources', 'demand_signals', 'demand_signal_targets', 'price_inquiry_feedback', 'reviews', 'review_appeals', 'listing_reveals', 'vendor_take_invites', 'vendor_takes', 'listing_ask_examples', 'listing_ask_cache', 'ask_question_events', 'ask_question_facts', 'vendor_subscriptions', 'saved_searches', 'search_demand_facts']) {
      await page.route(`${SUPABASE}/rest/v1/${t}*`, route =>
        ['GET', 'HEAD'].includes(route.request().method())
          ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' })
          : route.fallback())
    }
    // 공공데이터·지오코딩 외부 실호출 기본 차단 (헌법: 테스트 외부 API 실호출 금지).
    // dev 서버의 /api/opendata 는 vite 프록시로 실 API에 나가므로 여기서 끊는다.
    // 실데이터 경로 테스트는 spec에서 page.route()로 오버라이드(LIFO).
    await page.route('**/api/opendata/**', route =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.route('**/api/geocode', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lat: null, lng: null }) }))
    await page.route('**/api/nearby-brokers*', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ disabled: true, items: null }) }))
    if (listingCutover === 'legacy-readiness') {
      await page.route(LISTING_API, route => {
        if (route.request().method() === 'OPTIONS') return route.fallback()
        const command = route.request().postDataJSON()
        if (command.operation !== 'public.list') return route.fulfill({
          status: 503, contentType: 'application/json',
          body: JSON.stringify({ ok: false, version: 1, error: { code: 'TEST_API_GUARD', message: 'Explicit write mock required' } }),
        })
        return route.fulfill({ status: 200, contentType: 'application/json',
          body: JSON.stringify({ ok: true, version: 1, operation: 'public.list', rows: [], nextCursor: null }) })
      })
    }
    await use()
  }, { auto: true }],
})

export { expect }
