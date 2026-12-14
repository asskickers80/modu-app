/** 목록 화면 ↔ 공통 매물 API 연결 (탐색·내 매물). 프로토콜 목(mock) 검사 — 실서버 검증이 아니다. */
import { test, expect } from './fixtures.js'
import { seedSession } from './helpers.js'
import { installListingCutoverMock, TEST_ACTOR, OTHER_ACTOR } from './listing-cutover-fixture.js'

const MANAGED = 'a50bcb9a-3bdb-49b7-aa35-c26c14c794dc'
const MINE_2 = 'b50bcb9a-3bdb-49b7-aa35-c26c14c794dd'
const LEGACY = '0b7a3a52-6f55-4c43-9a43-2f1e9c0a1111'
const seller = (id, extra = {}) => ({
  id, ownerId: TEST_ACTOR, listing_type: 'seller', status: 'published', title: '비공개 자유 제목', shop_name: '공개 금지 상호',
  address: '서울 마포구 서교동 400', transfer_fee: 200, deposit: 0, monthly_rent: 0, area: 33, image_urls: [], revision: 1, ...extra,
})
const legacyRow = {
  id: LEGACY, listing_type: 'seller', status: 'published', shop_name: '기존 카페', shop_name_public: true, address: '서울 마포구 합정동 1-1',
  transfer_fee: '1500', transfer_type: 'full', image_urls: [], review_choices: {}, created_at: '2026-07-01T00:00:00Z', views: 5, device_id: 'legacy-dev',
}

test('탐색: 관리형(거친 공개) + 기존 자료가 한 목록으로 보이고, 관리형 행의 자유 제목·상호는 새지 않는다', async ({ page }) => {
  const mock = await installListingCutoverMock(page, { rows: [seller(MANAGED)], legacyRows: [legacyRow] })
  await page.goto('/explore')
  await expect(page.getByText('기존 카페')).toBeVisible()
  await expect(page.getByText('매물 2건')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('공개 금지 상호')
  await expect(page.locator('body')).not.toContainText('비공개 자유 제목')
  expect(mock.commands.some(c => c.operation === 'public.list')).toBe(true)
  expect(mock.rawWrites).toHaveLength(0)
})

test('탐색: 관리형 행이 섞이면 완성도·최신·관심 정렬은 감추고 기본순만 남긴다', async ({ page }) => {
  await installListingCutoverMock(page, { rows: [seller(MANAGED)], legacyRows: [legacyRow] })
  await page.goto('/explore')
  await expect(page.getByText('매물 2건')).toBeVisible()
  await page.getByRole('button', { name: /필터/ }).click()
  await expect(page.getByRole('button', { name: '기본순' })).toBeVisible()
  for (const hidden of ['완성도순', '최신순', '관심 많은 순']) await expect(page.getByRole('button', { name: hidden, exact: true })).toHaveCount(0)
})

test('탐색: 공통 API 조회 실패는 정상 0건이 아니다 — 오류 안내, 완화 카드 없음, 직접 조회 우회 없음', async ({ page }) => {
  const mock = await installListingCutoverMock(page, { rows: [seller(MANAGED)], legacyRows: [legacyRow] })
  mock.failNext({ operation: 'public.list', code: 'BACKEND_UNAVAILABLE', status: 503 })
  mock.failNext({ operation: 'public.list', code: 'BACKEND_UNAVAILABLE', status: 503 })
  await page.goto('/explore')
  await expect(page.getByTestId('explore-load-error')).toBeVisible()
  await expect(page.getByText('기존 카페')).toHaveCount(0)
  await expect(page.getByText('필터 초기화')).toHaveCount(0)
})

test('내 매물: 로그인 본인의 관리형 매물이 owner.list로 보이고 타인 행은 없다', async ({ page }) => {
  await seedSession(page, { id: TEST_ACTOR })
  const mock = await installListingCutoverMock(page, {
    rows: [seller(MANAGED), seller(MINE_2, { title: '두번째', ownerId: OTHER_ACTOR })],
  })
  await page.goto('/my/listings')
  await expect(page.getByTestId(`my-listing-row-${MANAGED}`)).toBeVisible()
  await expect(page.getByTestId(`my-listing-row-${MINE_2}`)).toHaveCount(0)
  expect(mock.commands.some(c => c.operation === 'owner.list')).toBe(true)
  expect(mock.rawWrites).toHaveLength(0)
})

test('내 매물: owner.list 실패는 "등록한 매물 없음"이 아니라 오류 안내 + 다시 시도', async ({ page }) => {
  await seedSession(page, { id: TEST_ACTOR })
  const mock = await installListingCutoverMock(page, { rows: [seller(MANAGED)] })
  for (let i = 0; i < 6; i++) mock.failNext({ operation: 'owner.list', code: 'BACKEND_UNAVAILABLE', status: 503 }) // 세션 확정 전후 재조회까지 모두 실패
  await page.goto('/my/listings')
  await expect(page.getByRole('alert')).toContainText('불러오지 못했어요')
  await expect(page.getByText('아직 등록한 매물이 없어요')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
  await expect(page.getByTestId(`my-listing-row-${MANAGED}`)).toHaveCount(0)
})
