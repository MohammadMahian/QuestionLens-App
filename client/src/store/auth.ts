import { create } from 'zustand'
import type { User, TaxonomyItem, Login2faStep } from '../../../shared/types.ts'
import { api } from '../lib/api.ts'

interface AuthState {
  status: 'loading' | 'setup' | 'login' | 'ready'
  user: User | null
  taxonomy: TaxonomyItem[]
  init: () => Promise<void>
  /** resolves with the code step when the account (an admin) has two-factor sign-in on */
  login: (username: string, password: string) => Promise<Login2faStep | void>
  login2fa: (token: string, second: { code?: string; recoveryCode?: string }) => Promise<void>
  loggedIn: (user: User) => Promise<void>
  setup: (username: string, password: string, name: string) => Promise<void>
  signup: (f: { name: string; username: string; password: string; phone: string; email: string; institution: string }) => Promise<void>
  /** reload the user (plan, contact details) after a change */
  refresh: () => Promise<void>
  logout: () => Promise<void>
  loadTaxonomy: () => Promise<void>
}

// Drafts the browser keeps between visits (open paper, made questions, slides with student names).
// They belong to one account: on log out, or when another account logs in, they are wiped.
const DRAFTS = ['questionlens-paper', 'questionlens-board', 'questionlens-create', 'questionlens-create-kind', 'questionlens-doc']
const OWNER = 'questionlens-owner'
function clearDrafts() { for (const k of DRAFTS) localStorage.removeItem(k) }
/** True when the drafts were someone else's and were wiped: the page must reload to forget them. */
function claimDrafts(user: User | null): boolean {
  if (!user) return false
  const owner = localStorage.getItem(OWNER)
  localStorage.setItem(OWNER, String(user.id))
  if (owner === String(user.id)) return false
  if (owner === null && !DRAFTS.some((k) => localStorage.getItem(k))) return false
  clearDrafts()
  return true
}

export const useAuth = create<AuthState>()((set, get) => ({
  status: 'loading',
  user: null,
  taxonomy: [],
  init: async () => {
    const { needsSetup } = await api<{ needsSetup: boolean }>('/setup')
    if (needsSetup) return set({ status: 'setup' })
    const { user } = await api<{ user: User | null }>('/me')
    if (claimDrafts(user)) return void location.reload()
    set({ user, status: user ? 'ready' : 'login' })
    if (user) await get().loadTaxonomy()
  },
  login: async (username, password) => {
    const r = await api<{ user: User } | Login2faStep>('/login', { body: { username, password } })
    // an admin with an authenticator app: the code step comes next, no session yet
    if ('need2fa' in r) return r
    await get().loggedIn(r.user)
  },
  login2fa: async (token, second) => {
    const { user } = await api<{ user: User }>('/login/2fa', { body: { token, ...second } })
    await get().loggedIn(user)
  },
  loggedIn: async (user) => {
    if (claimDrafts(user)) return void location.reload()
    set({ user, status: 'ready' })
    await get().loadTaxonomy()
  },
  setup: async (username, password, name) => {
    await api('/setup', { body: { username, password, name } })
    await get().init()
  },
  signup: async (f) => {
    const { user } = await api<{ user: User }>('/signup', { body: f })
    if (claimDrafts(user)) return void location.reload()
    set({ user, status: 'ready' })
    await get().loadTaxonomy()
  },
  refresh: async () => {
    const { user } = await api<{ user: User | null }>('/me')
    if (user) set({ user })
  },
  logout: async () => {
    await api('/logout', { body: {} }).catch(() => {})
    // the next person at this computer must not see this teacher's drafts
    clearDrafts(); localStorage.removeItem(OWNER)
    location.replace(location.pathname.startsWith('/admin') ? '/admin' : '/')
  },
  loadTaxonomy: async () => { set({ taxonomy: await api<TaxonomyItem[]>('/taxonomy') }) },
}))

window.addEventListener('ql-logout', () => useAuth.setState({ user: null, status: 'login' }))

export const isMixedSubject = (subject: string) =>
  useAuth.getState().taxonomy.some((t) => t.kind === 'subject' && t.name === subject && t.mixed)
