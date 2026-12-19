// BRAND-REFINE-20261219: preserve the supplied masters; derive only uniform symbol placement.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = 'public/brand/b'
const SYMBOL_HEIGHT = 77
const factor = SYMBOL_HEIGHT / 85
const variants = ['light', 'dark', 'sky-frame', 'dark-sky-frame']
mkdirSync(root + '/refined', { recursive: true })
for (const variant of variants) {
  for (const shape of ['logo', 'stacked']) {
    const file = `modu-${shape}-${variant}.svg`
    const master = readFileSync(root + '/' + file, 'utf8')
    const original = shape === 'logo' ? 'translate(2 9.5) scale(0.7083333333333334)' : 'translate(3 3) scale(1.5)'
    // Horizontal: preserve wordmark position, 15% gap and original viewBox; 77% symbol, center 3% higher.
    // Stacked: same relative scale/raise, horizontal center and wordmark untouched.
    const scale = shape === 'logo' ? SYMBOL_HEIGHT / 120 : 1.5 * factor
    const x = shape === 'logo' ? 100.58333333333333 - 15 - 118 * scale : (183 - 118 * scale) / 2
    const y = shape === 'logo' ? 2 + 50 - 3 - SYMBOL_HEIGHT / 2 : 3 + 90 - 75 * .03 - 120 * scale / 2
    const token = `transform="${original}"`
    if (!master.includes(token) || master.indexOf(token) !== master.lastIndexOf(token)) throw new Error('Unexpected master: ' + file)
    const result = master.replace(token, `transform="translate(${x} ${y}) scale(${scale})"`)
    writeFileSync(root + '/refined/' + file, result)
  }
}
console.log(`8 derived lockups: symbol ${SYMBOL_HEIGHT}/85 scale, optical raise; master paths/wordmark/viewBox unchanged`)
