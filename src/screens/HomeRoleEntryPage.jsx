import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { CATEGORY_CONFIG } from '../lib/userProfile'
import { beginHomeRoleEntry, clearHomeRoleEntry, homeEntryRole, homeRoleLoginHref, homeRoleHome, serverEntrySnapshot, restoreServerEntry } from '../lib/homeRoleEntry'
import { installAuthBackFloor } from '../lib/authBackGuard'
import ModuSpinner from '../components/ModuSpinner'

export default function HomeRoleEntryPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const role = homeEntryRole(params.get('profile'))
  const auth = useAuth()
  const leaving = useRef(false)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ kind: 'loading' })
  useEffect(() => {
    let canceled = false
    if (leaving.current) return
    if (!role) { clearHomeRoleEntry(); navigate('/', { replace: true }); return }
    beginHomeRoleEntry(role)
    setState({ kind: 'loading' })
    async function load() {
      try {
        const identity = await supabase.auth.getUser()
        if (canceled || leaving.current) return
        if (!identity.data?.user) {
          if (identity.error && identity.error.name !== 'AuthSessionMissingError' && identity.error.status !== 401) throw identity.error
          navigate(homeRoleLoginHref(role), { replace: true }); return
        }
        const user = identity.data.user
        const result = await supabase.from('profiles').select('category, nickname, profile_data').eq('id', user.id).maybeSingle()
        if (canceled || leaving.current) return
        if (result.error) throw result.error
        const current = await supabase.auth.getSession()
        if (canceled || leaving.current) return
        if (current.error || current.data?.session?.user?.id !== user.id) throw new Error('로그인 계정이 변경되었습니다. 다시 확인해 주세요.')
        const snapshot = serverEntrySnapshot(user, result.data)
        const available = snapshot.roles.includes(role)
        restoreServerEntry(snapshot, available ? role : snapshot.category)
        if (available) {
          clearHomeRoleEntry()
          navigate(homeRoleHome(role), { replace: true })
          installAuthBackFloor()
        } else setState({ kind: 'choose', snapshot })
      } catch {
        if (!canceled) setState({ kind: 'error' })
      }
    }
    load()
    return () => { canceled = true }
  }, [role, auth?.user?.id, attempt, navigate])

  const leave = href => { leaving.current = true; clearHomeRoleEntry(); navigate(href) }
  const add = async () => {
    leaving.current = true
    clearHomeRoleEntry()
    // This is an explicit new onboarding flow, not the home selection becoming a role.
    for (const key of ['modu_pending_roles', 'modu_pending_category', 'modu_onboarding_answers']) localStorage.removeItem(key)
    if (!state.snapshot.hasProfile) {
      try {
        await auth.signOut()
        const current = await supabase.auth.getSession()
        if (current.error || current.data?.session) throw new Error('Session still active or unverified')
      } catch { leaving.current = false; setState({ kind: 'error' }); return }
      navigate('/a2') // First registration must use the existing insert-capable signup path.
    } else navigate('/a2?multiprofile=1')
  }
  const label = CATEGORY_CONFIG[role]?.label || '프로필'
  return (
    <main className="min-h-screen bg-brand-paper px-6 py-14 flex items-center justify-center">
      <section className="w-full max-w-xl rounded-2xl border border-brand-border bg-white p-8" aria-labelledby="role-entry-title">
        <h1 id="role-entry-title" className="text-t22 font-bold text-brand-ink">{label} 마이페이지</h1>
        {state.kind === 'loading' && <div className="flex items-center gap-3 mt-6" role="status"><ModuSpinner size={28} /><p>로그인과 프로필을 확인하고 있습니다.</p></div>}
        {state.kind === 'error' && <div className="mt-6" role="alert"><p className="text-t15">프로필을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.</p><button type="button" className="mt-5 rounded-xl bg-brand-ink text-white px-5 py-3" onClick={() => setAttempt(n => n + 1)}>다시 확인</button></div>}
        {state.kind === 'choose' && <div className="mt-6">
          <p className="text-t15" role="status">{state.snapshot.hasProfile ? `이 계정에는 ${label} 프로필이 없습니다.` : '아직 프로필 등록이 완료되지 않았습니다.'}</p>
          <p className="mt-3 text-t14 text-brand-muted">사용 중인 프로필을 선택하거나 새 프로필을 추가해 주세요.</p>
          <div className="grid gap-3 mt-5" aria-label="사용 가능한 프로필">{state.snapshot.roles.map(item => <button key={item} type="button" className="rounded-xl border border-brand-border px-5 py-3 text-left font-semibold" onClick={() => { beginHomeRoleEntry(item); setParams({ profile: item }, { replace: true }) }}>{CATEGORY_CONFIG[item].label} 마이페이지로</button>)}</div>
          <button type="button" className="mt-5 rounded-xl bg-brand-ink text-white px-5 py-3" onClick={add}>{state.snapshot.hasProfile ? '프로필 추가' : '프로필 등록'}</button>
        </div>}
        {state.kind !== 'loading' && <button type="button" className="mt-6 block text-t14 underline text-brand-muted" onClick={() => leave('/')}>모두 홈으로</button>}
      </section>
    </main>
  )
}
