/** 상세 화면 ↔ 공통 매물 API 연결 (E2 양도·E2L 상가·E2B 업체). 프로토콜 목(mock) 검사 — 실서버 검증이 아니다. */
import { test, expect } from './fixtures.js'
import { seedSession } from './helpers.js'
import { installListingCutoverMock, TEST_ACTOR, OTHER_ACTOR } from './listing-cutover-fixture.js'

const ID = 'a50bcb9a-3bdb-49b7-aa35-c26c14c794dc'
const LEGACY_ID = '0b7a3a52-6f55-4c43-9a43-2f1e9c0a1111'
const row = (type = 'seller', extra = {}) => ({
  id: ID, ownerId: TEST_ACTOR, listing_type: type, status: 'published', title: '비공개 자유 제목', shop_name: '공개 금지 상호',
  address: '서울 마포구 서교동 400', business_number: '1234567890', deposit: 0, monthly_rent: 0, transfer_fee: 200, area: 33,
  deal_type: 'both', image_urls: [], revision: 3, updated_at: '2026-12-08T00:00:00Z', ...extra,
})
const PATHS = [['seller', '/e2/'], ['landlord', '/e2l/'], ['business', '/e2b/']]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

for (const [type, path] of PATHS) {
  test(`${type}: 타인 상세는 coarse 공개 DTO만, 직접 문의는 준비 중`, async ({ page }) => {
    await seedSession(page, { id: OTHER_ACTOR })
    const mock = await installListingCutoverMock(page, { actorId: OTHER_ACTOR, rows: [row(type)] })
    await page.goto(path + ID)
    await expect(page.getByRole('heading', { name: /서울 마포구/ })).toBeVisible()
    await expect(page.getByText('공개 금지 상호', { exact: true })).toHaveCount(0)
    await expect(page.getByText('비공개 자유 제목', { exact: true })).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('1234567890')
    await expect(page.getByRole('button', { name: '정보 수정' })).toHaveCount(0)
    await expect(page.getByText('문의 연결을 준비 중이에요.')).toBeVisible()
    expect(mock.commands.some(c => c.operation === 'owner.get')).toBe(true)
    expect(mock.commands.some(c => c.operation === 'public.get')).toBe(true)
    expect(mock.rawWrites).toHaveLength(0)
  })

  test(`${type}: 소유자 상세는 owner.get 전체 행과 정보 수정·상태 변경`, async ({ page }) => {
    await seedSession(page, { id: TEST_ACTOR })
    const mock = await installListingCutoverMock(page, { rows: [row(type)] })
    await page.goto(path + ID)
    await expect(page.getByRole('heading', { name: '비공개 자유 제목' })).toBeVisible()
    await expect(page.getByText('공개 금지 상호', { exact: true })).toBeVisible()
    // 업체는 아직 수정 화면이 없어 [정보 수정]을 노출하지 않는다(미연결 — 보고 대상). 양도·상가는 수정 진입이 있다.
    await expect(page.getByRole('button', { name: '정보 수정' })).toHaveCount(type === 'business' ? 0 : 1)
    expect(mock.commands.some(c => c.operation === 'public.get')).toBe(false)
    expect(mock.rawWrites).toHaveLength(0)
  })

  test(`${type}: 소유자 비공개 전환은 최신 revision·새 requestId로 보내고 다시 읽는다`, async ({ page }) => {
    await seedSession(page, { id: TEST_ACTOR })
    const mock = await installListingCutoverMock(page, { rows: [row(type)] })
    await page.goto(path + ID)
    await page.getByRole('button', { name: '비공개로 전환' }).click()
    await expect(page.getByText(/· 비공개$/)).toBeVisible()
    expect(mock.writes).toHaveLength(1)
    const command = mock.writes[0]
    expect(command).toMatchObject({ operation: 'status', publication: 'hidden', listingId: ID, expectedRevision: 3 })
    expect(command.requestId).toMatch(UUID)
    expect(mock.commands.filter(c => c.operation === 'owner.get').length).toBeGreaterThanOrEqual(2)
    expect(mock.rawWrites).toHaveLength(0)
  })

  test(`${type}: 소유자 삭제는 확인 뒤 deleted 상태 명령을 보낸다`, async ({ page }) => {
    await seedSession(page, { id: TEST_ACTOR })
    const mock = await installListingCutoverMock(page, { rows: [row(type)] })
    page.on('dialog', dialog => dialog.accept())
    await page.goto(path + ID)
    await page.getByRole('button', { name: '삭제', exact: true }).click()
    await expect.poll(() => mock.writes.length).toBe(1)
    expect(mock.writes[0]).toMatchObject({ operation: 'status', publication: 'deleted', expectedRevision: 3 })
    expect(mock.rawWrites).toHaveLength(0)
  })
}

