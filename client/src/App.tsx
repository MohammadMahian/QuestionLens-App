import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ScanLine, ChevronDown, Check, Sparkles, Library, FileText, LogOut, MessageSquareWarning, Crown } from 'lucide-react'
import { useAuth } from './store/auth.ts'
import { useT, useUi, uiNum } from './store/ui.ts'
import { usePaper } from './store/paper.ts'
import { Toaster, Spinner, cx, IconButton, clearToasts } from './components/ui.tsx'
import { LoginPage, resetToken } from './pages/Login.tsx'
import { CreatePage, createKindOf, createMenu, type CreateKind } from './pages/Create.tsx'
import { BankPage } from './pages/Bank.tsx'
import { PaperPage } from './pages/Paper.tsx'
import { FeedbackPage } from './pages/Feedback.tsx'
import { AdminApp } from './AdminApp.tsx'
import { LangToggle, ThemeToggle } from './components/Toggles.tsx'
import { AccountPage } from './pages/Account.tsx'
import { Avatar } from './components/Avatar.tsx'
import { EmailGate, siteMail, VerifyEmailLink, verifyToken } from './components/EmailVerify.tsx'
import { PlansPage } from './pages/Plans.tsx'
import { UserNotices } from './components/UserNotices.tsx'

export type Page = 'create' | 'bank' | 'paper' | 'plans' | 'feedback' | 'account'
const PAGES: Page[] = ['create', 'bank', 'paper', 'plans', 'feedback', 'account']

// The admin panel is a separate interface at /admin; the teacher site never links to it.
export const isAdminPath = () => /^\/admin\/?$/.test(location.pathname)

