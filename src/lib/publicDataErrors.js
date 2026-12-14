const messageOf = error => typeof error?.message === 'string' ? error.message : ''

export function isListingsAccessHeld(error) {
  return /permission denied for (?:table )?listings/i.test(messageOf(error))
}

export function isMissingSingleRow(error) {
  // 형식이 잘못된 id(옛 더미 t1 등)는 어떤 매물도 아니다 — 다시 시도할 일이 아니라 없는 매물이다.
  return error?.code === 'INVALID_REQUEST' || (error?.code === 'NOT_FOUND' && error?.status === 404) || error?.code === 'PGRST116' || /(?:contains|result contains) 0 rows/i.test(messageOf(error))
}
