/**
 * ModuLoading — 가로형 로고 로딩/스플래시 (2026-12-17 B85 SVG로 교체: BRAND-B-20261217).
 * 제공 가로형 SVG를 그대로 쓰고(필터·재색칠 없음) 호출부의 실제 pending 동안만 천천히 깜빡인다.
 * '동작 줄이기'에서는 움직임이 멈추고 로고만 남는다. 작은 인라인 로딩(28~72px)은 기존대로 ModuSpinner.
 * SVG가 로드되지 않으면 조용히 ModuSpinner 로 내려간다(빈 화면 금지).
 */
import { useState } from 'react'
import { ModuSpinner } from './ModuSpinner'
import ModuArtwork from './ModuArtwork'
import { brandAsset } from '../lib/brandAssets'

export const LOGO_SRC = brandAsset('lockup', 'light').src
export const LOADING_LABEL = '불러오는 중'

export default function ModuLoading({ width = 260, animated = true, label = LOADING_LABEL, variant = 'default', className = '' }) {
  const [failed, setFailed] = useState(false)
  const white = variant === 'white'
  const theme = white ? 'dark' : 'light'
  if (failed) return <ModuSpinner size={Math.min(96, Math.round(width * 0.28))} theme={theme} />
  const height = width / brandAsset('lockup', theme).ratio
  return (
    <div
      className={`modu-loading ${className}`.trim()}
      role="img"
      aria-label={label}
      data-testid="modu-loading"
      data-animated={animated ? 'true' : 'false'}
      style={{ display: 'block', width, maxWidth: '100%' }}
    >
      <ModuArtwork variant="lockup" height={height} theme={theme} aria-hidden="true" className={animated ? 'modu-pending' : ''}
        onError={() => setFailed(true)} />
    </div>
  )
}

/** 정지 로고 — 움직임 없이 로고만 필요한 자리(A2 상단·A6 환영 등) */
export function ModuLockup({ width = 200, transparent = false, white = false, alt = '모두', fallback = null, className = '' }) {
  void transparent
  const [failed, setFailed] = useState(false)
  if (failed) return fallback
  const theme = white ? 'dark' : 'light'
  return (
    <ModuArtwork variant="lockup" theme={theme} height={width / brandAsset('lockup', theme).ratio} label={alt}
      data-testid="modu-lockup" className={className} style={{ display: 'block' }} onError={() => setFailed(true)} />
  )
}

/** 심볼 이미지 — 로고만 들어가는 자리. 색은 B85 고정(밝은/어두운 배경 두 가지) — role 'white' 는 어두운 배경용 */
export function ModuSymbolImage({ size = 44, role = null, alt = '', fallback = null, style = null, className = '' }) {
  const [failed, setFailed] = useState(false)
  if (failed) return fallback
  return (
    <ModuArtwork variant="symbol" theme={role === 'white' ? 'dark' : 'light'} height={size} label={alt}
      aria-hidden={alt ? undefined : 'true'} data-testid="modu-symbol-image" className={className}
      style={{ display: 'block', ...style }} onError={() => setFailed(true)} />
  )
}
