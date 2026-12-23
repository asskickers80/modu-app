import { homeEntryRole, readHomeRoleEntry, homeRoleEntryHref } from './homeRoleEntry'
import { supabase, getDeviceId } from './supabase'
import { saveConsents, REQUIRED, OPTIONAL } from './consents'
import { promoteLocalDraftOnLogin } from './listingDraft'
import { draftPayload } from '../screens/e1/draftPayload'
import {
  saveProfile, getProfileRaw, getProfiles, registerPendingRoles, buildMergedProfiles,
  normalizeProfileData, mergeProfileData,
} from './userProfile'
import { installAuthBackFloor } from './authBackGuard'
import { consumePendingSavedSearch } from './savedSearch'

export const DEST_MAP = {
  seller:    '/a7/seller',
  landlord:  '/a7/landlord',
  startup:   '/a7/startup',
  operating: '/a7/operating',
  business:  '/a7/business',
  browsing:  '/a7/browsing',
}

/**
 * 로그인 후 이동 목적지.
 * 방문자가 행동(문의 등) 시점에 가입한 경우, 원래 보던 화면(returnTo)으로 되돌린다.
 * returnTo가 없으면 역할별 대시보드(fallback)로.
 */
function loginDest(fallback) {
  try {
    const rt = localStorage.getItem('modu_return_to')
    if (rt) { localStorage.removeItem('modu_return_to'); return rt }
  } catch (_) {}
  return fallback
}

/**
 * 로그인 성공 후 공통 후처리.
 * 1) device_id 기반 데이터를 auth user_id로 귀속 시도
 * 2) profiles 체크 → 기존: 복원 / 신규: 생성
 * 3) 대시보드로 이동 (navigate 함수를 받아 실행)
 */

/**
 * 로그인 완료 시 동의 기록 (ORDER-key-proxy-account-deletion B-4).
 * 필수 2종은 가입 진행 자체가 동의이므로 항상 기록하고, 선택 2종은 가입 화면에서
 * 체크한 것만 기록한다. 테이블 미생성·실패는 삼킨다 — 로그인을 막지 않는다.
 */
function recordConsentsOnLogin() {
  let optional = []
  try {
    optional = JSON.parse(localStorage.getItem('modu_optional_consents') ?? '[]')
    localStorage.removeItem('modu_optional_consents')
  } catch (_) {}
  const types = [...REQUIRED, ...(Array.isArray(optional) ? optional.filter(t => OPTIONAL.includes(t)) : [])]
  saveConsents(types)
}