function usePage(): [Page, (p: Page) => void] {
  const read = () => {
    const h = location.hash.replace('#/', '').split('/')[0] as Page
    if (PAGES.includes(h)) return h
    // an unknown address opens Create and the address bar says so too
    if (location.hash) history.replaceState(null, '', `${location.pathname}#/create`)
    return 'create'
  }
  const [page, setPage] = useState<Page>(read)
  useEffect(() => {
    // a new page opens at its top, without the last page's messages
    const on = () => { setPage(read()); window.scrollTo(0, 0); clearToasts() }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [page, (p) => { location.hash = `#/${p}` }]
}

export const go = (p: Page) => { location.hash = `#/${p}` }

export function App() {
  const status = useAuth((s) => s.status)
  const init = useAuth((s) => s.init)
  const [err, setErr] = useState('')
  useEffect(() => { init().catch((e) => setErr(String(e?.message ?? e))) }, [init])

  if (err) return <div className="grid min-h-screen place-items-center p-6 text-center text-red-600">সার্ভারে সংযোগ হয়নি — {err}</div>
  if (status === 'loading') return <div className="grid min-h-screen place-items-center"><Spinner className="size-8" /></div>
  if (isAdminPath()) return <><AdminApp status={status} /><Toaster /></>
  // First-time setup happens only in the admin panel.
  if (status === 'setup') return <div className="grid min-h-screen place-items-center p-6 text-center text-slate-500">{useUi.getState().lang === 'bn' ? 'ওয়েবসাইটটি এখনো চালু হয়নি।' : 'This website is not ready yet.'}</div>
  // the mail's "Verify email" button works on any device, logged in or not
  if (verifyToken()) return <><VerifyEmailLink /><Toaster /></>
  // a password-reset link opens its form even on a device that is logged in
  if (status === 'login' || resetToken()) return <><LoginPage setup={false} /><Toaster /></>
  return <><TeacherApp /><Toaster /></>
}

/** A teacher with an unconfirmed email sees only the code page (when the site can send email). */
function TeacherApp() {
  const user = useAuth((s) => s.user)
  const [mail, setMail] = useState<boolean | null>(null)
  useEffect(() => { siteMail().then(setMail) }, [])
  const gate = !!user && user.role !== 'admin' && !!user.email && !user.emailVerified
  if (gate && mail === null) return <div className="grid min-h-screen place-items-center"><Spinner className="size-8" /></div>
  return gate && mail ? <EmailGate /> : <Shell />
}

function Shell() {
  const t = useT()
  const [page, setPage] = usePage()
  const user = useAuth((s) => s.user)!
  const paperCount = usePaper((s) => s.questions.length)
  const [kind, setKind] = useState<CreateKind>(createKindOf)
  useEffect(() => { const on = () => setKind(createKindOf()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on) }, [])
  const [sheet, setSheet] = useState(false)
  const nav: { id: Page; icon: ReactNode; label: string; short: string }[] = [
    { id: 'create', icon: <Sparkles className="size-5" />, label: t('প্রশ্ন তৈরি', 'Create Question'), short: t('তৈরি', 'Create') },
    { id: 'bank', icon: <Library className="size-5" />, label: t('প্রশ্ন ব্যাংক', 'Question bank'), short: t('ব্যাংক', 'Bank') },
    { id: 'paper', icon: <FileText className="size-5" />, label: t('প্রশ্নপত্র', 'Question paper'), short: t('প্রশ্নপত্র', 'Paper') },
    { id: 'plans', icon: <Crown className="size-5" />, label: t('সাবস্ক্রিপশন', 'Subscription'), short: t('প্ল্যান', 'Plans') },
    { id: 'feedback', icon: <MessageSquareWarning className="size-5" />, label: t('মতামত ও সমস্যা', 'Feedback'), short: t('মতামত', 'Feedback') },
  ]

  return (
    <div className="min-h-screen pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-0">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <a href="#/create" className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><ScanLine className="size-4.5" /></span>
            <span className="hidden sm:inline">QuestionLens</span>
          </a>
          <nav className="hidden flex-1 items-center gap-1 sm:flex" aria-label={t('প্রধান মেনু', 'Main menu')}>
            {nav.map((n) => n.id === 'create' ? <CreateDropdown key={n.id} active={page === 'create'} kind={kind} label={n.label} icon={n.icon} /> : (
              <button key={n.id} onClick={() => setPage(n.id)} aria-current={page === n.id ? 'page' : undefined} title={n.label} aria-label={n.label}
                className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[15px] font-medium transition-colors',
                  page === n.id ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white')}>
                {n.icon}<span className="hidden whitespace-nowrap xl:inline">{n.label}</span>
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:ml-0">
            <LangToggle />
            <ThemeToggle />
            <button onClick={() => setPage('account')} title={t('অ্যাকাউন্ট ও প্রতিষ্ঠান', 'Account & institution')}
              className={cx('flex h-10 items-center gap-2 rounded-lg px-2.5 text-sm hover:bg-slate-100 sm:h-8 sm:px-2 dark:hover:bg-slate-800', page === 'account' && 'bg-slate-100 dark:bg-slate-800')}>
              <Avatar user={user} className="size-7" iconClass="size-5" /><span className="hidden max-w-32 truncate lg:inline">{user.name}</span>
            </button>
            {/* phones: log out lives on the account page, away from the account button */}
            <IconButton label={t('লগ আউট', 'Log out')} className="max-sm:!hidden" onClick={() => useAuth.getState().logout()}><LogOut className="size-4.5" /></IconButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-5 sm:px-4 sm:py-6">
        {page === 'create' && <CreatePage kind={kind} />}
        {page === 'bank' && <BankPage />}
        {page === 'paper' && <PaperPage />}
        {page === 'plans' && <PlansPage />}
        {page === 'feedback' && <FeedbackPage />}
        {page === 'account' && <AccountPage />}
      </main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-950 sm:hidden" aria-label={t('প্রধান মেনু', 'Main menu')}>
        {nav.map((n) => (
          <button key={n.id} onClick={() => (n.id === 'create' ? setSheet(true) : setPage(n.id))} aria-current={page === n.id ? 'page' : undefined} aria-haspopup={n.id === 'create' ? 'dialog' : undefined}
            className={cx('relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium', page === n.id ? 'text-brand-600 dark:text-brand-100' : 'text-slate-500')}>
            <span className={cx('grid h-7 w-12 place-items-center rounded-full', page === n.id && 'bg-brand-50 dark:bg-brand-500/15')}>{n.icon}</span>{n.short}
            {n.id === 'paper' && paperCount > 0 && <span className="absolute right-[calc(50%-1.6rem)] top-1.5 min-w-4 rounded-full bg-brand-600 px-1 text-[10px] leading-4 text-white">{uiNum(paperCount)}</span>}
          </button>
        ))}
      </nav>
      {sheet && <CreateSheet kind={page === 'create' ? kind : null} onClose={() => setSheet(false)} />}
      {user.role !== 'admin' && <UserNotices />}
    </div>
  )
}

const goCreate = (k: CreateKind) => { location.hash = `#/create/${k}` }

/** Desktop: "প্রশ্ন তৈরি" opens a list of the five things it can make; each has its own page. */
function CreateDropdown({ active, kind, label, icon }: { active: boolean; kind: CreateKind; label: string; icon: ReactNode }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" title={label} aria-label={label} aria-current={active ? 'page' : undefined}
        className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[15px] font-medium transition-colors',
          active ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white')}>
        {icon}<span className="hidden whitespace-nowrap xl:inline">{label}</span><ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-40 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {createMenu(t).map((m) => <MenuRow key={m.kind} m={m} on={active && kind === m.kind} onPick={() => { setOpen(false); goCreate(m.kind) }} />)}
        </div>
      )}
    </div>
  )
}

function MenuRow({ m, on, onPick }: { m: ReturnType<typeof createMenu>[number]; on: boolean; onPick: () => void }) {
  return (
    <button role="menuitem" onClick={onPick}
      className={cx('flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left', on ? 'bg-brand-50 dark:bg-brand-500/10' : 'hover:bg-slate-100 dark:hover:bg-slate-800')}>
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-lg', on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{m.icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-slate-900 dark:text-white">{m.label}</span><span className="block text-xs text-slate-500">{m.hint}</span></span>
      {on && <Check className="size-4 text-brand-600" />}
    </button>
  )
}

/** Phones: the bottom "তৈরি" button opens the same list from the bottom. */
function CreateSheet({ kind, onClose }: { kind: CreateKind | null; onClose: () => void }) {
  const t = useT()
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc) }, [onClose])
  return (
    <div className="no-print fixed inset-0 z-40 sm:hidden" role="dialog" aria-modal="true" aria-label={t('কী বানাবেন', 'What to make')}>
      <button aria-label={t('বন্ধ করুন', 'Close')} className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-xl dark:bg-slate-900">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        <p className="px-2.5 pb-1 text-sm font-semibold text-slate-500">{t('কী বানাবেন', 'What to make')}</p>
        {createMenu(t).map((m) => <MenuRow key={m.kind} m={m} on={kind === m.kind} onPick={() => { onClose(); goCreate(m.kind) }} />)}
      </div>
    </div>
  )
}

