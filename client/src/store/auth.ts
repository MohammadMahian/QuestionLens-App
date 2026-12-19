import { create } from 'zustand'
import type { User, TaxonomyItem } from '../../../shared/types.ts'
import { api } from '../lib/api.ts'

interface AuthState {
  status: 'loading' | 'setup' | 'login' | 'ready'
  user: User | null
  taxonomy: TaxonomyItem[]
  init: () => Promise<void>
  login: (username: string, password: string) => Promise<void>
  setup: (username: string, password: string, name: string) => Promise<void>
  signup: (f: { name: string; username: string; password: string; phone: string; email: string; institution: string }) => Promise<void>
  /** reload the user (plan, contact details) after a change */
  refresh: () => Promise<void>
  logout: () => Promise<void>
  loadTaxonomy: () => Promise<void>
}

export const useAuth = create<AuthState>()((set, get) => ({
  status: 'loading',
  user: null,
  taxonomy: [],
  init: async () => {
    const { needsSetup } = await api<{ needsSetup: boolean }>('/setup')
    if (needsSetup) return set({ status: 'setup' })
    const { user } = await api<{ user: User | null }>('/me')
    set({ user, status: user ? 'ready' : 'login' })
    if (user) await get().loadTaxonomy()
  },
  login: async (username, password) => {
    const { user } = await api<{ user: User }>('/login', { body: { username, password } })
    set({ user, status: 'ready' })
    await get().loadTaxonomy()
  },
  setup: async (username, password, name) => {
    await api('/setup', { body: { username, password, name } })
    await get().init()
  },
  signup: async (f) => {
    const { user } = await api<{ user: User }>('/signup', { body: f })
    set({ user, status: 'ready' })
    await get().loadTaxonomy()
  },
  refresh: async () => {
    const { user } = await api<{ user: User | null }>('/me')
    if (user) set({ user })
  },
  logout: async () => {
    await api('/logout', { body: {} }).catch(() => {})
    set({ user: null, status: 'login' })
  },
  loadTaxonomy: async () => { set({ taxonomy: await api<TaxonomyItem[]>('/taxonomy') }) },
}))

window.addEventListener('ql-logout', () => useAuth.setState({ user: null, status: 'login' }))

export const isMixedSubject = (subject: string) =>
  useAuth.getState().taxonomy.some((t) => t.kind === 'subject' && t.name === subject && t.mixed)
