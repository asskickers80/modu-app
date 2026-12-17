// BRAND-B-20261217 — B85 브랜드 자산 단위 검사 (원본 해시·해석기·플랫폼 아이콘·메타). 외부 호출 없음.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { brandAsset, BRAND_ASSETS, BRAND_ASSET_VERSION } from '../src/lib/brandAssets.js'

const root = new URL('../', import.meta.url)
const read = p => readFileSync(new URL(p, root))

test('제공 SVG 14개가 바이트 그대로 보존된다(해시 고정) · viewBox와 preserveAspectRatio 유지', () => {
  const manifest = JSON.parse(read('docs/brand-b/source-manifest.json'))
  assert.equal(manifest.length, 14)
  for (const item of manifest) {
    const data = read('public/brand/b/' + item.file)
    assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256, item.file)
    assert.match(data.toString(), /viewBox="[^"]+"/, item.file)
    assert.match(data.toString(), /preserveAspectRatio="xMidYMid meet"/, item.file)
  }
})

test('해석기는 고정 자산만 고른다 — 임의 variant 거부·재색칠 없음·비율은 원본 viewBox', () => {
  for (const [variant, shape] of Object.entries(BRAND_ASSETS)) {
    for (const theme of ['light', 'dark']) {
      const a = brandAsset(variant, theme)
      assert.equal(a.ratio, shape.width / shape.height)
      assert.match(a.src, new RegExp(`^/brand/b/modu-${variant === 'lockup' ? 'logo' : variant}-${theme}\\.svg\\?v=${BRAND_ASSET_VERSION}$`))
      const box = read(a.src.split('?')[0].slice(1).replace(/^/, 'public/')).toString().match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
      assert.ok(box, a.src)
      assert.ok(Math.abs(Number(box[1]) / Number(box[2]) - a.ratio) < 0.0005, `${a.src} 비율`)
    }
  }
  assert.throws(() => brandAsset('other'))
})

test('플랫폼 아이콘: 불투명 정사각 배경, 흰 전경은 maskable 안전원(80%) 안, ICO 3종', async () => {
  const source = read('public/brand/b/modu-platform-icon.svg').toString()
  assert.doesNotMatch(source, /<rect[^>]+rx=/)
  const { data, info } = await sharp(read('public/icon-maskable-512.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.equal(info.width, 512); assert.equal(info.height, 512)
  let white = 0
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const i = (y * 512 + x) * 4
    assert.equal(data[i + 3], 255)
    if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) { white++; assert.ok(Math.hypot(x - 255.5, y - 255.5) <= 204.8) }
  }
  assert.ok(white > 5000)
  for (const size of [16, 32, 48, 64, 96, 180, 192, 512]) {
    const m = await sharp(read('public/brand/b/icon-' + size + '.png')).metadata()
    assert.equal(m.width, size); assert.equal(m.height, size)
  }
  const ico = read('public/favicon.ico')
  assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt16LE(4), 3)
})

test('메타·manifest 버전과 공유 이미지, 구형 자산·필터 부재', async () => {
  const html = read('index.html').toString(), manifest = JSON.parse(read('public/manifest.json'))
  assert.ok(html.includes(BRAND_ASSET_VERSION)); assert.match(html, /og:image/); assert.match(html, /twitter:image/)
  assert.equal(manifest.icons.filter(x => x.purpose === 'maskable').length, 1)
  assert.ok(manifest.icons.every(x => x.src.includes(BRAND_ASSET_VERSION)))
  assert.equal(manifest.name, '모두(modu)')                // 앱 이름·색은 보존
  const m = await sharp(read('public/brand/b/modu-share.png')).metadata()
  assert.equal(m.width, 1200); assert.equal(m.height, 630)
  for (const old of ['logo.png', 'logo-white.png', 'logo-transparent.png', 'modu-logo.png', 'modu-loading.gif', 'symbol.png', 'symbol-white.png']) {
    assert.ok(!existsSync(new URL('public/brand/' + old, root)), old)
    assert.ok(existsSync(new URL('docs/brand-b/archive/brand/' + old, root)), old + ' 보관본')   // 롤백용 보관
  }
  const renderer = read('src/components/ModuArtwork.jsx').toString()
  assert.doesNotMatch(renderer, /feColorMatrix|feComposite|<filter|modu-logo\.png|modu-loading\.gif|scaleX|scaleY/)
})