export async function finishLogin({ user, navigate, category, extraProfileFields = {}, roleEntry = null }) {
  const homeRole = homeEntryRole(roleEntry) || readHomeRoleEntry()
  if (homeRole) {
    localStorage.removeItem('modu_auth_intent')
    navigate(homeRoleEntryHref(homeRole), { replace: true })
    return // The home-entry page reads the current account; no legacy merge or role writes.
  }
  // 가입/로그인 의도 플래그 정리 — 소셜 콜백은 이미 소비했고, 이메일·개발용 경로는 여기서 지운다
  localStorage.removeItem('modu_auth_intent')
  // 동의 기록 — 필수(약관·개인정보) + 가입 화면에서 체크한 선택 동의.
  // 병합 지점은 finishLogin 하나로 유지한다(다른 곳에 새 지점을 만들지 않는다).
  recordConsentsOnLogin()
  // 비로그인 중 만든 등록 초안을 서버로 승계 (작업 D-4).
  // 비로그인은 anon key로 draft가 읽히면 안 돼 서버에 두지 않았고, 여기서 올린다.
  promoteLocalDraftOnLogin(draftPayload)
  // 계정 기준 기기 ID 동기화 — 어느 브라우저에서 로그인해도 매물·메시지가 동일하게 보이도록
  await syncCanonicalDeviceId()
  // device_id → user_id 귀속 (user_id 컬럼이 없으면 조용히 skip)
  await migrateDeviceId(user.id)
  // 로그인 전에 누른 '이 조건 새 매물 알림' 이어서 저장 (2026-09-21 파트 B3)
  try { await consumePendingSavedSearch() } catch (_) {}

  const { data: existing } = await supabase
    .from('profiles')
    .select('category, nickname, profile_data')
    .eq('id', user.id)
    .maybeSingle()

  // 온보딩을 방금 거쳐 온 경우의 답변 (A4에서 보관) — 기존 계정 로그인이어도 버리지 않는다
  let onboardingAnswers = null
  try { onboardingAnswers = JSON.parse(localStorage.getItem('modu_onboarding_answers')) } catch (_) {}
  localStorage.removeItem('modu_onboarding_answers')

  if (existing) {
    // ── 멀티프로필 합집합 병합 (덮어쓰기 금지) ──
    // 계정에 저장된 역할 목록(profile_data.roles) + 단수 category + 온보딩 선택 + 합류 선택(pending)을 전부 모은다.
    let pendingRaw = []
    try { pendingRaw = JSON.parse(localStorage.getItem('modu_pending_roles')) ?? [] } catch (_) {}
    localStorage.removeItem('modu_pending_roles')

    const { profiles, activeCat, roles } = buildMergedProfiles({
      existingCategory: existing.category,
      serverRoles: existing.profile_data?.roles,
      nickname: existing.nickname,
      onboardingCategory: onboardingAnswers?.category ?? null,
      pendingRaw,
    })
    try { localStorage.setItem('modu_profiles', JSON.stringify(profiles)) } catch (_) {}

    // 활성 역할로 로컬 프로필 세팅 (온보딩 답변이 있으면 축 라우팅 병합 — profile-data-split)
    // 레거시 flat 서버 데이터는 계정 활성 축 기준으로 정규화(마이그레이션 SQL과 동일 기준)
    const mergedData = mergeProfileData(
      normalizeProfileData(existing.profile_data, existing.category), onboardingAnswers)
    mergedData.roles = roles
    saveProfile({ ...mergedData, name: existing.nickname, category: activeCat })

    // 서버 영속: profile_data.roles에 합집합 목록 저장(어느 브라우저에서 로그인해도 전 프로필 복원)
    try {
      const activeBiz = mergedData.roleData?.[activeCat] ?? mergedData // 전용 컬럼은 활성 축 기준
      await supabase.from('profiles').update({
        profile_data: mergedData,
        category: activeCat,
        category_main: activeBiz.category_main ?? null,
        category_sub: activeBiz.category_sub ?? null,
        ksic_code: activeBiz.ksic_code ?? null,
      }).eq('id', user.id)
    } catch (_) {}

    navigate(loginDest(DEST_MAP[activeCat] ?? '/a2'), { replace: true })
    installAuthBackFloor() // 히스토리의 kauth/nid 잔존 항목으로 뒤로가기 재진입 차단
    return
  }

  // 신규 유저
  const cat = localStorage.getItem('modu_pending_category') ?? category
  localStorage.removeItem('modu_pending_category')

  // 온보딩 답변(A3: region·status 등)을 병합 — 카카오 왕복 등으로 로컬 프로필이 비어도
  // state→localStorage로 생존한 onboardingAnswers가 홈 개인화(profile.status) 진실의 원천을 채운다.
  // 대상 3축 답변은 roleData[축]으로 라우팅, 로컬 레거시 flat은 활성 축 기준 정규화 (profile-data-split)
  const rawLocal = getProfileRaw()
  const profileData = mergeProfileData(normalizeProfileData(rawLocal, rawLocal.category), onboardingAnswers)
  delete profileData.name

  // extraProfileFields의 nickname이 있으면 우선 사용, 없으면 로컬 프로필 이름
  const { nickname: extraNickname, ...otherExtraFields } = extraProfileFields
  const nickname = extraNickname ?? rawLocal.name ?? null

  const baseRow = {
    id: user.id,
    category: cat,
    nickname,
    profile_data: profileData,
    ...otherExtraFields,
  }
  // 업종 분류 3필드 전용 컬럼 (INDUSTRY-CATEGORY-MAP) — 컬럼 미생성(콘솔 SQL 전)이면 폴백
  const newBiz = profileData.roleData?.[cat] ?? profileData // 전용 컬럼은 가입 축 기준
  const { error: insertError } = await supabase.from('profiles').insert({
    ...baseRow,
    category_main: newBiz.category_main ?? null,
    category_sub: newBiz.category_sub ?? null,
    ksic_code: newBiz.ksic_code ?? null,
  })
  if (insertError) await supabase.from('profiles').insert(baseRow)

  saveProfile({ ...profileData, name: nickname ?? rawLocal.name, category: cat })
  registerPendingRoles(nickname) // 온보딩에서 추가 선택한 역할 → 멀티프로필 등록
  // 서버 영속: 합류 선택 포함 역할 목록을 profile_data.roles에 저장 (재로그인 시 전 프로필 복원)
  try {
    const roles = getProfiles().map(p => p.category).filter(c => c !== 'browsing')
    if (roles.length) await supabase.from('profiles').update({ profile_data: { ...profileData, roles } }).eq('id', user.id)
  } catch (_) {}
  navigate(loginDest(DEST_MAP[cat] ?? '/a7/seller'), { replace: true })
  installAuthBackFloor() // 히스토리의 kauth/nid 잔존 항목으로 뒤로가기 재진입 차단
}

/**
 * "진짜 로그인" 보장 — 계정의 기준 기기 ID(canonical device_id) 동기화.
 *
 * 매물·대화·메시지·커뮤니티 글은 전부 기기 ID(localStorage UUID) 기준으로 조회하므로,
 * 브라우저가 바뀌면 같은 계정이어도 데이터가 빈 것처럼 보였다. 해결:
 * 1) 처음 로그인한 브라우저의 기기 ID를 계정 기준값으로 저장 (auth user_metadata.device_id)
 * 2) 다른 브라우저에서 로그인하면 — 그 브라우저에서 로그인 전에 만든 데이터를
 *    기준 ID로 병합한 뒤, localStorage 기기 ID를 기준값으로 교체
 * → 기존의 모든 기기 ID 기반 조회·전송·읽음 로직이 무변경으로 계정 단위 동작.
 */
