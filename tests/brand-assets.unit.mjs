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
      assert.match(a.src, new RegExp(`^/brand/b/${variant === 'symbol' ? '' : 'refined/'}modu-${variant === 'lockup' ? 'logo' : variant}-${theme}\\.svg\\?v=${BRAND_ASSET_VERSION}$`))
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

test('BRAND-REFINE-20261219 — 파생 8개는 원본과 첫 심볼 transform 한 곳만 다르고 심볼 80/85·중심 −3%(글자높이 비율)', () => {
  assert.equal(BRAND_ASSET_VERSION, '20261219-b2')
  const num = '(-?[\\d.]+)'
  for (const variant of ['light', 'dark', 'sky-frame', 'dark-sky-frame']) {
    for (const shape of ['logo', 'stacked']) {
      const name = `modu-${shape}-${variant}.svg`
      const master = read('public/brand/b/' + name).toString()
      const refined = read('public/brand/b/refined/' + name).toString()
      const t = new RegExp(`transform="translate\\(${num} ${num}\\) scale\\(${num}\\)"`)
      const tm = master.match(t), tr = refined.match(t)
      assert.ok(tm && tr, name)
      // 첫 transform 하나만 바꾼 결과와 같아야 한다(글자·path·stroke·viewBox·컨테이너 동일)
      assert.equal(master.replace(tm[0], tr[0]), refined, name + ' 차이는 transform 하나')
      const [, mx, my, ms] = tm.map(Number), [, rx, ry, rs] = tr.map(Number)
      if (shape === 'logo') {
        assert.ok(Math.abs(rs / ms - 80 / 85) < 1e-9, '가로형 심볼 배율 80/85')
        // 글자 전체 높이 100 기준: 심볼 높이 85→80, 중심 변화량/글자높이 = −0.03 (px 아닌 비율)
        assert.ok(Math.abs(120 * ms - 85) < 1e-9 && Math.abs(120 * rs - 80) < 1e-9, '심볼 높이 85→80')
        const delta = (ry + 60 * rs) - (my + 60 * ms)
        assert.ok(Math.abs(delta / 100 + 0.03) < 1e-9, '중심 −0.03 × 글자높이')
      } else {
        assert.ok(Math.abs(rs / ms - 80 / 85) < 1e-9, '세로형 심볼 배율 80/85')
        assert.ok(Math.abs((rx + 118 * rs / 2) - 91.5) < 1e-6, '세로형 가로 중앙 유지')
      }
    }
  }
})
