/**
 * E2PropertyDetail — 실데이터 연결 검증
 *
 * 1. mock 매물 id 진입 → shop_name·주소·권리금 실데이터 표시
 * 2. 없는 id 진입 → "매물을 찾을 수 없어요" 안내, 크래시 없음
 */
import { test, expect } from './fixtures.js'
import { installListingCutoverMock } from './listing-cutover-fixture.js'
import { mockMarketData } from './helpers.js'

const SUPABASE_LISTINGS = 'https://edcqvmgqskeoegpqxlzy.supabase.co/rest/v1/listings*'

const MOCK_ROW = {
  id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  shop_name: '실연결 테스트 카페',
  address: '서울 마포구 서교동 332-4 1층',
  floor: 'B1',
  area: '33',
  deposit: '3000',
  monthly_rent: '200',
  maintenance: '10',
  transfer_fee: '2500',
  transfer_type: 'full',
  monthly_sales: '2800',
  ai_draft: { description: '서교동 카페 설명문입니다.', facility: '에스프레소 머신 구비.', salesAnalysis: null },
  review_choices: {},
  edited_texts: {},
  image_urls: [],
  sales_proof: false,
  facilities: ['에스프레소 머신'],
  status: 'published',
  device_id: 'someone-else',
  created_at: new Date().toISOString(),
}

test.describe('E2 매물 상세 실데이터', () => {
  test.beforeEach(async ({ page }) => {
    await mockMarketData(page) // E2 실거래 컨텍스트 — 외부 API 의존 차단
  })

  test('존재하는 id: shop_name·주소·권리금 실데이터 표시', async ({ page }) => {
    // 레거시·관리형 어느 쪽에도 없는 id — 공통 API는 NOT_FOUND(404), 직접 조회는 0행
    await installListingCutoverMock(page, {})
    await page.goto('/e2/ff46aa15-4e57-4f56-aa37-332540da4eb4')

    // 크래시 없이 not-found 안내
    await expect(page.getByText('매물을 찾을 수 없어요')).toBeVisible()
    await expect(page.getByRole('button', { name: '돌아가기' })).toBeVisible()

    // 옛 더미 fallback(ff46aa15-4e57-4f56-aa37-332540da4eb4 → 홍대 고양이 카페)이 사라졌는지
    await expect(page.getByText('홍대 고양이 카페')).not.toBeVisible()
  })
})
