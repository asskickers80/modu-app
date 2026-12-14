import { listingClient } from './listingClient.js'

/** 폐업 확인 3택 — 폐업 감지 배치가 내린 기존 개발 자료(레거시)에만 있는 처리다.
 * 관리형 자료에는 이 표식이 없으므로 조용히 대체하지 않고 오류로 돌려준다.
 * 상태 변경 → 처리 시각 기록 순서: 상태가 바뀌지 않은 채 '처리됨'만 남지 않게 한다. */
export async function updateLegacyClosure(id, patch) {
  try {
    const found = await listingClient.identifySource(id)
    if (found.source !== 'legacy') throw new Error('현재 자료에서는 이 처리를 사용할 수 없어요.')
    const { status, ...rest } = patch
    if (status !== undefined) await listingClient.updateStatus(id, status)
    if (Object.keys(rest).length) await listingClient.updateFields(id, rest)
    return { error: null }
  } catch (error) { return { error } }
}
