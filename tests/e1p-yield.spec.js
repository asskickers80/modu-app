/**
 * 매각 상가 수익률 필수화 — 임차 현황 분기 (ORDER-e1p-yield-required-v1)
 * 임차 있음(occupied)/공실(vacant) × 임대/매각/둘다 — 필수 차단·자동계산·라벨 구분.
 */
import { test, expect } from './fixtures.js'
import { mockGemini, agreeListingTerms, seedSession } from './helpers.js'
import { installListingCutoverMock, TEST_ACTOR } from './listing-cutover-fixture.js'

const SUPABASE = 'https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1'
const LISTINGS = `${SUPABASE}/listings*`

test.describe('E1p 매각 수익률 필수·계산·라벨', () => {
  test.beforeEach(async ({ page }) => { await mockGemini(page) })

  // 예시✦로 주소·기본값 채운 뒤 목적을 매각으로 전환 (Daum 외부호출 없이 폼 채움)
  async function seedSaleForm(page) {
    await page.goto('/e1p/1')
    await page.getByRole('button', { name: '예시 ✦' }).click()
    await page.getByRole('button', { name: '매각 상가 자체 매매' }).click() // 매각(둘다와 구분)
  }

  test('매각 필수 차단: 매매가·임차현황 없으면 다음 불가 → 채우면 가능', async ({ page }) => {
    await seedSaleForm(page)
    const next = page.getByRole('button', { name: /다음 — 모두가 초안 작성/ })
    await expect(next).toBeDisabled() // 매매가·occupancy 없음
    await page.getByTestId('sale-price').fill('80000')
    await expect(next).toBeDisabled() // 아직 임차현황 미선택
    await page.getByTestId('occ-occupied').click()
    await expect(next).toBeEnabled() // 매매가+임차현황+보증금/월세(예시값) 모두 충족
  })

  test('임차 있음(occupied): 수익률 자동계산 + "수익률" 라벨', async ({ page }) => {
    await seedSaleForm(page)
    await page.getByTestId('sale-price').fill('80000')
    await page.getByTestId('sale-rent').fill('250')
    await page.getByTestId('occ-occupied').click()
    // 250×12 ÷ 80000 × 100 = 3.75 → 3.8%
    await expect(page.getByTestId('yield-label')).toHaveText('수익률')
    await expect(page.getByTestId('yield-value')).toHaveText('3.8%')
  })

  test('공실(vacant): "예상 수익률" 라벨 + 예상 보증금/월세 표기', async ({ page }) => {
    await seedSaleForm(page)
    // 임차 현황 칩은 "없어요"(공실 단어 미사용 — ORDER-vacancy-word-cleanup)
    await expect(page.getByTestId('occ-vacant')).toContainText('없어요')
    await expect(page.getByTestId('occ-vacant')).not.toContainText('공실')
    await page.getByTestId('occ-vacant').click()
    await expect(page.getByTestId('yield-label')).toHaveText('예상 수익률')
    await expect(page.getByText('예상 보증금')).toBeVisible()
    await expect(page.getByText('예상 월세')).toBeVisible()
  })

  test('임대 단독: 임차현황 선택 없이도 다음 진행(비필수)', async ({ page }) => {
    await page.goto('/e1p/1')
    await page.getByRole('button', { name: '예시 ✦' }).click() // rent 데모(보증금·월세 채움)
    await expect(page.getByRole('button', { name: /다음 — 모두가 초안 작성/ })).toBeEnabled()
  })

  test('저장 payload: occupancy + 자동 cap_rate 기록', async ({ page }) => {
    await seedSession(page, { id: TEST_ACTOR })
    const mock = await installListingCutoverMock(page, { actorId: TEST_ACTOR })
    await seedSaleForm(page)
    await page.getByTestId('sale-price').fill('80000')
    await page.getByTestId('sale-rent').fill('250')
    await page.getByTestId('occ-occupied').click()

    await page.getByRole('button', { name: /다음 — 모두가 초안 작성/ }).click()
    // 소개글(초안+검수 1화면) — ready 후 도면으로 (draft-quality 4단계)
    const step2Next = page.getByRole('button', { name: /다음 — 도면·서류 추가/ })
    await expect(step2Next).toBeEnabled({ timeout: 15000 })
    await step2Next.click()
    await page.getByRole('button', { name: '다음 — 완성도 확인' }).click()
    await agreeListingTerms(page)
    await page.getByRole('button', { name: '상가 공개하기' }).click()
    await page.getByRole('button', { name: /휴대폰 본인인증/ }).click()
    await page.getByRole('button', { name: '대시보드로 이동' }).click({ timeout: 5000 })
    await expect(page).toHaveURL(/\/a7\/landlord/)

    expect(mock.writes).toHaveLength(1)
    const row = mock.writes[0].payload
    expect(mock.writes[0].operation).toBe('create')
    expect(row.occupancy).toBe('occupied')
    expect(row.deal_type).toBe('sale')
    // 공통 API 계약: cap_rate는 폼이 계산한 주장값이라 보내지 않는다(서버가 가격 필드에서 산출). 근거 필드는 숫자 그대로 실린다.
    expect(row).not.toHaveProperty('cap_rate')
    expect(row.sale_price).toBe(80000)
    expect(row.monthly_rent).toBe(250)
  })
})

