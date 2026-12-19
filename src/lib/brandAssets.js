export const BRAND_ASSET_VERSION = '20261219-b4'
export const BRAND_WORDMARK_SOURCE = 'supplied-provisional-vector'
export const BRAND_ASSETS = Object.freeze({
  symbol: Object.freeze({ width: 124, height: 126, file: 'modu-symbol' }),
  lockup: Object.freeze({ width: 250.5445, height: 104, file: 'modu-logo' }),
  stacked: Object.freeze({ width: 183, height: 279, file: 'modu-stacked' }),
})
export function brandAsset(variant = 'symbol', theme = 'light') {
  const normal = variant.replace(/^loading-/, '')
  const asset = BRAND_ASSETS[normal]
  if (!asset) throw new Error('Unknown brand variant: ' + variant)
  const tone = theme === 'dark' ? 'dark' : 'light'
  return { ...asset, ratio: asset.width / asset.height, src: '/brand/b/' + (normal === 'symbol' ? '' : 'refined/') + asset.file + '-' + tone + '.svg?v=' + BRAND_ASSET_VERSION, theme: tone }
}
