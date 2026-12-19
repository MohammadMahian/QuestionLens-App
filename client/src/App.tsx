import { useEffect, useState, type ReactNode } from 'react'
import { ScanLine, Sparkles, Library, FileText, LifeBuoy, LogOut, MessageSquareWarning, Crown } from 'lucide-react'
import { useAuth } from './store/auth.ts'
import { useT, useUi, uiNum } from './store/ui.ts'
import { usePaper } from './store/paper.ts'
import { Toaster, Spinner, cx, IconButton, clearToasts } from './components/ui.tsx'
import { LoginPage, resetToken } from './pages/Login.tsx'
import { CreatePage } from './pages/Create.tsx'
import { BankPage } from './pages/Bank.tsx'
import { PaperPage } from './pages/Paper.tsx'
import { HelpPage } from './pages/Help.tsx'
import { FeedbackPage } from './pages/Feedback.tsx'
import { AdminApp } from './AdminApp.tsx'
import { LangToggle, ThemeToggle } from './components/Toggles.tsx'
import { AccountPage } from './pages/Account.tsx'
import { Avatar } from './components/Avatar.tsx'
import { EmailGate, siteMail } from './components/EmailVerify.tsx'
import { PlansPage } from './pages/Plans.tsx'

export type Page = 'create' | 'bank' | 'paper' | 'plans' | 'help' | 'feedback' | 'account'
const PAGES: Page[] = ['create', 'bank', 'paper', 'plans', 'help', 'feedback', 'account']

// The admin panel is a separate interface at /admin; the teacher site never links to it.
export const isAdminPath = () => /^\/admin\/?$/.test(location.pathname)

function usePage(): [Page, (p: Page) => void] {
  const read = () => {
    const h = location.hash.replace('#/', '') as Page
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
  const nav: { id: Page; icon: ReactNode; label: string; short: string }[] = [
    { id: 'create', icon: <Sparkles className="size-5" />, label: t('প্রশ্ন তৈরি', 'Create Question'), short: t('তৈরি', 'Create') },
    { id: 'bank', icon: <Library className="size-5" />, label: t('প্রশ্ন ব্যাংক', 'Question bank'), short: t('ব্যাংক', 'Bank') },
    { id: 'paper', icon: <FileText className="size-5" />, label: t('প্রশ্নপত্র', 'Question paper'), short: t('প্রশ্নপত্র', 'Paper') },
    { id: 'plans', icon: <Crown className="size-5" />, label: t('সাবস্ক্রিপশন', 'Subscription'), short: t('প্ল্যান', 'Plans') },
    { id: 'help', icon: <LifeBuoy className="size-5" />, label: t('সাহায্য', 'Help'), short: t('সাহায্য', 'Help') },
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
            {nav.map((n) => (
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
        {page === 'create' && <CreatePage />}
        {page === 'bank' && <BankPage />}
        {page === 'paper' && <PaperPage />}
        {page === 'plans' && <PlansPage />}
        {page === 'help' && <HelpPage />}
        {page === 'feedback' && <FeedbackPage />}
        {page === 'account' && <AccountPage />}
      </main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-950 sm:hidden" aria-label={t('প্রধান মেনু', 'Main menu')}>
        {nav.map((n) => (
          <button key={n.id} onClick={() => setPage(n.id)} aria-current={page === n.id ? 'page' : undefined}
            className={cx('relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium', page === n.id ? 'text-brand-600 dark:text-brand-100' : 'text-slate-500')}>
            <span className={cx('grid h-7 w-12 place-items-center rounded-full', page === n.id && 'bg-brand-50 dark:bg-brand-500/15')}>{n.icon}</span>{n.short}
            {n.id === 'paper' && paperCount > 0 && <span className="absolute right-[calc(50%-1.6rem)] top-1.5 min-w-4 rounded-full bg-brand-600 px-1 text-[10px] leading-4 text-white">{uiNum(paperCount)}</span>}
          </button>
        ))}
      </nav>
    </div>
  )
}

