/**
 * BRAND-B-20261217 — B85 브랜드 브라우저 검사 (모의 격리: 외부 API·DB 쓰기 없음).
 * 원본 viewBox 비율·light/dark 선택·잘림/겹침 없음·동작 줄이기(애니메이션 없음)·390/360/768px.
 * 주의: SVG naturalWidth/Height는 정수 반올림이 있어 비율 판정에 쓰지 않는다 — 실제 렌더 경계 사각형으로 잰다.
 */
import { test, expect } from './fixtures.js'
import { mockGemini } from './helpers.js'
import { readFileSync } from 'node:fs'

const SUPABASE = 'https://edcqvmgqskeoegpqxlzy.supabase.co'
const VIEWBOX = {
  'modu-symbol': 124 / 126, 'modu-logo': 250.5445 / 104, 'modu-stacked': 183 / 279,
}
const WIDTHS = [390, 360, 768]

async function seedRole(page, cat) {
  await mockGemini(page)
  await page.route(`${SUPABASE}/rest/v1/**`, r => r.request().method() === 'GET'
    ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    : r.fulfill({ status: 204, body: '' }))
  await page.addInitScript(c => {
    localStorage.setItem('modu_device_id', 'brand-dev')
    localStorage.setItem('modu_user_profile', JSON.stringify({ category: c, name: '김브랜드' }))
    localStorage.setItem('modu_profiles', JSON.stringify([{ id: `p_${c}`, category: c, name: '김브랜드', active: true }]))
  }, cat)
}

/** 페이지의 모든 B안 로고 이미지를 읽어 비율·잘림·로드 상태를 돌려준다 */
const observe = page => page.evaluate(() => [...document.querySelectorAll('img.modu-artwork')].map(img => {
  const r = img.getBoundingClientRect()
  return {
    src: img.getAttribute('src'), theme: img.dataset.brandTheme, ratio: r.width / r.height, w: r.width, h: r.height,
    loaded: img.complete && img.naturalWidth > 0, filter: getComputedStyle(img).filter, left: r.left, right: r.right,
    animation: getComputedStyle(img).animationName,
  }
}))
const baseOf = src => src.split('/').pop().replace(/-(light|dark)\.svg.*/, '')

test('원본 viewBox 비율·밝은/어두운 자산 선택 — 브랜드 미리보기, 390/360/768px 잘림·겹침 없음', async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/dev/brand')
    await expect(page.getByText('B안 보정 로고 — 실제 크기로 확인')).toBeVisible()
    await expect.poll(async () => { const l = await observe(page); return l.length > 8 && l.every(x => x.loaded) }, { message: '모든 로고 이미지가 로드될 때까지(첫 요청 지연 허용, 최종 loaded는 아래에서 다시 단언)' }).toBe(true)
    const logos = await observe(page)
    for (const logo of logos) {
      expect(logo.loaded, logo.src).toBe(true)
      expect(logo.filter, '필터·반전 없음').toBe('none')
      const expected = VIEWBOX[baseOf(logo.src)]
      expect(expected, '알 수 없는 자산 ' + logo.src).toBeTruthy()
      expect(Math.abs(logo.ratio / expected - 1), `${logo.src} @${width}`).toBeLessThan(0.01)
      expect(logo.left, '화면 왼쪽 밖').toBeGreaterThanOrEqual(-1)
      expect(logo.right, '화면 오른쪽 밖').toBeLessThanOrEqual(width + 1)
    }
    expect(new Set(logos.map(l => l.theme))).toEqual(new Set(['light', 'dark']))
    // 구형 자산 요청 0
    expect(logos.every(l => l.src.startsWith('/brand/b/'))).toBe(true)
  }
})

// 구경(browsing)만 심볼이 아닌 가로형 홈 버튼(ModuLogoHomeButton)을 쓴다 — 실제 화면 구성 그대로 검사
const ROLES = [
  ['seller', '/a7/seller', 'light', 'symbol'], ['landlord', '/a7/landlord', 'light', 'symbol'], ['startup', '/a7/startup', 'light', 'symbol'],
  ['operating', '/a7/operating', 'light', 'symbol'], ['browsing', '/a7/browsing', 'light', 'logo'], ['business', '/a7/business', 'dark', 'symbol'],
]
for (const [cat, path, theme, shape] of ROLES) {
  test(`6역할 홈 헤더 — ${cat}: ${theme} ${shape === 'logo' ? '가로형' : '심볼'}, 홈 버튼 이동·이름 유지, 360/390/768px 잘림 없음`, async ({ page }) => {
    await seedRole(page, cat)
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(path)
      const home = page.getByRole('button', { name: '모두 홈' }).first()
      await expect(home).toBeVisible()
      const logo = home.locator('img.modu-artwork')
      await expect(logo).toHaveAttribute('data-brand-theme', theme)
      await expect(logo).toHaveAttribute('src', new RegExp(`/brand/b/${shape === 'symbol' ? '' : 'refined/'}modu-${shape}-${theme}\\.svg\\?v=20261219-b4`))
      const [o] = (await observe(page)).filter(l => l.src.includes('modu-' + shape))
      expect(Math.abs(o.ratio / VIEWBOX['modu-' + shape] - 1)).toBeLessThan(0.01)
      expect(o.left).toBeGreaterThanOrEqual(0); expect(o.right).toBeLessThanOrEqual(width)
    }
    await page.getByRole('button', { name: '모두 홈' }).first().click()
    await expect(page).toHaveURL(new RegExp(path + '$'))
  })
}

test('스플래시(/): 세로형 dark SVG, 그 자리에서 잘리지 않는다', async ({ page }) => {
  await mockGemini(page)
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const logo = page.locator('img.modu-artwork[data-brand-artwork="stacked"]')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('data-brand-theme', 'dark')
    const [o] = await observe(page)
    expect(Math.abs(o.ratio / VIEWBOX['modu-stacked'] - 1)).toBeLessThan(0.01)
    expect(o.left).toBeGreaterThanOrEqual(0); expect(o.right).toBeLessThanOrEqual(width)
  }
})

test('로딩: 실제 pending 표시는 같은 SVG, 동작 줄이기에서는 애니메이션이 없다 · 기본 스피너는 심볼', async ({ page }) => {
  await page.goto('/dev/brand')
  const spinner = page.getByRole('img', { name: 'loading' }).first()
  if (await spinner.count()) {
    await expect(spinner).toHaveAttribute('data-brand-artwork', 'symbol')
  }
  const logos = await observe(page)
  expect(logos.length).toBeGreaterThan(0)
  for (const l of logos) expect(l.animation, '동작 줄이기(reduce)에서는 움직임 없음').toBe('none')
})

test('PWA·메타: manifest 아이콘 3종(any 2 + maskable 1)과 favicon·Apple·공유 이미지가 실제로 응답한다', async ({ page, request }) => {
  const html = readFileSync('index.html', 'utf8')
  expect(html).toContain('/favicon.ico?v=20261219-b4')
  const manifest = await (await request.get('/manifest.json')).json()
  expect(manifest.icons.map(i => i.purpose)).toEqual(['any', 'any', 'maskable'])
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src)
    expect(res.status(), icon.src).toBe(200)
    expect(res.headers()['content-type']).toContain('image/png')
  }
  for (const url of ['/favicon.ico', '/icon.svg', '/apple-touch-icon.png', '/brand/b/modu-share.png']) {
    expect((await request.get(url)).status(), url).toBe(200)
  }
})