async function syncCanonicalDeviceId() {
  const current = getDeviceId()
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const canonical = user.user_metadata?.device_id
    if (!canonical) {
      // 첫 로그인 브라우저 — 현재 기기 ID를 계정 기준값으로 채택
      await supabase.auth.updateUser({ data: { device_id: current } })
      return
    }
    if (canonical !== current) {
      await mergeDeviceData(current, canonical)
      localStorage.setItem('modu_device_id', canonical)
    }
  } catch {
    // 인증 조회 실패 시 기존 동작(현재 기기 ID) 유지
  }
}

/**
 * 로그인 전 이 브라우저에서 만든 데이터를 계정 기준 기기 ID로 병합.
 * (LOGIN-DEBT 상환) messages.sender_id 재기입 실패를 조용히 삼키던 것을 —
 * 연산별로 1회 재시도 + 실패 시 로깅으로 교체. 특히 messages 재기입 실패는 고아 sender_id의 원인이라
 * 삼키지 않고 남긴다(진단 SQL로 규모 확인·정정 가능).
 */
async function mergeDeviceData(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return
  const ops = [
    ['listings.device_id',        () => supabase.from('listings').update({ device_id: toId }).eq('device_id', fromId)],
    ['conversations.sender_id',   () => supabase.from('conversations').update({ sender_id: toId }).eq('sender_id', fromId)],
    ['conversations.receiver_id', () => supabase.from('conversations').update({ receiver_id: toId }).eq('receiver_id', fromId)],
    ['messages.sender_id',        () => supabase.from('messages').update({ sender_id: toId }).eq('sender_id', fromId)],
    ['community_posts',           () => supabase.from('community_posts').update({ author_device_id: toId }).eq('author_device_id', fromId)],
    ['community_comments',        () => supabase.from('community_comments').update({ author_device_id: toId }).eq('author_device_id', fromId)],
  ]
  for (const [name, op] of ops) {
    try {
      let { error } = await op()
      if (error) { const r = await op(); error = r.error } // 1회 재시도
      if (error) console.warn(`[mergeDeviceData] ${name} 재기입 실패:`, error.message)
    } catch (e) {
      console.warn(`[mergeDeviceData] ${name} 예외:`, e?.message)
    }
  }
}

/**
 * 로그인 후 device_id 기반 listings·conversations를 auth user_id로 연결.
 * user_id 컬럼이 아직 없으면(콘솔 SQL 미실행) 조용히 무시.
 */
export async function migrateDeviceId(userId) {
  const deviceId = getDeviceId()
  if (!deviceId || !userId) return
  try {
    await Promise.all([
      supabase.from('listings')
        .update({ user_id: userId })
        .eq('device_id', deviceId)
        .is('user_id', null),
      // sender/receiver 각각 독립 FK — 같은 row를 두 유저가 서로 덮어쓰지 않도록 분리
      supabase.from('conversations')
        .update({ sender_user_id: userId })
        .eq('sender_id', deviceId)
        .is('sender_user_id', null),
      supabase.from('conversations')
        .update({ receiver_user_id: userId })
        .eq('receiver_id', deviceId)
        .is('receiver_user_id', null),
    ])
  } catch {
    // user_id 컬럼 미생성 시 무시
  }
}

/**
 * 로컬 roleData(축별 설정 — 배달 여부·POS 관심 등)를 계정 profile_data에 즉시 반영.
 * 비로그인은 조용히 no-op — 다음 로그인의 finishLogin 병합이 처리 (sales-tracking).
 */
export async function syncProfileDataToServer() {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const raw = getProfileRaw()
    if (!raw.roleData) return
    const { data: existing } = await supabase.from('profiles').select('profile_data').eq('id', user.id).maybeSingle()
    const pd = existing?.profile_data ?? {}
    const roleData = { ...(pd.roleData ?? {}) }
    for (const [cat, v] of Object.entries(raw.roleData)) roleData[cat] = { ...(roleData[cat] ?? {}), ...v }
    await supabase.from('profiles').update({ profile_data: { ...pd, roleData } }).eq('id', user.id)
  } catch (_) {}
}

/**
 * 로그인 상태에서 프로필(역할)을 추가/보완했을 때 서버에 즉시 반영 — 로그아웃 불필요.
 * 현재 로컬 프로필 목록(getProfiles)을 계정 profile_data.roles에 합집합으로 저장.
 * 세션이 없으면(비로그인) 조용히 no-op — 그 경우는 다음 로그인의 finishLogin 병합이 처리.
 */
export async function syncRolesToServer() {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const roles = getProfiles().map(p => p.category).filter(c => c && c !== 'browsing')
    if (!roles.length) return
    const { data: existing } = await supabase.from('profiles').select('profile_data').eq('id', user.id).maybeSingle()
    const prev = Array.isArray(existing?.profile_data?.roles) ? existing.profile_data.roles : []
    const merged = { ...(existing?.profile_data || {}), roles: [...new Set([...prev, ...roles])] }
    await supabase.from('profiles').update({ profile_data: merged }).eq('id', user.id)
  } catch (_) {}
}
