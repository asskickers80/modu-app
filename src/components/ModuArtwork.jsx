import { brandAsset, BRAND_ASSET_VERSION, BRAND_WORDMARK_SOURCE } from '../lib/brandAssets'
import '../styles/brand.css'

// Use the supplied SVG as one immutable lockup. No split slots, filters or recoloring.
export default function ModuArtwork({ variant = 'symbol', height = 64, theme = 'light', label = '모두', className = '', style, ...props }) {
  const artwork = brandAsset(variant, theme)
  const forwarded = { ...props }
  for (const key of ['color', 'highlight', 'outline', 'outlineWidth', 'outlineOpacity', 'speed', 'width']) delete forwarded[key]
  return (
    <img
      src={artwork.src} width={height * artwork.ratio} height={height}
      alt={forwarded['aria-hidden'] ? '' : label} role="img" draggable={false}
      className={('modu-artwork ' + className).trim()}
      style={{ '--modu-artwork-height': height + 'px', '--modu-artwork-ratio': artwork.ratio, ...style }}
      data-brand-artwork={variant} data-brand-theme={artwork.theme}
      data-brand-version={BRAND_ASSET_VERSION} data-brand-wordmark={BRAND_WORDMARK_SOURCE}
      {...forwarded}
    />
  )
}