for (const [status, code] of [[401, 'UNAUTHENTICATED'], [503, 'BACKEND_UNAVAILABLE']]) {
  for (const [type, path] of PATHS) {
    test(`${type}: owner.get ${status}는 '없는 매물'이 아니라 다시 시도이고 공개·REST로 우회하지 않는다`, async ({ page }) => {
      await seedSession(page, { id: TEST_ACTOR })
      const mock = await installListingCutoverMock(page, { rows: [row(type)] })
      mock.failNext({ operation: 'owner.get', code, status, persist: true })
      await page.goto(path + ID)
      await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
      await expect(page.getByText(/찾을 수 없어요|찾지 못했어요/)).toHaveCount(0)
      expect(mock.commands.some(c => c.operation === 'public.get')).toBe(false)
      await expect(page.getByText('비공개 자유 제목', { exact: true })).toHaveCount(0)
      expect(mock.rawWrites).toHaveLength(0)
    })
  }
}

test('양도: owner.get 403 뒤 공개 조회가 404면 없는 매물', async ({ page }) => {
  await seedSession(page, { id: OTHER_ACTOR })
  await installListingCutoverMock(page, { actorId: OTHER_ACTOR, rows: [row('seller', { status: 'hidden' })] })
  await page.goto('/e2/' + ID)
  await expect(page.getByText('매물을 찾을 수 없어요')).toBeVisible()
})

test('양도: 다시 시도 버튼이 같은 조회를 다시 한다', async ({ page }) => {
  await seedSession(page, { id: TEST_ACTOR })
  const mock = await installListingCutoverMock(page, { rows: [row('seller')] })
  mock.failNext({ operation: 'owner.get', code: 'BACKEND_UNAVAILABLE', status: 503, persist: true })
  await page.goto('/e2/' + ID)
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
  mock.clearFailures()
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(page.getByRole('heading', { name: '비공개 자유 제목' })).toBeVisible()
})

test('레거시 매물: 비소유자는 마스킹 뷰 행으로 보이고 관리형 화면으로 넘어가지 않는다', async ({ page }) => {
  await seedSession(page, { id: OTHER_ACTOR })
  const legacy = { id: LEGACY_ID, device_id: 'someone-else', user_id: null, listing_type: 'seller', status: 'published', shop_name: '레거시 카페', address: '서울 마포구 합정동 1', category_main: '카페·베이커리', transfer_fee: '3000', deposit: '1000', monthly_rent: '100', area: '20', image_urls: [], created_at: '2026-10-01T00:00:00Z', visibility: 'public' }
  const mock = await installListingCutoverMock(page, { actorId: OTHER_ACTOR, legacyRows: [legacy] })
  const seen = []
  await page.route('**/rest/v1/listings_visible*', route => { seen.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(legacy) }) })
  await page.goto('/e2/' + LEGACY_ID)
  await expect(page.getByText('레거시 카페').first()).toBeVisible()
  await expect(page.getByTestId('managed-listing-view')).toHaveCount(0)
  expect(seen.length).toBeGreaterThan(0)
  expect(mock.commands.some(c => c.operation === 'owner.get')).toBe(false)
})
