/**
 * ModuSpinner — 로딩 표시 (2026-12-17 B85 심볼/가로형 SVG로 교체: BRAND-B-20261217).
 * 호출부(실제 pending 상태)가 수명을 정한다 — 이 컴포넌트에 완료 타이머는 없다.
 * 같은 SVG가 천천히 깜빡이며, 기기에서 '동작 줄이기'를 켜면 애니메이션이 멈춘다(별도 정지 이미지 없음).
 * 접근성 이름은 기존과 같은 'loading' — 로딩 회귀 테스트가 이 이름을 고정한다.
 *
 *   <ModuSpinner />                     // 밝은 배경용 심볼(기본). 가로형은 variant="lockup"을 명시한다
 *   <ModuSpinner color="#FFFFFF" />     // 어두운/컬러 배경용(dark 자산) — 옛 호출부 호환
 */
import { useSyncExternalStore } from 'react'
import ModuArtwork from './ModuArtwork'

const query = '(prefers-reduced-motion: reduce)'
function subscribe(callback) {
  const media = window.matchMedia(query)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const motionReduced = () => window.matchMedia(query).matches
const serverSnapshot = () => true

const isWhite = c => typeof c === 'string' && /^(#fff(fff)?|white)$/i.test(c.trim())

export function ModuSpinner({ size = 108, variant = 'symbol', theme, color, className = '', highlight, speed, ...props }) {
  void highlight; void speed
  const reduced = useSyncExternalStore(subscribe, motionReduced, serverSnapshot)
  return (
    <ModuArtwork variant={variant} height={size} theme={theme ?? (isWhite(color) ? 'dark' : 'light')}
      label="loading" className={`modu-spinner ${className}`.trim()} data-reduced-motion={reduced} {...props} />
  )
}

export default ModuSpinner