test.describe('E2L 수익률 라벨 구분', () => {
  const base = {
    id: '3b06dcef-2e3e-4cdd-aa77-43717e05393d', listing_type: 'landlord', deal_type: 'sale', status: 'published',
    address: '서울 마포구 서교동 5', floor: '1층', area: '40',
    sale_price: '80000', cap_rate: 3.8, review_choices: {}, image_urls: [], device_id: 'x',
  }
  function mockOne(page, row) {
    return page.route(LISTINGS, r => r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) })
      : r.fulfill({ status: 204, body: '' }))
  }

  test('occupied → "수익률"', async ({ page }) => {
    await mockOne(page, { ...base, occupancy: 'occupied' })
    await page.goto('/e2l/3b06dcef-2e3e-4cdd-aa77-43717e05393d')
    await expect(page.getByTestId('e2l-yield-label')).toHaveText('수익률')
    await expect(page.getByText('현 임차인 계약 기준 수익률이에요')).toBeVisible()
  })

  test('vacant → "예상 수익률"', async ({ page }) => {
    await mockOne(page, { ...base, occupancy: 'vacant' })
    await page.goto('/e2l/3b06dcef-2e3e-4cdd-aa77-43717e05393d')
    await expect(page.getByTestId('e2l-yield-label')).toHaveText('예상 수익률')
    await expect(page.getByText('예상 시세 기준 수익률이에요')).toBeVisible()
  })
})

// [추가] iOS 소수점 키패드 — 면적은 inputMode=decimal + 소수 저장 무손실
test.describe('면적 소수점 입력', () => {
  test('E1p 면적 33.5 입력 → 저장 payload에 그대로(반올림 없음) + decimal 키패드', async ({ page }) => {
    const { mockGemini, agreeListingTerms } = await import('./helpers.js')
    await mockGemini(page)
    await seedSession(page, { id: TEST_ACTOR })
    const mock = await installListingCutoverMock(page, { actorId: TEST_ACTOR })

    await page.goto('/e1p/1')
    await page.getByRole('button', { name: '예시 ✦' }).click()
    const area = page.locator('input[inputmode="decimal"]')
    await expect(area).toHaveCount(1) // 면적만 decimal — 만원 필드는 numeric 유지
    await area.fill('33.5')
    await page.getByRole('button', { name: /다음 — 모두가 초안 작성/ }).click()
    // 소개글(초안+검수 1화면) — ready 후 도면으로 (draft-quality 4단계)
    const step2Next = page.getByRole('button', { name: /다음 — 도면·서류 추가/ })
    await expect(step2Next).toBeEnabled({ timeout: 15000 })
    await step2Next.click()
    await page.getByRole('button', { name: '다음 — 완성도 확인' }).click()
    await agreeListingTerms(page)
    await page.getByRole('button', { name: '상가 공개하기' }).click()
    await page.getByRole('button', { name: /휴대폰 본인인증/ }).click()
    await page.getByRole('button', { name: '대시보드로 이동' }).click({ timeout: 5000 })
    await expect(page).toHaveURL(/\/a7\/landlord/)

    expect(mock.writes).toHaveLength(1)
    const row = mock.writes[0].payload
    expect(row.area).toBe(33.5) // 공통 API 계약: 명확한 숫자 문자열은 숫자로 정규화 — 소수 반올림 없음
  })
})
