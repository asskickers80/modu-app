import sharp from 'sharp'
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'

// The uploaded master is immutable. Platform masking gets a square background
// and a separate uniformly scaled maskable foreground inside the 80% safe circle.
const source = readFileSync('public/brand/b/modu-app-icon.svg', 'utf8')
const opening = source.slice(0, source.indexOf('>') + 1)
const body = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'))
const foreground = body.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<rect\b[^>]*\/>/, '')
const square = `${opening}<title>모두 앱 아이콘</title><rect width="512" height="512" fill="#103B52"/>${foreground}</svg>`
const maskable = `${opening}<title>모두 설치 아이콘</title><rect width="512" height="512" fill="#103B52"/><g transform="translate(256 256) scale(0.84) translate(-256 -256)">${foreground}</g></svg>`
writeFileSync('public/brand/b/modu-platform-icon.svg', square)
writeFileSync('public/brand/b/modu-maskable-icon.svg', maskable)
writeFileSync('public/icon.svg', square)
writeFileSync('public/favicon.svg', square)
for (const size of [16, 32, 48, 64, 96, 180, 192, 512]) {
  const output = `public/brand/b/icon-${size}.png`
  await sharp(Buffer.from(square)).resize(size, size).png().toFile(output)
}
for (const [size, target] of [[192, 'public/icon-192.png'], [512, 'public/icon-512.png'], [180, 'public/apple-touch-icon.png'], [32, 'public/favicon-32.png']]) copyFileSync(`public/brand/b/icon-${size}.png`, target)
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile('public/icon-maskable-512.png')
const sizes = [16, 32, 48], parts = sizes.map(size => readFileSync(`public/brand/b/icon-${size}.png`))
const header = Buffer.alloc(6 + sizes.length * 16)
header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4)
let offset = header.length
for (const [index, size] of sizes.entries()) {
  const at = 6 + index * 16
  header[at] = size; header[at + 1] = size
  header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6)
  header.writeUInt32LE(parts[index].length, at + 8); header.writeUInt32LE(offset, at + 12)
  offset += parts[index].length
}
writeFileSync('public/favicon.ico', Buffer.concat([header, ...parts]))
const logo = readFileSync('public/brand/b/refined/modu-logo-light.svg')
const share = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" preserveAspectRatio="xMidYMid meet"><rect width="1200" height="630" fill="#F4F8FE"/><image href="data:image/svg+xml;base64,${logo.toString('base64')}" x="300" y="190.47" width="600" height="249.06" preserveAspectRatio="xMidYMid meet"/></svg>`
writeFileSync('public/brand/b/modu-share.svg', share)
await sharp(Buffer.from(share)).png().toFile('public/brand/b/modu-share.png')
console.log('Shared SVG → icons unchanged; refined lockup OG generated; supplied masters preserved.')
