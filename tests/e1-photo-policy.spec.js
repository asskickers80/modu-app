/**
 * 매물 사진 정책 (2026-07-19 오더)
 *
 * 1. 하한 폐지(2026-08-03 대표 지시): 내부 3장은 '권장' — 0장도 진행 가능, 유도 문구만
 * 2. 상한: 내부+외부 합산 4장(공통 API 신규 등록 계약, 무료 등급 5장 config보다 엄격) 도달 → 안내 문구 + 추가 차단
 * 3. 외부 사진: 신상 노출 안내 문구 노출 + 품질 규정 안내
 */
import { test, expect } from './fixtures.js'
import { mockGemini, mockMarketData, seedInteriorPhotos } from './helpers.js'

async function gotoPhotoStep(page) {
  await page.goto('/e1/1')
  await page.getByRole('button', { name: /예시/ }).click()
  await page.getByRole('button', { name: /다음.*모두가 초안/ }).click()
  await page.getByRole('button', { name: /^다음$/, timeout: 15_000 }).click()
  await expect(page).toHaveURL('/e1/3')
}

test.describe('매물 사진 정책', () => {
  test.beforeEach(async ({ page }) => {
    await mockGemini(page)
    await mockMarketData(page)
  })

  test('하한 폐지: 내부 0장도 진행 가능 — 권장 유도 문구만, 차단 없음', async ({ page }) => {
    await gotoPhotoStep(page)

    // 0장: 버튼 활성 + 강제 문구 없음, 권장 유도 문구 표시
    await expect(page.getByRole('button', { name: /다음.*완성도/ })).toBeEnabled()
    await expect(page.getByText(/더 올려주세요/)).toHaveCount(0)
    await expect(page.getByText('내부 사진 3장 이상이면 문의가 크게 늘어요')).toBeVisible()
    await expect(page.getByText('권장 3장')).toBeVisible()
    await expect(page.getByText('필수 3장')).toHaveCount(0)

    // 3장: 준비 완료 표시로 전환
    await seedInteriorPhotos(page, 3)
    await expect(page.getByText('내부 사진 준비 완료 ✓')).toBeVisible()
    await page.getByRole('button', { name: /다음.*완성도/ }).click()
    await expect(page).toHaveURL('/e1/4')
  })

  test('하한 폐지: 0장 그대로 다음 단계 진입 가능', async ({ page }) => {
    await gotoPhotoStep(page)
    await page.getByRole('button', { name: /다음.*완성도/ }).click()
    await expect(page).toHaveURL('/e1/4')
  })

  test('상한: 합산 4장 도달 → 안내 문구 + 전체 카운터 4/4', async ({ page }) => {
    await gotoPhotoStep(page)

    // 내부 4장 주입 (합산 상한 도달)
    await seedInteriorPhotos(page, 4)
    await expect(page.getByText('내부 사진 (4장)')).toBeVisible()
    await expect(page.getByText('사진은 최대 4장까지 올릴 수 있어요')).toBeVisible()
    await expect(page.getByText('전체 4/4장')).toBeVisible()
    // 프리미엄 미출시 — 화면에 프리미엄 언급 금지 (정직 원칙)
    await expect(page.getByText(/프리미엄/)).toHaveCount(0)
  })

  test('외부 사진 안내: 신상 노출 문구 + 품질 규정 노출', async ({ page }) => {
    await gotoPhotoStep(page)

    await expect(page.getByText('외부 사진은 가게 위치가 드러날 수 있어요. 조용히 진행하고 싶다면 내부 사진만으로도 충분해요')).toBeVisible()
    await expect(page.getByText(/직접 촬영한 원본 사진만 올려주세요/)).toBeVisible()
    await expect(page.getByText('선택', { exact: true })).toBeVisible()
  })
})
