import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { EmailVerify } from '../components/EmailVerify.tsx'
import { LayoutDashboard, Bell, Users, Bot, Brain, ListTree, Activity, Plus, Trash2, Pencil, PlugZap, Star, Download, Upload, Check, RefreshCw, Sigma, ChevronRight, ShieldCheck, LogOut, UserRound, Library, Search, ChevronUp, ChevronDown, MessageSquareWarning, Menu, KeyRound, Copy, Eye, EyeOff, Crown } from 'lucide-react'
import { PlansTab } from './AdminPlans.tsx'
import { AdminNotices, NoticesPage } from '../components/AdminNotices.tsx'
import { SecurityCard, StepUpPrompt, TwoFaBanner } from '../components/AdminSecurity.tsx'
import { Q_TYPES, PROVIDER_CATEGORIES, type ProviderTier, type ProviderCategory, type Question, type MemoryCorrection, type MemoryExample, type MemoryRule, type ProviderInfo, type ProviderLive, type ProviderKind, type TaxonomyItem, type Role } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth, isMixedSubject } from '../store/auth.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Confirm, Empty, Field, IconButton, Input, PasswordInput, Modal, Segmented, Select, Spinner, Switch, Textarea, toast, cx, useMore, useAsk } from '../components/ui.tsx'
import { MathText } from '../components/MathText.tsx'
import { ImageViewer } from '../components/ImageViewer.tsx'
import { LangToggle, ThemeToggle } from '../components/Toggles.tsx'
import { typeLabel } from '../lib/labels.ts'
import { download, BN_LETTERS, fmtDate } from '../lib/util.ts'
import { KIND_LABEL as FB_KIND, STATUS_COLOR, STATUS_LABEL, type Feedback, type FeedbackStatus } from '../lib/feedback.ts'

type Tab = 'dash' | 'notices' | 'users' | 'plans' | 'questions' | 'ai' | 'memory' | 'taxonomy' | 'usage' | 'feedback'

function useLoad<T>(path: string) {
  const lang = useUi((s) => s.lang)
  const [data, setData] = useState<T | null>(null)
  const load = useCallback(() => api<T>(path).then(setData).catch((e) => toast(errorText(e, lang), 'error')), [path, lang])
  useEffect(() => { load() }, [load])
  return [data, load] as const
}

const TABS: Tab[] = ['dash', 'notices', 'users', 'plans', 'questions', 'ai', 'memory', 'taxonomy', 'usage', 'feedback']
function useTab(): [Tab, (t: Tab) => void] {
  const read = () => { const h = location.hash.replace('#/', '').split('/')[0] as Tab; return TABS.includes(h) ? h : 'dash' }
  const [tab, setTab] = useState<Tab>(read)
  useEffect(() => {
    const on = () => setTab(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [tab, (x) => { location.hash = `#/${x}` }]
}

// Separate admin interface (served at /admin): its own sidebar, header and colours.
export function AdminPage() {
  const t = useT()
  const user = useAuth((s) => s.user)!
  const [tab, setTab] = useTab()
  const lang = useUi((st) => st.lang)
  const SHORT: Record<Tab, [string, string]> = { dash: ['হোম', 'Home'], notices: ['নোটিফিকেশন', 'Alerts'], users: ['ব্যবহারকারী', 'Users'], plans: ['সাবস্ক্রিপশন', 'Plans'], questions: ['প্রশ্ন', 'Questions'], ai: ['AI', 'AI'], memory: ['মেমোরি', 'Memory'], taxonomy: ['বিষয়', 'Subjects'], usage: ['ব্যবহার', 'Usage'], feedback: ['মতামত', 'Feedback'] }
  const tabs: { id: Tab; icon: ReactNode; label: string }[] = [
    { id: 'dash', icon: <LayoutDashboard className="size-4.5" />, label: t('ড্যাশবোর্ড', 'Dashboard') },
    { id: 'notices', icon: <Bell className="size-4.5" />, label: t('নোটিফিকেশন', 'Notifications') },
    { id: 'users', icon: <Users className="size-4.5" />, label: t('ব্যবহারকারী', 'Users') },
    { id: 'plans', icon: <Crown className="size-4.5" />, label: t('সাবস্ক্রিপশন', 'Subscriptions') },
    { id: 'questions', icon: <Library className="size-4.5" />, label: t('সব প্রশ্ন', 'All questions') },
    { id: 'ai', icon: <Bot className="size-4.5" />, label: t('AI সংযোগ', 'AI providers') },
    { id: 'memory', icon: <Brain className="size-4.5" />, label: t('AI মেমোরি', 'AI memory') },
    { id: 'taxonomy', icon: <ListTree className="size-4.5" />, label: t('শ্রেণি ও বিষয়', 'Classes & subjects') },
    { id: 'usage', icon: <Activity className="size-4.5" />, label: t('AI ব্যবহার', 'AI usage') },
    { id: 'feedback', icon: <MessageSquareWarning className="size-4.5" />, label: t('মতামত ও সমস্যা', 'Feedback') },
  ]
  const current = tabs.find((x) => x.id === tab)!
  // phone: the 4 most used tabs sit in the bottom bar, the rest in the "more" sheet
  const MAIN: Tab[] = ['dash', 'users', 'ai', 'feedback']
  const [more, setMore] = useState(false)
  useEffect(() => setMore(false), [tab]) // link: close the sheet
  useEffect(() => {
    if (!more) return
    // phone Back and Esc close the sheet; the page behind it does not scroll
    const mark = { sheet: 1 }
    history.pushState(mark, '')
    let byBack = false
    const onPop = () => { byBack = true; setMore(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false) }
    window.addEventListener('popstate', onPop); document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('popstate', onPop); document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      if (!byBack && history.state === mark) history.back()
    }
  }, [more])
  const pick = (x: Tab) => { setTab(x); setMore(false); window.scrollTo(0, 0) }
  const logout = () => useAuth.getState().logout()
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* desktop sidebar */}
      <aside className="sticky top-0 z-30 hidden h-screen flex-col bg-slate-900 text-slate-300 lg:flex">
        <div className="flex h-14 items-center gap-2 px-4">
          <span className="grid size-8 place-items-center rounded-lg bg-amber-500 text-slate-900"><ShieldCheck className="size-4.5" /></span>
          <div className="leading-tight">
            <div className="font-semibold text-white">QuestionLens</div>
            <div className="text-xs text-slate-400">{t('অ্যাডমিন প্যানেল', 'Admin panel')}</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-2 pt-2" aria-label={t('অ্যাডমিন মেনু', 'Admin menu')}>
          {tabs.map((x) => (
            <button key={x.id} onClick={() => setTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}
              className={cx('flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[15px] font-medium transition-colors', tab === x.id ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60 hover:text-white')}>
              <span className={tab === x.id ? 'text-amber-400' : ''}>{x.icon}</span>{x.label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <div className="flex items-center gap-2 px-1">
            <UserRound className="size-5 text-slate-500" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm text-white">{user.name}</div>
              <div className="truncate text-xs text-slate-500">@{user.username}</div>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-1">
            <LangToggle className="!text-slate-300 hover:!bg-slate-800" />
            <ThemeToggle className="!text-slate-300 hover:!bg-slate-800" />
            <button onClick={logout} className="ml-auto flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white">
              <LogOut className="size-4" />{t('লগ আউট', 'Log out')}
            </button>
          </div>
        </div>
      </aside>

      {/* phone / tablet: app-style top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 bg-slate-900 px-4 pt-[env(safe-area-inset-top)] text-white lg:hidden" style={{ boxSizing: 'content-box' }}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-500 text-slate-900"><ShieldCheck className="size-4.5" /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[17px] font-semibold">{current.label}</div>
          <div className="text-xs text-slate-400">{t('অ্যাডমিন প্যানেল', 'Admin panel')}</div>
        </div>
        <ThemeToggle className="!text-slate-300 hover:!bg-slate-800" />
      </header>

      {/* phone / tablet: bottom tab bar */}
      <nav aria-label={t('অ্যাডমিন মেনু', 'Admin menu')}
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
        {[...MAIN.map((id) => tabs.find((x) => x.id === id)!), null].map((x) => {
          const on = x ? tab === x.id && !more : more || !MAIN.includes(tab)
          return (
            <button key={x?.id ?? 'more'} onClick={() => (x ? pick(x.id) : setMore((v) => !v))} aria-current={x && on ? 'page' : undefined}
              className={cx('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none', on ? 'text-brand-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400')}>
              <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors [&>svg]:size-5', on && 'bg-brand-100 dark:bg-slate-800')}>{x ? x.icon : <Menu className="size-5" />}</span>
              <span className="max-w-full truncate px-0.5">{x ? SHORT[x.id][lang === 'bn' ? 0 : 1] : t('আরও', 'More')}</span>
            </button>
          )
        })}
      </nav>

      {/* "more" sheet */}
      {more && (
        <div className="fixed inset-0 z-30 lg:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <div role="dialog" aria-modal="true" aria-label={t('আরও', 'More')} onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] rounded-t-2xl bg-white p-3 shadow-xl dark:bg-slate-900">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            <div className="grid grid-cols-4 gap-1">
              {tabs.filter((x) => !MAIN.includes(x.id)).map((x) => (
                <button key={x.id} onClick={() => pick(x.id)}
                  className={cx('flex flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-xs font-medium', tab === x.id ? 'bg-brand-50 text-brand-700 dark:bg-slate-800 dark:text-amber-400' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                  <span className="[&>svg]:size-6">{x.icon}</span><span className="text-center leading-tight">{x.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-slate-100 px-1 pt-3 dark:border-slate-800">
              <UserRound className="size-5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-sm font-medium">{user.name}</div>
                <div className="truncate text-xs text-slate-500">@{user.username}</div>
              </div>
              <LangToggle />
              <Button size="sm" icon={<LogOut className="size-4" />} onClick={logout}>{t('লগ আউট', 'Log out')}</Button>
            </div>
          </div>
        </div>
      )}
      <main className="min-h-[calc(100vh-3.5rem)] min-w-0 bg-slate-100 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 dark:bg-slate-950 sm:px-6 lg:min-h-screen lg:py-6">
        <h1 className="mb-5 hidden text-2xl font-bold lg:block">{current.label}</h1>
        {tab === 'dash' && <Dashboard />}
        {tab === 'notices' && <NoticesPage />}
        {tab === 'users' && <UsersTab />}
        {tab === 'plans' && <PlansTab />}
        {tab === 'questions' && <QuestionsTab />}
        {tab === 'ai' && <ProvidersTab />}
        {tab === 'memory' && <MemoryTab />}
        {tab === 'taxonomy' && <TaxonomyTab />}
        {tab === 'usage' && <UsageTab />}
        {tab === 'feedback' && <FeedbackTab />}
      </main>
      <StepUpPrompt />
    </div>
  )
}

// ---------- all questions (every teacher's bank) ----------
type AdminQ = Question & { ownerId: number; ownerName: string; shared: boolean }

function QuestionsTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [list, reload] = useLoad<AdminQ[]>('/questions?scope=all')
  const [q, setQ] = useState('')
  const [owner, setOwner] = useState('')
  const [fl, setFl] = useState({ subject: '', className: '', type: '' })
  const [del, setDel] = useState<AdminQ | null>(null)
  const owners = [...new Set((list ?? []).map((x) => x.ownerName))].sort()
  const uniq = (k: 'subject' | 'className') => [...new Set((list ?? []).map((x) => x.meta[k]).filter(Boolean))].sort()
  const needle = q.trim().toLowerCase()
  const shown = (list ?? []).filter((x) => (!owner || x.ownerName === owner) &&
    (!fl.subject || x.meta.subject === fl.subject) && (!fl.className || x.meta.className === fl.className) && (!fl.type || x.type === fl.type) &&
    (!needle || [x.stem, x.meta.subject, x.meta.chapter, ...x.items.map((i) => i.text)].join(' ').toLowerCase().includes(needle)))
  const [sampleIds, reloadSamples] = useLoad<string[]>('/admin/memory/sample-ids')
  const isSample = (x: AdminQ) => !!sampleIds?.includes(x.id)
  // ☆ toggles: a question is a sample once at most
  const sample = async (x: AdminQ) => {
    const { ownerId: _o, ownerName: _n, shared: _s, ...question } = x
    try {
      if (isSample(x)) { await api(`/admin/memory/samples/by-question/${encodeURIComponent(x.id)}`, { method: 'DELETE' }); toast(t('নমুনা থেকে সরানো হয়েছে', 'Removed from samples'), 'info') }
      else { await api('/admin/memory/examples', { body: { question, note: '' } }); toast(t('AI মেমোরিতে নমুনা হিসেবে যোগ হয়েছে', 'Added to AI memory as a sample')) }
      reloadSamples()
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const [openQ, setOpenQ] = useState<string | null>(null)
  const [limit, more] = useMore(shown.length, 30, [needle, owner, fl.subject, fl.className, fl.type].join('|'))
  const remove = async (x: AdminQ) => {
    try { await api('/questions/delete', { body: { ids: [x.id] } }); toast(t('মুছে ফেলা হয়েছে', 'Deleted')); reload() } catch (e) { toast(errorText(e, lang), 'error') }
  }
  return (
    <Card title={t('সব শিক্ষকের প্রশ্ন', "Every teacher's questions")}>
      <div className="space-y-3 p-4">
        <p className="text-sm text-slate-500">{t('ভালো প্রশ্নের পাশে ☆ চাপলে সেটা AI মেমোরিতে নমুনা হিসেবে যোগ হয়। AI একই বিষয় ও ধরনের প্রশ্ন বানানোর সময় এগুলো অনুসরণ করে।', 'Press ☆ next to a good question to add it to AI memory as a sample. The AI follows these for the same subject and type.')}</p>
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder={t('খুঁজুন…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('খুঁজুন', 'Search')} />
          </div>
          <Select aria-label={t('শিক্ষক', 'Teacher')} value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">{t('সব শিক্ষক', 'All teachers')}</option>
            {owners.map((o) => <option key={o}>{o}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Select aria-label={t('বিষয়', 'Subject')} value={fl.subject} onChange={(e) => setFl({ ...fl, subject: e.target.value })}>
            <option value="">{t('সব বিষয়', 'All subjects')}</option>{uniq('subject').map((o) => <option key={o}>{o}</option>)}
          </Select>
          <Select aria-label={t('শ্রেণি', 'Class')} value={fl.className} onChange={(e) => setFl({ ...fl, className: e.target.value })}>
            <option value="">{t('সব শ্রেণি', 'All classes')}</option>{uniq('className').map((o) => <option key={o}>{o}</option>)}
          </Select>
          <Select aria-label={t('ধরন', 'Type')} value={fl.type} onChange={(e) => setFl({ ...fl, type: e.target.value })}>
            <option value="">{t('সব ধরন', 'All types')}</option>{Q_TYPES.map((o) => <option key={o} value={o}>{typeLabel(o, lang)}</option>)}
          </Select>
        </div>
        {list && <p className="text-xs text-slate-500">{t(`${uiNum(shown.length)}টি প্রশ্ন (মোট ${uiNum(list.length)})`, `${shown.length} questions (of ${list.length})`)}</p>}
        {list === null ? <div className="grid place-items-center py-10"><Spinner className="size-6" /></div>
          : shown.length === 0 ? <Empty icon={<Library className="size-5" />} title={t('কোনো প্রশ্ন নেই', 'No questions')} text={t('শিক্ষকরা ব্যাংকে প্রশ্ন সংরক্ষণ করলে এখানে দেখা যাবে।', 'Questions appear here once teachers save them to their bank.')} />
          : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {shown.slice(0, limit).map((x) => (
                <li key={x.id} className="flex gap-3 py-2.5">
                  <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setOpenQ(openQ === x.id ? null : x.id)} aria-expanded={openQ === x.id}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <Badge>{typeLabel(x.type, lang)}</Badge>
                      {x.meta.className && <Badge color="brand">{x.meta.className}</Badge>}
                      {x.meta.subject && <span>{x.meta.subject}{x.meta.chapter && ` · ${x.meta.chapter}`}</span>}
                      {x.shared && <Badge color="green">{t('শেয়ার', 'Shared')}</Badge>}
                      <span className="ml-auto">{x.ownerName}</span>
                    </div>
                    <div className={cx('text-[15px]', openQ !== x.id && 'line-clamp-2')}><MathText text={x.stem} mixed={x.mixed ?? isMixedSubject(x.meta.subject)} /></div>
                    {openQ === x.id && (
                      <div className="mt-1.5 space-y-0.5 text-sm text-slate-600 dark:text-slate-400">
                        {x.items.map((it, k) => <div key={it.id} className={cx(x.answer === it.id && 'font-semibold text-emerald-700 dark:text-emerald-400')}>{BN_LETTERS[k]}. <MathText text={it.text} mixed={x.mixed ?? isMixedSubject(x.meta.subject)} />{it.marks ? ` (${uiNum(it.marks)})` : ''}</div>)}
                        {x.answer && !x.items.some((it) => it.id === x.answer) && <div className="text-emerald-700 dark:text-emerald-400">{t('উত্তর', 'Answer')}: <MathText text={x.answer} mixed={x.mixed ?? isMixedSubject(x.meta.subject)} /></div>}
                        <div className="text-xs text-slate-400">{uiNum(x.marks)} {t('নম্বর', 'marks')}{x.source && ` · ${x.source}`}</div>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-start">
                    <IconButton label={isSample(x) ? t('নমুনা থেকে সরান', 'Remove from samples') : t('AI-এর নমুনা হিসেবে রাখুন', 'Keep as an AI sample')} aria-pressed={isSample(x)} onClick={() => sample(x)}><Star className={cx('size-4', isSample(x) && 'fill-amber-400 text-amber-500')} /></IconButton>
                    <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(x)}><Trash2 className="size-4" /></IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        {more}
      </div>
      <Confirm open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove(del) }} danger confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')}
        title={t('প্রশ্নটি মুছবেন?', 'Delete this question?')} text={t('শিক্ষকের ব্যাংক থেকেও মুছে যাবে। ফেরানো যাবে না।', "It is removed from the teacher's bank too. This cannot be undone.")} />
    </Card>
  )
}

// ---------- dashboard ----------
/** "2026-12-17" as "১৭ ডিসে." or "17 Dec" */
function dayLabel(day: string, lang: 'bn' | 'en') {
  const d = Number(day.slice(8)), m = Number(day.slice(5, 7)) - 1
  return lang === 'bn' ? `${uiNum(d)} ${['জানু.', 'ফেব্রু.', 'মার্চ', 'এপ্রি.', 'মে', 'জুন', 'জুলা.', 'আগ.', 'সেপ্টে.', 'অক্টো.', 'নভে.', 'ডিসে.'][m]}` : `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]}`
}

interface Stats { users: number; activeUsers: number; questions: number; sharedQuestions: number; papers: number; aiToday: number; aiFailedToday: number; aiStoppedToday: number; bySubject: { subject: string; n: number }[]; byType: { type: string; n: number }[]; aiByDay: { day: string; ok: number; failed: number }[]; defaultAiLimit: number; newFeedback: number; autoOff: { name: string; model: string; reason: string | null }[]; stuck: { name: string; model: string; since: number; error: string | null }[]; enabledProviders: number; pendingSubs: number; limitRequests: number }

function Dashboard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [s, reload] = useLoad<Stats>('/admin/stats')
  const [limit, setLimit] = useState('')
  useEffect(() => { if (s) setLimit(String(s.defaultAiLimit)) }, [s])
  if (!s) return <div className="grid place-items-center py-16"><Spinner /></div>
  const tile = (label: string, value: number, sub?: string) => (
    <Card><div className="p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{uiNum(value)}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div></Card>
  )
  const maxDay = Math.max(1, ...s.aiByDay.map((d) => d.ok + d.failed))
  const maxSub = Math.max(1, ...s.bySubject.map((d) => d.n))
  const saveLimit = async () => {
    try { await api('/admin/settings', { method: 'PUT', body: { defaultAiLimit: Number(limit) || 0 } }); toast(t('সংরক্ষিত', 'Saved')); reload() } catch (e) { toast(errorText(e, lang), 'error') }
  }
  return (
    <div className="space-y-4">
      <TwoFaBanner />
      <EmailVerify />
      <AdminNotices />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tile(t('ব্যবহারকারী', 'Users'), s.users, t(`${uiNum(s.activeUsers)} জন সক্রিয়`, `${s.activeUsers} active`))}
        {tile(t('প্রশ্ন', 'Questions'), s.questions, t(`${uiNum(s.sharedQuestions)}টি শেয়ার করা`, `${s.sharedQuestions} shared`))}
        {tile(t('প্রশ্নপত্র', 'Papers'), s.papers)}
        {tile(t('আজ AI ব্যবহার', 'AI calls today'), s.aiToday, [
          s.aiFailedToday ? t(`${uiNum(s.aiFailedToday)}টি ব্যর্থ`, `${s.aiFailedToday} failed`) : '',
          // refused (limit, email, too busy) or stopped by the teacher: not counted as uses
          s.aiStoppedToday ? t(`${uiNum(s.aiStoppedToday)}টি ফেরত/থামানো`, `${s.aiStoppedToday} refused/stopped`) : '',
        ].filter(Boolean).join(' · ') || undefined)}
      </div>
      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card title={t('শেষ ১৪ দিনের AI ব্যবহার', 'AI calls, last 14 days')}>
          <div className="p-4">
            {s.aiByDay.every((d) => !d.ok && !d.failed) ? <p className="py-8 text-center text-sm text-slate-500">{t('এখনো কোনো ব্যবহার নেই', 'No usage yet')}</p> : (
              <>
              <div className="mb-2 flex gap-4 text-xs text-slate-500"><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-brand-500" />{t('সফল', 'OK')}</span><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-red-400" />{t('ব্যর্থ', 'Failed')}</span></div>
              {/* on a phone the 14 days scroll inside the card instead of widening the page */}
              <div className="overflow-x-auto"><div className="flex h-44 min-w-[26rem] items-end justify-center gap-1.5">
                {s.aiByDay.map((d) => (
                  <div key={d.day} className="flex max-w-14 flex-1 flex-col items-center gap-1" title={t(`${dayLabel(d.day, 'bn')}: সফল ${uiNum(d.ok)}, ব্যর্থ ${uiNum(d.failed)}`, `${dayLabel(d.day, 'en')}: ${d.ok} OK, ${d.failed} failed`)}>
                    <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300">{uiNum(d.ok)}{d.failed > 0 && <span className="text-red-500">/{uiNum(d.failed)}</span>}</span>
                    <div className="flex w-full flex-col justify-end" style={{ height: '8rem' }}>
                      {d.failed > 0 && <div className="w-full rounded-t bg-red-400" style={{ height: `${(d.failed / maxDay) * 100}%` }} />}
                      <div className={cx('w-full bg-brand-500', !d.failed && 'rounded-t')} style={{ height: `${(d.ok / maxDay) * 100}%` }} />
                    </div>
                    <span className="whitespace-nowrap text-[10px] text-slate-500">{dayLabel(d.day, lang)}</span>
                  </div>
                ))}
              </div></div>
              </>
            )}
          </div>
        </Card>
        <Card title={t('বিষয় অনুযায়ী প্রশ্ন', 'Questions by subject')}>
          <div className="space-y-2 p-4">
            {s.bySubject.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{t('এখনো কোনো প্রশ্ন নেই', 'No questions yet')}</p> : s.bySubject.map((d) => (
              <div key={d.subject} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-sm">
                <span className="truncate">{d.subject || t('নির্ধারিত নয়', 'Not set')}</span>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${(d.n / maxSub) * 100}%` }} /></div>
                <span className="text-right tabular-nums text-slate-500">{uiNum(d.n)}</span>
              </div>
            ))}
            {s.byType.length > 0 && <div className="flex flex-wrap gap-1.5 pt-2">{s.byType.map((d) => <Badge key={d.type}>{typeLabel(d.type as never, lang)}: {uiNum(d.n)}</Badge>)}</div>}
          </div>
        </Card>
      </div>
      <Card title={t('ডিফল্ট দৈনিক AI সীমা', 'Default daily AI limit')}>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <Field label={t('প্রতি শিক্ষক প্রতিদিন (০ = সীমা নেই)', 'Per teacher per day (0 = no limit)')}>{(id) => <Input id={id} type="number" min={0} className="w-40" value={limit} onChange={(e) => setLimit(e.target.value)} />}</Field>
          <Button variant="primary" onClick={saveLimit}>{t('সংরক্ষণ', 'Save')}</Button>
          <p className="text-sm text-slate-500">{t('কোনো শিক্ষকের আলাদা সীমা দিলে সেটাই প্রযোজ্য হবে।', "A teacher's own limit, when set, overrides this.")}</p>
        </div>
      </Card>
      <SpendCapCard />
      <SecurityCard />
      <AuditLogCard />
    </div>
  )
}

// ---------- spend guard: all AI calls of the whole site in one day ----------
function SpendCapCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [s, reload] = useLoad<{ cap: number; used: number; level: 0 | 80 | 100 }>('/admin/spend')
  const [cap, setCap] = useState('')
  useEffect(() => { if (s) setCap(String(s.cap)) }, [s])
  if (!s) return null
  const save = async () => {
    try { await api('/admin/settings', { method: 'PUT', body: { ai_daily_call_cap: cap.trim() || '0' } }); toast(t('সংরক্ষিত', 'Saved')); reload() } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const pct = s.cap ? Math.min(100, Math.round((s.used / s.cap) * 100)) : 0
  return (
    <Card title={t('সারা সাইটের দৈনিক AI কল সীমা', 'Daily AI cap for the whole site')}>
      <div className="space-y-3 p-4">
        <p className="text-sm text-slate-500">{t('সব মডেল মিলিয়ে আজ মোট কতবার AI ডাকা যাবে (ব্যর্থ চেষ্টাও গোনা হয়)। পেইড API key-এর খরচ আটকে রাখে। ৮০% ও ১০০% হলে অ্যাডমিনদের ইমেইল যায়; ১০০% হলে আগামীকাল পর্যন্ত নতুন AI কাজ বন্ধ থাকে। ০ = সীমা নেই।', 'How many AI calls all models together may make today (failed tries count too). It caps what paid API keys can cost. Admins get an email at 80% and 100%; at 100% new AI runs stop until tomorrow. 0 = no cap.')}</p>
        <p className="text-sm">{t('আজ ব্যবহার:', 'Used today:')} <b className="tabular-nums">{uiNum(s.used)}</b>{s.cap ? <> / <span className="tabular-nums">{uiNum(s.cap)}</span></> : <> · {t('সীমা নেই', 'no cap')}</>}
          {s.level === 100 && <Badge color="red" className="ml-2">{t('সীমা শেষ', 'Cap reached')}</Badge>}{s.level === 80 && <Badge color="amber" className="ml-2">{t('৮০% পার', 'Over 80%')}</Badge>}</p>
        {s.cap > 0 && <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className={cx('h-2 rounded-full', s.level === 100 ? 'bg-red-500' : s.level === 80 ? 'bg-amber-500' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div>}
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('দিনে সর্বোচ্চ AI কল (০ = সীমা নেই)', 'Most AI calls per day (0 = no cap)')}>{(id) => <Input id={id} type="number" min={0} className="w-40" value={cap} onChange={(e) => setCap(e.target.value)} />}</Field>
          <Button variant="primary" onClick={save}>{t('সংরক্ষণ', 'Save')}</Button>
        </div>
      </div>
    </Card>
  )
}

// ---------- audit log: what admins did ----------
interface AuditRow { id: number; adminId: number | null; adminName: string | null; action: string; target: string; ip: string; createdAt: number; detail: Record<string, unknown> }
const AUDIT_LABEL: Record<string, [string, string]> = {
  login_ok: ['লগইন', 'Login'], login_fail: ['ভুল পাসওয়ার্ড', 'Wrong password'], login_2fa_fail: ['লগইনে ভুল কোড', 'Wrong login code'],
  '2fa_setup': ['২-ধাপ সেটআপ শুরু', '2FA setup started'], '2fa_enable': ['২-ধাপ চালু', '2FA on'], '2fa_disable': ['২-ধাপ বন্ধ', '2FA off'], '2fa_fail': ['ভুল ২-ধাপ কোড', 'Wrong 2FA code'], '2fa_recovery_codes': ['নতুন রিকভারি কোড', 'New recovery codes'],
  provider_create: ['AI মডেল যোগ', 'AI model added'], provider_update: ['AI মডেল বদল', 'AI model changed'], provider_key_change: ['API key বদল', 'API key changed'], provider_delete: ['AI মডেল মোছা', 'AI model deleted'], provider_order: ['মডেলের ক্রম', 'Model order'],
  user_create: ['ব্যবহারকারী তৈরি', 'User created'], user_update: ['ব্যবহারকারী বদল', 'User changed'], user_delete: ['ব্যবহারকারী মোছা', 'User deleted'],
  payment_approve: ['পেমেন্ট অনুমোদন', 'Payment approved'], payment_reject: ['পেমেন্ট বাতিল', 'Payment rejected'],
  settings_change: ['সেটিংস বদল', 'Settings changed'], mail_settings: ['ইমেইল সেটিংস', 'Mail settings'], payment_settings: ['পেমেন্ট সেটিংস', 'Payment settings'], memory_import: ['মেমোরি ইমপোর্ট', 'Memory import'],
}
const AUDIT_RED = new Set(['login_fail', 'login_2fa_fail', '2fa_fail', '2fa_disable', 'provider_key_change', 'provider_delete', 'user_delete'])

function AuditLogCard() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [action, setAction] = useState('')
  const [data, reload] = useLoad<{ rows: AuditRow[]; actions: string[] }>(`/admin/audit${action ? `?action=${encodeURIComponent(action)}` : ''}`)
  const label = (a: string) => (AUDIT_LABEL[a] ?? [a, a])[lang === 'bn' ? 0 : 1]
  const [limit, more] = useMore(data?.rows.length ?? 0, 30, action)
  return (
    <Card title={t('অডিট লগ', 'Audit log')} actions={<>
      <Select aria-label={t('কাজের ধরন', 'Action')} value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">{t('সব কাজ', 'All actions')}</option>
        {(data?.actions ?? []).map((a) => <option key={a} value={a}>{label(a)}</option>)}
      </Select>
      <IconButton label={t('আবার লোড', 'Reload')} onClick={reload}><RefreshCw className="size-4" /></IconButton>
    </>}>
      {!data ? <div className="grid place-items-center py-10"><Spinner /></div> : data.rows.length === 0 ? <Empty icon={<ShieldCheck className="size-5" />} title={t('এখনো কিছু লেখা হয়নি', 'Nothing recorded yet')} /> : (<>
        <p className="px-4 pt-3 text-xs text-slate-500">{t('অ্যাডমিনরা কী করেছেন — শেষ ২০০টি। কোনো key, পাসওয়ার্ড বা কোড এখানে রাখা হয় না।', 'What admins did — the latest 200. No key, password or code is ever kept here.')}</p>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.rows.slice(0, limit).map((r) => (
            <li key={r.id} className="px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color={AUDIT_RED.has(r.action) ? 'red' : 'slate'}>{label(r.action)}</Badge>
                <span className="font-medium">{r.adminName ?? '—'}</span>
                {r.target && <span className="text-slate-500">#{r.target}</span>}
                <span className="ml-auto whitespace-nowrap text-xs text-slate-500">{fmtDate(r.createdAt, lang)} · <code>{r.ip || '—'}</code></span>
              </div>
              {r.detail && Object.keys(r.detail).length > 0 && <p className="mt-0.5 line-clamp-2 break-all font-mono text-xs text-slate-500">{JSON.stringify(r.detail)}</p>}
            </li>
          ))}
        </ul>
        {more}
      </>)}
    </Card>
  )
}

// ---------- users ----------
interface AdminUser { id: number; username: string; name: string; role: Role; active: boolean; dailyAiLimit: number | null; questions: number; aiToday: number; aiTotal: number; phone: string; email: string; planKind: 'free' | 'paid' | 'unlimited'; planUntil: number | null; freeAi: number | null; freeImages: number | null; freePapers: number | null; limitRequest: { note: string; at: number } | null; packageId: string | null; packageName: string | null; packageUntil: number | null; credits: number }

/** The plan as it stands today: a paid plan past its end is free again. */
function PlanBadge({ u }: { u: Pick<AdminUser, 'role' | 'planKind' | 'planUntil' | 'packageName' | 'packageUntil' | 'credits'> }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const day = (ms: number) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB')
  if (u.role === 'admin' || u.planKind === 'unlimited') return <Badge color="green">{t('আনলিমিটেড', 'Unlimited')}</Badge>
  if (u.planKind === 'paid' && (u.planUntil ?? 0) > Date.now()) return <Badge color="green" className="whitespace-nowrap">{t('পেইড', 'Paid')} · {day(u.planUntil!)}</Badge>
  // a free account may also hold a package and credits: the admin must see what the teacher paid for
  const pkg = u.packageName && (u.packageUntil ?? 0) > Date.now()
  return (<>
    {pkg ? <Badge color="brand" className="whitespace-nowrap">{u.packageName} · {day(u.packageUntil!)}</Badge>
      : <Badge color={u.planKind === 'paid' ? 'amber' : 'slate'}>{u.planKind === 'paid' ? t('মেয়াদ শেষ', 'Expired') : t('ফ্রি', 'Free')}</Badge>}
    {u.credits > 0 && <Badge color="amber" className="ml-1 whitespace-nowrap">{t(`${uiNum(u.credits)} ক্রেডিট`, `${u.credits} credits`)}</Badge>}
  </>)
}
const dayInput = (ms: number | null | undefined) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '')

function UsersTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const me = useAuth((s) => s.user)!
  const [list, reload] = useLoad<AdminUser[]>('/admin/users')
  const [offers] = useLoad<{ packages: { id: string; name: string }[] }>('/admin/plan-settings')
  const [edit, setEdit] = useState<Partial<AdminUser> & { password?: string } | null>(null)
  const [del, setDel] = useState<AdminUser | null>(null)
  const [showPw, setShowPw] = useState(false)
  const [login, setLogin] = useState<{ username: string; password: string } | null>(null)
  useEffect(() => { if (!edit) setShowPw(false) }, [edit])
  const save = async () => {
    if (!edit) return
    try {
      if (edit.planKind === 'paid' && !edit.planUntil) return toast(t('পেইড প্ল্যানের শেষ তারিখ দিন', 'Set the end date of the paid plan'), 'error')
      const body = { username: edit.username, name: edit.name, role: edit.role, active: edit.active, dailyAiLimit: edit.dailyAiLimit ?? null, password: edit.password || undefined, planKind: edit.planKind, planUntil: edit.planUntil, ...(edit.id && edit.planKind === 'free' ? { freeAi: edit.freeAi ?? null, freeImages: edit.freeImages ?? null, freePapers: edit.freePapers ?? null } : {}),
        ...(edit.id && edit.role !== 'admin' ? { packageId: edit.packageId ?? '', packageUntil: edit.packageUntil ?? null, credits: edit.credits ?? 0 } : {}) }
      if (edit.id && edit.packageId && !edit.packageUntil) return toast(t('প্যাকেজের শেষ তারিখ দিন', 'Set the end date of the package'), 'error')
      if (edit.id) await api(`/admin/users/${edit.id}`, { method: 'PUT', body })
      else await api('/admin/users', { body })
      // a new account or a new password: offer the login details to pass on to the teacher
      if (edit.password) setLogin({ username: edit.username ?? '', password: edit.password })
      setEdit(null); setShowPw(false); reload(); toast(t('সংরক্ষিত', 'Saved'))
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  return (
    <Card title={t('ব্যবহারকারী', 'Users')} actions={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit({ role: 'teacher', active: true, dailyAiLimit: null, username: '', name: '', password: '', planKind: 'unlimited' })}>{t('শিক্ষক যোগ', 'Add teacher')}</Button>}>
      {!list ? <div className="grid place-items-center py-10"><Spinner /></div> : (<>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 lg:hidden">
          {list.map((u) => (
            <li key={u.id} className={cx('flex items-start gap-2 px-4 py-3', !u.active && 'opacity-50')}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5"><span className="font-medium">{u.name}</span>
                  <Badge color={u.role === 'admin' ? 'brand' : 'slate'}>{u.role === 'admin' ? t('অ্যাডমিন', 'Admin') : t('শিক্ষক', 'Teacher')}</Badge>
                  <PlanBadge u={u} />
                  {u.limitRequest && <Badge color="amber">{t('লিমিট চেয়েছেন', 'Wants more')}</Badge>}
                  {!u.active && <Badge color="red">{t('বন্ধ', 'Disabled')}</Badge>}</p>
                <p className="text-sm text-slate-500">@{u.username}{u.phone && ` · ${u.phone}`}</p>
                {u.email && <p className="break-all text-xs text-slate-500">{u.email}</p>}
                <p className="mt-1 text-xs text-slate-500">{t('প্রশ্ন', 'Questions')} {uiNum(u.questions)} · {t('আজ AI', 'AI today')} {uiNum(u.aiToday)} · {t('মোট', 'Total')} {uiNum(u.aiTotal)} · {t('সীমা', 'Limit')} {u.dailyAiLimit == null ? t('ডিফল্ট', 'Default') : uiNum(u.dailyAiLimit)}</p>
              </div>
              <IconButton label={t('এডিট', 'Edit')} onClick={() => setEdit({ ...u, password: '' })}><Pencil className="size-4" /></IconButton>
              {u.id !== me.id && <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(u)}><Trash2 className="size-4" /></IconButton>}
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr className="border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-2 font-medium">{t('নাম', 'Name')}</th><th className="px-2 py-2 font-medium">{t('ভূমিকা', 'Role')}</th><th className="px-2 py-2 font-medium">{t('প্ল্যান', 'Plan')}</th>
              <th className="px-2 py-2 text-right font-medium">{t('প্রশ্ন', 'Questions')}</th><th className="px-2 py-2 text-right font-medium">{t('আজ AI', 'AI today')}</th>
              <th className="px-2 py-2 text-right font-medium">{t('মোট AI', 'AI total')}</th><th className="px-2 py-2 text-right font-medium">{t('দৈনিক সীমা', 'Daily limit')}</th><th />
            </tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id} className={cx('border-b border-slate-50 dark:border-slate-800/60', !u.active && 'opacity-50')}>
                  <td className="px-4 py-2"><span className="font-medium">{u.name}</span> <span className="text-slate-500">@{u.username}</span>{!u.active && <Badge color="red" className="ml-1">{t('বন্ধ', 'Disabled')}</Badge>}
                    {(u.phone || u.email) && <div className="text-xs text-slate-500">{[u.phone, u.email].filter(Boolean).join(' · ')}</div>}</td>
                  <td className="px-2 py-2"><Badge color={u.role === 'admin' ? 'brand' : 'slate'}>{u.role === 'admin' ? t('অ্যাডমিন', 'Admin') : t('শিক্ষক', 'Teacher')}</Badge></td>
                  <td className="px-2 py-2"><PlanBadge u={u} />{u.limitRequest && <Badge color="amber" className="ml-1">{t('লিমিট চেয়েছেন', 'Wants more')}</Badge>}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{uiNum(u.questions)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{uiNum(u.aiToday)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{uiNum(u.aiTotal)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{u.dailyAiLimit == null ? <span className="text-slate-400">{t('ডিফল্ট', 'Default')}</span> : uiNum(u.dailyAiLimit)}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <IconButton label={t('এডিট', 'Edit')} onClick={() => setEdit({ ...u, password: '' })}><Pencil className="size-4" /></IconButton>
                    {u.id !== me.id && <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(u)}><Trash2 className="size-4" /></IconButton>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('ব্যবহারকারী এডিট', 'Edit user') : t('নতুন শিক্ষক', 'New teacher')}
          footer={<><Button onClick={() => setEdit(null)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" onClick={save}>{t('সংরক্ষণ', 'Save')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('নাম', 'Name')}>{(id) => <Input id={id} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
            <Field label={t('ইউজারনেম', 'Username')}>{(id) => <Input id={id} value={edit.username ?? ''} disabled={!!edit.id} autoComplete="off" onChange={(e) => setEdit({ ...edit, username: e.target.value })} />}</Field>
            <Field label={edit.id ? t('নতুন পাসওয়ার্ড (না বদলালে খালি রাখুন)', 'New password (leave empty to keep)') : t('পাসওয়ার্ড', 'Password')} hint={edit.id ? t('অন্তত ৬ অক্ষর। বদলালে ওই ব্যবহারকারী লগআউট হয়ে যাবেন।', 'At least 6 characters. Changing it logs the user out.') : t('অন্তত ৬ অক্ষর।', 'At least 6 characters.')}>
              {(id) => (
                <div className="flex gap-2">
                  <Input id={id} type={showPw ? 'text' : 'password'} autoComplete="new-password" className="font-mono" value={edit.password ?? ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
                  <IconButton label={showPw ? t('লুকান', 'Hide') : t('দেখান', 'Show')} onClick={() => setShowPw(!showPw)}>{showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</IconButton>
                  <Button icon={<KeyRound className="size-4" />} className="shrink-0" onClick={() => { setEdit({ ...edit, password: makePassword() }); setShowPw(true) }}>{t('বানিয়ে দিন', 'Generate')}</Button>
                </div>
              )}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('ভূমিকা', 'Role')}>{(id) => <Select id={id} value={edit.role} disabled={edit.id === me.id} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}><option value="teacher">{t('শিক্ষক', 'Teacher')}</option><option value="admin">{t('অ্যাডমিন', 'Admin')}</option></Select>}</Field>
              <Field label={t('দৈনিক AI সীমা', 'Daily AI limit')} hint={t('খালি = ডিফল্ট', 'Empty = default')}>{(id) => <Input id={id} type="number" min={0} value={edit.dailyAiLimit ?? ''} onChange={(e) => setEdit({ ...edit, dailyAiLimit: e.target.value === '' ? null : Number(e.target.value) })} />}</Field>
            </div>
            {edit.role !== 'admin' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('প্ল্যান', 'Plan')}>{(id) => <Select id={id} value={edit.planKind ?? 'free'} onChange={(e) => setEdit({ ...edit, planKind: e.target.value as AdminUser['planKind'] })}>
                  <option value="free">{t('ফ্রি', 'Free')}</option><option value="paid">{t('পেইড (মেয়াদসহ)', 'Paid (until a date)')}</option><option value="unlimited">{t('আনলিমিটেড (সবসময়)', 'Unlimited (always)')}</option></Select>}</Field>
                {edit.planKind === 'paid' && <Field label={t('শেষ তারিখ', 'Ends on')}>{(id) => <Input id={id} type="date" value={dayInput(edit.planUntil)} onChange={(e) => setEdit({ ...edit, planUntil: e.target.value ? new Date(e.target.value + 'T23:59:59').getTime() : null })} />}</Field>}
              </div>
            )}
            {edit.id && edit.role !== 'admin' && edit.planKind === 'free' && (
              <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-sm font-medium">{t('এই শিক্ষকের ফ্রি লিমিট', "This teacher's free limits")}</p>
                {edit.limitRequest && <p className="rounded bg-amber-50 px-2 py-1.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{t('অনুরোধ: ', 'Request: ')}{edit.limitRequest.note}</p>}
                <div className="grid grid-cols-3 gap-2">
                  {([['freeAi', t('দিনে AI', 'AI a day')], ['freeImages', t('দিনে ছবি', 'Pictures a day')], ['freePapers', t('প্রশ্নপত্র', 'Papers')]] as const).map(([k, label]) => (
                    <Field key={k} label={label}>{(id) => <Input id={id} type="number" min={0} placeholder={t('সাইটের মতো', 'Site default')} value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value === '' ? null : Number(e.target.value) })} />}</Field>
                  ))}
                </div>
                <p className="text-xs text-slate-500">{t('খালি = সাইটের ফ্রি লিমিট (সাবস্ক্রিপশন › সেটিং)। সংরক্ষণ করলে শিক্ষকের অনুরোধ মিটে যায়।', 'Empty = the site free limit (Subscriptions › settings). Saving answers the teacher’s request.')}</p>
              </div>
            )}
            {edit.id && edit.role !== 'admin' && (
              <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-sm font-medium">{t('প্যাকেজ ও ক্রেডিট', 'Package and credits')}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t('প্যাকেজ', 'Package')}>{(id) => (
                    <Select id={id} value={edit.packageId ?? ''} onChange={(e) => setEdit({ ...edit, packageId: e.target.value || null })}>
                      <option value="">{t('কোনোটি নয়', 'None')}</option>
                      {offers?.packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      {edit.packageId && !offers?.packages.some((p) => p.id === edit.packageId) && <option value={edit.packageId}>{edit.packageName ?? edit.packageId} ({t('বিক্রি বন্ধ', 'off sale')})</option>}
                    </Select>)}</Field>
                  {edit.packageId && <Field label={t('শেষ তারিখ', 'Ends on')}>{(id) => <Input id={id} type="date" value={dayInput(edit.packageUntil)} onChange={(e) => setEdit({ ...edit, packageUntil: e.target.value ? new Date(e.target.value + 'T23:59:59').getTime() : null })} />}</Field>}
                  <Field label={t('ক্রেডিট', 'Credits')}>{(id) => <Input id={id} type="number" min={0} value={edit.credits ?? 0} onChange={(e) => setEdit({ ...edit, credits: Math.max(0, Number(e.target.value) || 0) })} />}</Field>
                </div>
                <p className="text-xs text-slate-500">{t('ভুল অনুমোদন ঠিক করতে বা ক্রেডিট ফেরত দিতে এখানে বদলান।', 'Change these to correct a wrong approval or give credits back.')}</p>
              </div>
            )}
            {edit.id && edit.id !== me.id && <Switch checked={!!edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={t('সক্রিয়', 'Active')} description={t('বন্ধ করলে লগইন করতে পারবেন না', 'When off, the user cannot log in')} />}
          </div>
        </Modal>
      )}
      {login && (
        <Modal open onClose={() => setLogin(null)} title={t('লগইনের তথ্য', 'Login details')}
          footer={<><Button onClick={() => setLogin(null)}>{t('বন্ধ', 'Close')}</Button><Button variant="primary" icon={<Copy className="size-4" />} onClick={() => {
            navigator.clipboard.writeText(loginText(login, lang)).then(() => toast(t('কপি হয়েছে — শিক্ষককে পাঠিয়ে দিন', 'Copied — send it to the teacher')), () => toast(t('কপি করা যায়নি', 'Could not copy'), 'error'))
          }}>{t('কপি করুন', 'Copy')}</Button></>}>
          <p className="mb-2 text-sm text-slate-500">{t('এই তথ্য শিক্ষককে পাঠান। পাসওয়ার্ড পরে আর দেখা যাবে না।', 'Send this to the teacher. The password cannot be seen again later.')}</p>
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">{loginText(login, lang)}</pre>
        </Modal>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} danger onConfirm={async () => { try { await api(`/admin/users/${del!.id}`, { method: 'DELETE' }); reload() } catch (e) { toast(errorText(e, lang), 'error') } }}
        title={t('ব্যবহারকারী মুছবেন?', 'Delete user?')} text={t(`${del?.name ?? ''}-এর অ্যাকাউন্ট ও প্রশ্নপত্র স্থায়ীভাবে মুছে যাবে; তার প্রশ্নগুলো আপনার নামে শেয়ার হিসেবে প্রশ্নব্যাংকে থেকে যাবে। শুধু বন্ধ রাখতে চাইলে এডিট করে "সক্রিয়" বন্ধ করুন।`, `${del?.name ?? ''}'s account and papers will be deleted permanently; their questions stay in the bank, shared, under your name. To only block them, edit and turn off "Active".`)}
        confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
    </Card>
  )
}

/** An easy-to-read password: no 0/O or 1/l/I that get mixed up when typed from a phone message. */
function makePassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const r = crypto.getRandomValues(new Uint32Array(10))
  return Array.from(r, (x) => abc[x % abc.length]).join('')
}
const loginText = (l: { username: string; password: string }, lang: 'bn' | 'en') => lang === 'bn'
  ? `QuestionLens-এ লগইন করুন\nঠিকানা: ${location.origin}\nইউজারনেম: ${l.username}\nপাসওয়ার্ড: ${l.password}`
  : `Log in to QuestionLens\nAddress: ${location.origin}\nUsername: ${l.username}\nPassword: ${l.password}`

// ---------- AI providers ----------
const KIND_LABEL: Record<ProviderKind, string> = { anthropic: 'Claude (Anthropic)', openai: 'OpenAI', gemini: 'Google Gemini', custom: 'OpenAI-compatible' }
const MODEL_HINT: Record<ProviderKind, string> = { anthropic: 'claude-sonnet-5-5', openai: '', gemini: '', custom: '' }
type PForm = Partial<ProviderInfo> & { apiKey?: string }
const CAT_LABEL: Record<ProviderCategory, [string, string]> = {
  text: ['প্রশ্ন ও লেখা', 'Questions and text'], thinking: ['গভীর চিন্তা (ডিপ থিংকিং)', 'Deep thinking'],
  vision: ['ছবি থেকে লেখা', 'Image to text'], fast: ['দ্রুত ও হালকা', 'Fast and light'], other: ['অন্যান্য', 'Other'],
}

/** Hours and minutes in words, for "opens again in …". */
function waitText(sec: number, t: ReturnType<typeof useT>) {
  const h = Math.floor(sec / 3600), m = Math.max(1, Math.ceil((sec % 3600) / 60))
  return h ? t(`${uiNum(h)} ঘণ্টা ${uiNum(m)} মিনিট`, `${h} h ${m} min`) : t(`${uiNum(m)} মিনিট`, `${m} min`)
}

/** One model's line now: calls running and waiting, calls in the last minute and 24 hours against the limits, and why it is skipped. */
function ProviderLiveLine({ l }: { l: ProviderLive }) {
  const t = useT()
  const of = (n: number, max: number) => (max ? `${uiNum(n)}/${uiNum(max)}` : uiNum(n))
  return (
    <div className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
      <p className="flex flex-wrap items-center gap-1.5">
        <span>{t(`এখন চলছে ${uiNum(l.running)} · লাইনে ${uiNum(l.queued)} · শেষ ১ মিনিটে ${of(l.lastMinute, l.limits.rpm)} · ২৪ ঘণ্টায় ${of(l.last24h, l.limits.rpd)}`, `Running ${l.running} · in line ${l.queued} · last minute ${of(l.lastMinute, l.limits.rpm)} · 24 h ${of(l.last24h, l.limits.rpd)}`)}</span>
        {(l.skipped === 'day_limit' || l.skipped === 'account_day_limit') && (
          <Badge color="red">{l.skipped === 'day_limit' ? t('আজকের কলের সীমা শেষ — বাদ যাচ্ছে', 'Daily calls used up — skipped') : t('অ্যাকাউন্টের আজকের সীমা শেষ — বাদ যাচ্ছে', 'Account daily calls used up — skipped')}{l.freesInSec > 0 && <> · {t('খুলবে', 'opens in')} {waitText(l.freesInSec, t)}</>}</Badge>)}
        {l.skipped === 'resting' && <Badge color="amber">{t('বিশ্রামে', 'Resting')}{l.freesInSec > 0 && <> · {waitText(l.freesInSec, t)}</>}</Badge>}
      </p>
      {l.account && (
        <p>{t(`পুরো অ্যাকাউন্ট (${uiNum(l.account.models)}টি মডেল): চলছে ${uiNum(l.account.running)}/${uiNum(l.account.limits.maxParallel)} · লাইনে ${uiNum(l.account.queued)} · শেষ ১ মিনিটে ${of(l.account.lastMinute, l.account.limits.rpm)} · ২৪ ঘণ্টায় ${of(l.account.last24h, l.account.limits.rpd)}`,
          `Whole account (${l.account.models} models): running ${l.account.running}/${l.account.limits.maxParallel} · in line ${l.account.queued} · last minute ${of(l.account.lastMinute, l.account.limits.rpm)} · 24 h ${of(l.account.last24h, l.account.limits.rpd)}`)}</p>)}
    </div>
  )
}

function ProvidersTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [list, reload] = useLoad<ProviderInfo[]>('/admin/providers')
  // each model's line now, asked again every 5 s while this section is open (not while the tab is hidden)
  const [live, setLive] = useState<Map<number, ProviderLive>>(new Map())
  useEffect(() => {
    let stop = false
    const get = () => {
      if (document.hidden) return
      api<ProviderLive[]>('/admin/ai/live').then((r) => { if (!stop) setLive(new Map(r.map((x) => [x.id, x]))) }).catch(() => {})
    }
    get()
    const timer = setInterval(get, 5000)
    return () => { stop = true; clearInterval(timer) }
  }, [])
  const L = (x: [string, string]) => (lang === 'bn' ? x[0] : x[1])
  const [form, setForm] = useState<PForm | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [del, setDel] = useState<ProviderInfo | null>(null)
  const open = (p: PForm) => { setForm(p); setModels([]) }
  const fetchModels = async () => {
    if (!form) return
    setBusy('models')
    try { const r = await api<{ models: string[] }>('/admin/providers/models', { body: { id: form.id, kind: form.kind, baseUrl: form.baseUrl, apiKey: form.apiKey } }); setModels(r.models); if (!r.models.length) toast(t('কোনো মডেল পাওয়া যায়নি', 'No models found'), 'info') }
    catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  const save = async () => {
    if (!form) return
    setBusy('save')
    try {
      if (form.id) await api(`/admin/providers/${form.id}`, { method: 'PUT', body: form })
      else await api('/admin/providers', { body: form })
      setForm(null); reload(); toast(t('সংরক্ষিত', 'Saved'))
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  const test = async (p: ProviderInfo) => {
    setBusy(`test${p.id}`)
    try {
      const r = await api<{ ok: boolean; ms?: number; message?: string }>(`/admin/providers/${p.id}/test`, { body: {} })
      toast(r.ok ? t(`কাজ করছে (${uiNum(((r.ms ?? 0) / 1000).toFixed(1))} সেকেন্ড)`, `Working (${((r.ms ?? 0) / 1000).toFixed(1)} s)`) : `${t('কাজ করছে না', 'Not working')}: ${r.message}`, r.ok ? 'success' : 'error')
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy('') }
  }
  /** Up/down swaps with the next model in the same group; the try order stays one list for the whole site. */
  const move = async (p: ProviderInfo, d: -1 | 1) => {
    if (!list) return
    const ids = list.map((x) => x.id)
    const group = list.filter((x) => x.tier === p.tier && x.category === p.category)
    const other = group[group.indexOf(p) + d]
    if (!other) return
    const i = ids.indexOf(p.id), j = ids.indexOf(other.id)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    try { await api('/admin/providers/order', { body: { ids } }); reload() } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const patch = async (p: ProviderInfo, body: Partial<ProviderInfo>) => { try { await api(`/admin/providers/${p.id}`, { method: 'PUT', body }); reload() } catch (e) { toast(errorText(e, lang), 'error') } }

  const off = list?.filter((p) => p.autoOffAt) ?? []
  const [tierView, setTierView] = useState<'all' | ProviderTier>('all')
  const [catView, setCatView] = useState<'all' | ProviderCategory>('all')
  const shown = (list ?? []).filter((p) => (tierView === 'all' || p.tier === tierView) && (catView === 'all' || p.category === catView))
  const order = new Map((list ?? []).map((p, i) => [p.id, i + 1]))
  return (
    <div className="space-y-4">
      {off.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <p className="font-medium">{t(`${uiNum(off.length)}টি AI মডেল খারাপ ফলাফলের জন্য নিজে থেকে বন্ধ হয়েছে`, `${off.length} AI model(s) were switched off for poor results`)}</p>
          <p className="mt-0.5">{off.map((p) => `${p.name} (${p.autoOffReason})`).join(', ')}. {t('key মুছে ফেলা হয়নি — ঠিক হলে "চালু" করে দিন।', 'Keys were kept: turn it back on when fixed.')}</p>
        </div>
      )}
      <Card title={t('AI সংযোগ', 'AI providers')} actions={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => open({ kind: 'anthropic', name: 'Claude', model: MODEL_HINT.anthropic, vision: true, baseUrl: '', apiKey: '', tier: tierView === 'paid' ? 'paid' : 'free', category: catView === 'all' ? 'text' : catView })}>{t('AI যোগ করুন', 'Add AI')}</Button>}>
        {!list ? <div className="grid place-items-center py-10"><Spinner /></div> : list.length === 0 ? (
          <Empty icon={<Bot className="size-5" />} title={t('এখনো কোনো AI যুক্ত নেই', 'No AI added yet')} text={t('Claude, OpenAI, Gemini বা যেকোনো OpenAI-সামঞ্জস্যপূর্ণ সার্ভিসের API key দিয়ে যুক্ত করুন। key সার্ভারে এনক্রিপ্ট করে রাখা হয়।', 'Add one with an API key from Claude, OpenAI, Gemini or any OpenAI-compatible service. Keys are stored encrypted on the server.')} />
        ) : (<>
          {/* admin-only organising: free and paid keys, each grouped by what the model is for */}
          <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            {(['all', 'free', 'paid'] as const).map((k) => (
              <Button key={k} size="sm" variant={tierView === k ? 'primary' : 'secondary'} onClick={() => setTierView(k)}>
                {k === 'all' ? t('সব', 'All') : k === 'free' ? t('ফ্রি', 'Free') : t('পেইড', 'Paid')} ({uiNum(k === 'all' ? list.length : list.filter((p) => p.tier === k).length)})
              </Button>))}
            <Select aria-label={t('কাজের ধরন', 'Task')} className="!w-auto" value={catView} onChange={(e) => setCatView(e.target.value as typeof catView)}>
              <option value="all">{t('সব ধরনের কাজ', 'All tasks')}</option>
              {PROVIDER_CATEGORIES.map((c) => <option key={c} value={c}>{L(CAT_LABEL[c])}</option>)}
            </Select>
          </div>
          {(['free', 'paid'] as const).filter((tier) => shown.some((p) => p.tier === tier)).map((tier) => (
            <section key={tier}>
              <h3 className="bg-slate-50 px-4 py-2 text-sm font-semibold dark:bg-slate-800/50">{tier === 'free' ? t('ফ্রি API', 'Free APIs') : t('পেইড API', 'Paid APIs')}</h3>
              {PROVIDER_CATEGORIES.filter((c) => shown.some((p) => p.tier === tier && p.category === c)).map((c) => (
                <div key={c}>
                  <p className="px-4 pt-3 text-xs font-medium uppercase tracking-wide text-slate-500">{L(CAT_LABEL[c])} · {uiNum(shown.filter((p) => p.tier === tier && p.category === c).length)}</p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {shown.filter((p) => p.tier === tier && p.category === c).map((p) => (
                    <li key={p.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3', !p.enabled && 'opacity-60')}>
                      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-slate-100 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{uiNum(order.get(p.id) ?? 0)}</span>
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="flex flex-wrap items-center gap-1.5 font-medium">{p.name}{p.isDefault && <Badge color="brand"><Star className="size-3" />{t('ডিফল্ট', 'Default')}</Badge>}<Badge color={p.tier === 'paid' ? 'amber' : 'green'}>{p.tier === 'paid' ? t('পেইড', 'Paid') : t('ফ্রি', 'Free')}</Badge>{p.vision && <Badge>{t('ছবি পড়ে', 'Reads images')}</Badge>}{!p.hasKey && <Badge color="amber">{t('key নেই', 'No key')}</Badge>}{p.hasKey && p.keyHint && <Badge><span className="font-mono">key {p.keyHint}</span></Badge>}{p.autoOffAt && <Badge color="red">{t('অটো বন্ধ', 'Auto-off')}: {p.autoOffReason}</Badge>}</p>
                        <p className="break-all text-sm text-slate-500">{KIND_LABEL[p.kind]} · <code className="text-xs">{p.model}</code>{p.baseUrl && <> · <span className="text-xs">{p.baseUrl}</span></>}</p>
                        <p className="text-xs text-slate-500">{t(`একসাথে ${uiNum(p.maxParallel)}টি কল · মিনিটে ${p.rpm ? uiNum(p.rpm) + 'টি' : 'সীমা নেই'} · দিনে ${p.rpd ? uiNum(p.rpd) + 'টি' : 'সীমা নেই'}`, `${p.maxParallel} at once · ${p.rpm ? p.rpm + ' per minute' : 'no per-minute limit'} · ${p.rpd ? p.rpd + ' per day' : 'no daily limit'}`)}{p.limitScope === 'account' && <> · <Badge>{t('সীমা পুরো অ্যাকাউন্টে', 'Account-wide limits')}</Badge></>}</p>
                        {live.get(p.id) && <ProviderLiveLine l={live.get(p.id)!} />}
                      </div>
                      {/* actions: own row on phones */}
                      <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                        <IconButton label={t('উপরে', 'Up')} onClick={() => move(p, -1)}><ChevronUp className="size-4" /></IconButton>
                        <IconButton label={t('নিচে', 'Down')} onClick={() => move(p, 1)}><ChevronDown className="size-4" /></IconButton>
                        <Switch checked={p.enabled} onChange={(v) => patch(p, { enabled: v })} label={p.enabled ? t('চালু', 'On') : t('বন্ধ', 'Off')} />
                        {!p.isDefault && <Button size="sm" variant="ghost" onClick={() => patch(p, { isDefault: true })}>{t('ডিফল্ট করুন', 'Make default')}</Button>}
                        <Button size="sm" icon={<PlugZap className="size-4" />} loading={busy === `test${p.id}`} onClick={() => test(p)}>{t('পরীক্ষা', 'Test')}</Button>
                        <span className="ml-auto flex sm:ml-0">
                          <IconButton label={t('এডিট', 'Edit')} onClick={() => open({ ...p, apiKey: '' })}><Pencil className="size-4" /></IconButton>
                          <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(p)}><Trash2 className="size-4" /></IconButton>
                        </span>
                      </div>
                    </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
          {shown.length === 0 && <p className="py-8 text-center text-sm text-slate-500">{t('এই ভাগে কোনো AI নেই', 'No AI in this group')}</p>}
        </>)}
      </Card>
      <p className="text-sm text-slate-500">{t('নিজে থেকে মডেল বদল: প্রথমে ডিফল্ট, তারপর এই ক্রমে চেষ্টা হয়। কোনো মডেল ব্যস্ত বা বন্ধ থাকলে কয়েক মিনিট বিশ্রামে যায় আর পরেরটা কাজটা করে। ↑↓ দিয়ে ক্রম বদলান।', 'Automatic switching: the default is tried first, then this order. A busy or failing model rests for a few minutes and the next one does the job. Use ↑↓ to change the order.')}</p>
      <p className="text-sm text-slate-500">{t('যেকোনো AI যুক্ত করলেও সে "AI মেমোরি"-র নিয়ম, নমুনা ও সংশোধন মেনে প্রশ্ন বানাবে — তাই কাজের ধরন ভুলবে না।', 'Every AI you add follows the rules, samples and corrections in "AI memory", so the way of working is never lost.')}</p>

      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? t('AI এডিট', 'Edit AI') : t('AI যোগ করুন', 'Add AI')}
          footer={<><Button onClick={() => setForm(null)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" loading={busy === 'save'} onClick={save}>{t('সংরক্ষণ', 'Save')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('ধরন', 'Type')}>{(id) => (
              <Select id={id} value={form.kind} disabled={!!form.id} onChange={(e) => { const k = e.target.value as ProviderKind; setForm({ ...form, kind: k, name: !form.name || (form.kind && form.name === KIND_LABEL[form.kind]) || form.name === 'Claude' ? KIND_LABEL[k] : form.name, model: !form.model || (form.kind && form.model === MODEL_HINT[form.kind]) ? MODEL_HINT[k] : form.model }) }}>
                {(Object.keys(KIND_LABEL) as ProviderKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </Select>)}</Field>
            <Field label={t('নাম', 'Name')}>{(id) => <Input id={id} value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
            {form.kind === 'custom' && <Field label="Base URL" hint={t('যেমন: https://openrouter.ai/api/v1 — শুধু https:// ঠিকানা চলে', 'e.g. https://openrouter.ai/api/v1 — only https:// addresses work')}>{(id) => <Input id={id} value={form.baseUrl ?? ''} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />}</Field>}
            <Field label="API key" hint={form.id ? t('নতুন key দিলে আগেরটা বদলাবে। খালি রাখলে আগেরটাই থাকবে।', 'A new key replaces the old one. Leave empty to keep it.') : t('key সার্ভারে এনক্রিপ্ট করে রাখা হয়, শিক্ষকরা দেখতে পান না।', 'The key is stored encrypted on the server; teachers never see it.')}>
              {(id) => <PasswordInput id={id} autoComplete="new-password" value={form.apiKey ?? ''} placeholder={form.hasKey ? form.keyHint || '••••••••' : ''} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />}</Field>
            <Field label={t('মডেল', 'Model')}>{(id) => (
              <div className="flex gap-2">
                <Input id={id} list="model-list" value={form.model ?? ''} onChange={(e) => setForm({ ...form, model: e.target.value })} />
                <datalist id="model-list">{models.map((m) => <option key={m} value={m} />)}</datalist>
                <Button icon={<RefreshCw className="size-4" />} loading={busy === 'models'} onClick={fetchModels}>{t('তালিকা', 'List')}</Button>
              </div>)}</Field>
            {models.length > 0 && <p className="text-xs text-slate-500">{t(`${uiNum(models.length)}টি মডেল পাওয়া গেছে — ঘরে লিখতে শুরু করলে তালিকা দেখাবে।`, `${models.length} models found — start typing to see them.`)}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('ফ্রি না পেইড', 'Free or paid')}>{(id) => <Select id={id} value={form.tier ?? 'free'} onChange={(e) => setForm({ ...form, tier: e.target.value as ProviderTier })}><option value="free">{t('ফ্রি', 'Free')}</option><option value="paid">{t('পেইড', 'Paid')}</option></Select>}</Field>
              <Field label={t('কাজের ধরন', 'Task')}>{(id) => <Select id={id} value={form.category ?? 'text'} onChange={(e) => setForm({ ...form, category: e.target.value as ProviderCategory })}>{PROVIDER_CATEGORIES.map((c) => <option key={c} value={c}>{L(CAT_LABEL[c])}</option>)}</Select>}</Field>
            </div>
            <p className="-mt-1 text-xs text-slate-500">{t('শুধু অ্যাডমিন প্যানেলে সাজিয়ে রাখার জন্য। শিক্ষকদের ব্যবহারের সীমা বদলায় না।', 'Only for organising the admin panel. Teacher limits do not change.')}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label={t('একসাথে কতটি কল', 'Calls at once')} hint={t('১–১০০। বেশি হলে শিক্ষকেরা লাইনে অপেক্ষা করবেন।', '1-100. More wait in line.')}>{(id) => <Input id={id} type="number" min={1} max={100} value={form.maxParallel ?? 4} onChange={(e) => setForm({ ...form, maxParallel: e.target.value === '' ? undefined : Number(e.target.value) })} />}</Field>
              <Field label={t('মিনিটে কতটি কল', 'Calls per minute')} hint={t('০ = সীমা নেই।', '0 = no limit.')}>{(id) => <Input id={id} type="number" min={0} max={10000} value={form.rpm ?? 0} onChange={(e) => setForm({ ...form, rpm: e.target.value === '' ? undefined : Number(e.target.value) })} />}</Field>
              <Field label={t('দিনে কলের সীমা', 'Calls per day')} hint={t('০ = সীমা নেই। শেষ হলে মডেলটি বাদ যায়, ২৪ ঘণ্টার পুরোনো কল সরলে আবার চলে।', '0 = no limit. When used up the model is skipped until calls older than 24 hours drop off.')}>{(id) => <Input id={id} type="number" min={0} max={1000000} value={form.rpd ?? 0} onChange={(e) => setForm({ ...form, rpd: e.target.value === '' ? undefined : Number(e.target.value) })} />}</Field>
            </div>
            <Switch checked={form.limitScope === 'account'} onChange={(v) => setForm({ ...form, limitScope: v ? 'account' : 'model' })} label={t('সীমা পুরো অ্যাকাউন্টে (একই কী-এর সব মডেল মিলে)', 'Limits for the whole account (all models of the same key together)')}
              description={t('যেমন OpenRouter ফ্রি: একই key-এর সব ফ্রি মডেল মিলে মিনিটে ২০ ও দিনে ৫০ (বা ১০০০)। একই ঠিকানা ও key-এর মডেলগুলোর মধ্যে সবচেয়ে ছোট সীমাটা সবার জন্য খাটে।', 'E.g. OpenRouter free: 20 a minute and 50 (or 1000) a day across all free models of one key. Models with the same address and key share the smallest limit set on any of them.')} />
            <p className="-mt-1 text-xs text-slate-500">{t('ফ্রি key-এর আনুমানিক সীমা: Gemini ফ্রি মিনিটে ~১০, Groq ফ্রি ~৩০, OpenRouter ফ্রি ~২০। পেইড key-এ অনেক বেশি।', 'Rough free-key limits: free Gemini ~10/min, Groq free ~30/min, OpenRouter free ~20/min. Paid keys allow much more.')}</p>
            <Switch checked={form.vision !== false} onChange={(v) => setForm({ ...form, vision: v })} label={t('ছবি পড়তে পারে', 'Can read images')} description={t('ছবি বিশ্লেষণে লাগবে', 'Needed for photo analysis')} />
          </div>
        </Modal>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} danger onConfirm={async () => { await api(`/admin/providers/${del!.id}`, { method: 'DELETE' }); reload() }}
        title={t('AI সংযোগ মুছবেন?', 'Delete AI provider?')} text={t('এই সংযোগ ও তার key মুছে যাবে।', 'This provider and its key will be deleted.')} confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
    </div>
  )
}

// ---------- memory ----------
interface Memory { rules: MemoryRule[]; examples: MemoryExample[]; corrections: MemoryCorrection[]; autoLearn: boolean }
const SCOPE_LABEL: Record<MemoryRule['scopeKind'], [string, string]> = { global: ['সব কাজে', 'Everywhere'], subject: ['বিষয়', 'Subject'], type: ['প্রশ্নের ধরন', 'Question type'], class: ['শ্রেণি', 'Class'] }

function MemoryTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const tax = useAuth((s) => s.taxonomy)
  const [m, reload] = useLoad<Memory>('/admin/memory')
  const [sub, setSub] = useState<'rules' | 'examples' | 'corrections'>('rules')
  const [exLimit, exMore] = useMore(m?.examples.length ?? 0, 30, sub)
  const [ask, askNode] = useAsk()
  const [rule, setRule] = useState<Partial<MemoryRule> | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [importFile, setImportFile] = useState<unknown>(null)
  const call = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); reload(); if (ok) toast(ok) } catch (e) { toast(errorText(e, lang), 'error') } }
  const saveRule = () => rule && call(async () => {
    if (rule.id) await api(`/admin/memory/rules/${rule.id}`, { method: 'PUT', body: rule })
    else await api('/admin/memory/rules', { body: rule })
    setRule(null)
  }, t('সংরক্ষিত', 'Saved'))
  const exportMem = async () => { try { const d = await api('/admin/memory/export'); download(`questionlens-memory-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 2), 'application/json') } catch (e) { toast(errorText(e, lang), 'error') } }
  const pending = m?.corrections.filter((c) => c.status === 'pending').length ?? 0

  const scopeOptions = (k: MemoryRule['scopeKind']) => k === 'subject' ? tax.filter((x) => x.kind === 'subject').map((x) => x.name) : k === 'class' ? tax.filter((x) => x.kind === 'class').map((x) => x.name) : k === 'type' ? ['mcq', 'cq', 'short', 'broad', 'fill', 'tf'] : []

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 basis-full sm:basis-64">
            <p className="font-semibold">{t('AI মেমোরি', 'AI memory')}</p>
            <p className="text-sm text-slate-500">{t('প্রতিটি AI কাজের সময় এই নিয়ম, নমুনা আর সংশোধন AI-কে দেওয়া হয়। মডেল বদলালেও কাজের ধরন একই থাকে। "নিজে নিজে শেখা" চালু থাকলে শিক্ষকের সংশোধন সাথে সাথে মেমোরিতে যোগ হয়, আর না বদলে সংরক্ষণ করা AI প্রশ্ন নমুনা হয়ে যায়।', 'Every AI call gets these rules, samples and approved corrections. The way of working stays the same when you change models.')}</p>
          </div>
          <Switch checked={!!m?.autoLearn} onChange={async (v) => { try { await api('/admin/settings', { method: 'PUT', body: { autoLearn: v } }); reload() } catch (e) { toast(errorText(e, lang), 'error') } }}
            label={t('নিজে নিজে শেখা', 'Self-learning')} />
          <Button size="sm" icon={<Download className="size-4" />} onClick={exportMem}>{t('এক্সপোর্ট', 'Export')}</Button>
          <Button size="sm" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>{t('ইমপোর্ট', 'Import')}</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setImportFile(JSON.parse(await f.text())) } catch { toast(t('ফাইলটি সঠিক নয়', 'Invalid file'), 'error') } }} />
        </div>
        <div className="grid grid-cols-3 gap-1 border-t border-slate-100 px-2 py-2 dark:border-slate-800 sm:flex">
          {([['rules', t('কাজের নিয়ম', 'Rules'), m?.rules.length], ['examples', t('নমুনা প্রশ্ন', 'Samples'), m?.examples.length], ['corrections', t('সংশোধন থেকে শেখা', 'Learned corrections'), pending]] as const).map(([id, label, count]) => (
            <button key={id} onClick={() => setSub(id)} className={cx('flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-center text-sm font-medium leading-tight sm:px-3', sub === id ? 'bg-slate-100 dark:bg-slate-800' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}>
              {label}{count ? <Badge color={id === 'corrections' ? 'amber' : 'slate'}>{uiNum(count)}</Badge> : null}
            </button>
          ))}
        </div>
      </Card>

      {!m ? <div className="grid place-items-center py-10"><Spinner /></div> : sub === 'rules' ? (
        <Card title={t('কাজের নিয়ম', 'Rules')} actions={<Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setRule({ scopeKind: 'global', scopeValue: '', text: '' })}>{t('নিয়ম যোগ', 'Add rule')}</Button>}>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {m.rules.map((r) => (
              <li key={r.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:flex-nowrap sm:items-start', !r.enabled && 'opacity-50')}>
                <Badge color={r.scopeKind === 'global' ? 'brand' : 'slate'} className="mt-0.5 max-w-full shrink-0">{SCOPE_LABEL[r.scopeKind][lang === 'bn' ? 0 : 1]}{r.scopeValue && `: ${r.scopeKind === 'type' ? typeLabel(r.scopeValue as never, lang) : r.scopeValue}`}</Badge>
                <p className="order-last min-w-0 basis-full whitespace-pre-wrap text-sm sm:order-none sm:basis-auto sm:flex-1">{r.text}</p>
                <span className="ml-auto sm:hidden" />
                <Switch checked={r.enabled} onChange={(v) => call(() => api(`/admin/memory/rules/${r.id}`, { method: 'PUT', body: { enabled: v } }))} label={r.enabled ? t('চালু', 'On') : t('বন্ধ', 'Off')} />
                <IconButton label={t('এডিট', 'Edit')} onClick={() => setRule(r)}><Pencil className="size-4" /></IconButton>
                <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => ask(t('নিয়মটি মুছবেন?', 'Delete this rule?'), r.text, () => call(() => api(`/admin/memory/rules/${r.id}`, { method: 'DELETE' })))}><Trash2 className="size-4" /></IconButton>
              </li>
            ))}
          </ul>
        </Card>
      ) : sub === 'examples' ? (
        <Card title={t('নমুনা প্রশ্ন', 'Sample questions')}>
          {m.examples.length === 0 ? <Empty icon={<Star className="size-5" />} title={t('কোনো নমুনা নেই', 'No samples')} text={t('প্রশ্ন ব্যাংকে কোনো ভালো প্রশ্নের পাশে ☆ চাপলে সেটা এখানে নমুনা হিসেবে যোগ হবে। AI একই বিষয় ও ধরনের প্রশ্ন বানানোর সময় এগুলো অনুসরণ করবে।', 'Press ☆ next to a good question in the bank to add it here. The AI follows these when writing questions of the same subject and type.')} /> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.examples.slice(0, exLimit).map((e) => (
                <li key={e.id} className="flex gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="mb-1 flex gap-1.5"><Badge>{typeLabel(e.question.type, lang)}</Badge>{e.question.meta?.subject && <Badge color="brand">{e.question.meta.subject}</Badge>}</div>
                    <MathText text={e.question.stem} mixed={false} block />
                    {e.question.items.map((it, k) => <div key={it.id} className="ml-2 text-slate-600 dark:text-slate-400">{BN_LETTERS[k]}. {it.text}</div>)}
                  </div>
                  <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => ask(t('নমুনাটি মুছবেন?', 'Delete this sample?'), t('AI আর এটা অনুসরণ করবে না।', 'The AI will no longer follow it.'), () => call(() => api(`/admin/memory/examples/${e.id}`, { method: 'DELETE' })))}><Trash2 className="size-4" /></IconButton>
                </li>
              ))}
            </ul>
          )}
          {exMore}
        </Card>
      ) : (
        <Card title={t('সংশোধন থেকে শেখা', 'Learned corrections')}>
          <p className="px-4 pt-3 text-sm text-slate-500">{t('শিক্ষকরা AI-এর প্রশ্ন বদলে সংরক্ষণ করলে এখানে আসে। "রাখুন" চাপলে AI পরের বার এই শিক্ষা মেনে চলবে।', 'These appear when teachers change an AI question before saving. Press "Keep" and the AI follows the lesson next time.')}</p>
          {m.corrections.length === 0 ? <Empty icon={<Brain className="size-5" />} title={t('এখনো কোনো সংশোধন নেই', 'No corrections yet')} /> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.corrections.map((c) => <CorrectionRow key={c.id} c={c} onChange={reload} />)}
            </ul>
          )}
        </Card>
      )}

      {askNode}
      {rule && (
        <Modal open onClose={() => setRule(null)} title={rule.id ? t('নিয়ম এডিট', 'Edit rule') : t('নতুন নিয়ম', 'New rule')}
          footer={<><Button onClick={() => setRule(null)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" disabled={!rule.text?.trim() || (rule.scopeKind !== 'global' && !rule.scopeValue)} onClick={saveRule}>{t('সংরক্ষণ', 'Save')}</Button></>}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('কোথায় প্রযোজ্য', 'Applies to')}>{(id) => (
                <Select id={id} value={rule.scopeKind} onChange={(e) => setRule({ ...rule, scopeKind: e.target.value as MemoryRule['scopeKind'], scopeValue: '' })}>
                  {(Object.keys(SCOPE_LABEL) as MemoryRule['scopeKind'][]).map((k) => <option key={k} value={k}>{SCOPE_LABEL[k][lang === 'bn' ? 0 : 1]}</option>)}
                </Select>)}</Field>
              {rule.scopeKind !== 'global' && <Field label={t('কোনটি', 'Which')}>{(id) => (
                <Select id={id} value={rule.scopeValue} onChange={(e) => setRule({ ...rule, scopeValue: e.target.value })}>
                  <option value="">—</option>
                  {scopeOptions(rule.scopeKind!).map((v) => <option key={v} value={v}>{rule.scopeKind === 'type' ? typeLabel(v as never, lang) : v}</option>)}
                </Select>)}</Field>}
            </div>
            <Field label={t('নিয়ম', 'Rule')} hint={t('সহজ ভাষায় লিখুন, যেমন: "সৃজনশীল প্রশ্নের উদ্দীপক ৪-৬ লাইনের হবে।"', 'Write plainly, e.g. "CQ stimulus should be 4–6 lines."')}>{(id) => <Textarea id={id} rows={4} value={rule.text ?? ''} onChange={(e) => setRule({ ...rule, text: e.target.value })} />}</Field>
          </div>
        </Modal>
      )}
      <Modal open={!!importFile} onClose={() => setImportFile(null)} title={t('মেমোরি ইমপোর্ট', 'Import memory')}
        footer={<>
          <Button onClick={() => setImportFile(null)}>{t('বাতিল', 'Cancel')}</Button>
          <Button variant="danger" onClick={() => { const d = importFile; setImportFile(null); call(() => api('/admin/memory/import', { body: { ...(d as object), replace: true } }), t('ইমপোর্ট হয়েছে', 'Imported')) }}>{t('সব বদলে দিন', 'Replace all')}</Button>
          <Button variant="primary" onClick={() => { const d = importFile; setImportFile(null); call(() => api('/admin/memory/import', { body: { ...(d as object), replace: false } }), t('ইমপোর্ট হয়েছে', 'Imported')) }}>{t('যোগ করুন', 'Add to existing')}</Button>
        </>}>
        <p className="text-slate-600 dark:text-slate-300">{t('ফাইলের নিয়ম, নমুনা ও সংশোধন বর্তমান মেমোরির সাথে যোগ করবেন, নাকি বর্তমান মেমোরি মুছে ফাইলেরটা রাখবেন? "সব বদলে দিন" ফেরানো যাবে না।', 'Add the file\'s rules, samples and corrections to the current memory, or delete the current memory and use the file\'s? "Replace all" cannot be undone.')}</p>
      </Modal>
    </div>
  )
}

function CorrectionRow({ c, onChange }: { c: MemoryCorrection; onChange: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [note, setNote] = useState(c.note)
  const [open, setOpen] = useState(false)
  const put = async (body: object) => { try { await api(`/admin/memory/corrections/${c.id}`, { method: 'PUT', body }); onChange() } catch (e) { toast(errorText(e, lang), 'error') } }
  const [ask, askNode] = useAsk()
  const qText = (q: MemoryCorrection['before']) => [q.stem, ...q.items.map((i, k) => `${BN_LETTERS[k]}. ${i.text}`)].join('\n')
  return (
    <li className="space-y-2 px-4 py-3">
      {askNode}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-sm font-medium"><ChevronRight className={cx('size-4 transition-transform', open && 'rotate-90')} />{c.userName} · {typeLabel(c.before.type, lang)}{c.after.meta?.subject && ` · ${c.after.meta.subject}`}</button>
        <span className="text-xs text-slate-500">{fmtDate(c.createdAt, lang, false)}</span>
        {c.status === 'kept' ? <Badge color="green"><Check className="size-3" />{t('রাখা হয়েছে', 'Kept')}</Badge> : <Badge color="amber">{t('অপেক্ষায়', 'Pending')}</Badge>}
        <div className="ml-auto flex gap-1">
          {c.status === 'pending' ? <Button size="sm" variant="primary" icon={<Check className="size-4" />} onClick={() => put({ status: 'kept', note })}>{t('রাখুন', 'Keep')}</Button>
            : <Button size="sm" onClick={() => put({ status: 'pending' })}>{t('বাদ দিন', 'Un-keep')}</Button>}
          <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => ask(t('সংশোধনটি মুছবেন?', 'Delete this correction?'), t('AI আর এটা থেকে শিখবে না।', 'The AI will no longer learn from it.'), async () => { try { await api(`/admin/memory/corrections/${c.id}`, { method: 'DELETE' }); onChange() } catch (e) { toast(errorText(e, lang), 'error') } })}><Trash2 className="size-4" /></IconButton>
        </div>
      </div>
      {open && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg bg-red-50 p-2 text-sm dark:bg-red-500/10"><p className="mb-1 text-xs font-semibold text-red-700 dark:text-red-300">{t('AI লিখেছিল', 'AI wrote')}</p><p className="whitespace-pre-wrap">{qText(c.before)}</p></div>
          <div className="rounded-lg bg-emerald-50 p-2 text-sm dark:bg-emerald-500/10"><p className="mb-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{t('শিক্ষক ঠিক করেছেন', 'Teacher corrected')}</p><p className="whitespace-pre-wrap">{qText(c.after)}</p></div>
          <div className="sm:col-span-2"><Input placeholder={t('শিক্ষা (ঐচ্ছিক): AI কী মনে রাখবে?', 'Lesson (optional): what should the AI remember?')} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== c.note && put({ note })} /></div>
        </div>
      )}
    </li>
  )
}

// ---------- taxonomy ----------
function TaxonomyTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const tax = useAuth((s) => s.taxonomy)
  const reload = () => useAuth.getState().loadTaxonomy()
  const [newClass, setNewClass] = useState('')
  const [newSubject, setNewSubject] = useState('')
  const [subjectSel, setSubjectSel] = useState<number | null>(null)
  const [newChapter, setNewChapter] = useState('')
  const call = async (fn: () => Promise<unknown>) => { try { await fn(); await reload() } catch (e) { toast(errorText(e, lang), 'error') } }
  const add = (kind: TaxonomyItem['kind'], name: string, parentId?: number) => call(async () => { await api('/admin/taxonomy', { body: { kind, name, parentId } }); toast(t(`"${name.trim()}" যোগ হয়েছে`, `Added "${name.trim()}"`)) })
  const [ask, askNode] = useAsk()
  const remove = (x: TaxonomyItem) => {
    const n = tax.filter((c) => c.kind === 'chapter' && c.parentId === x.id).length
    ask(t(`"${x.name}" মুছবেন?`, `Delete "${x.name}"?`), n ? t(`এর ${uiNum(n)}টি অধ্যায়ও মুছে যাবে।`, `Its ${n} chapters are deleted too.`) : t('ফেরানো যাবে না।', 'This cannot be undone.'),
      () => { if (subjectSel === x.id) setSubjectSel(null); call(() => api(`/admin/taxonomy/${x.id}`, { method: 'DELETE' })) })
  }
  const classes = tax.filter((x) => x.kind === 'class'), subjects = tax.filter((x) => x.kind === 'subject')
  const chapters = tax.filter((x) => x.kind === 'chapter' && x.parentId === subjectSel)
  const row = (x: TaxonomyItem, extra?: ReactNode) => (
    <li key={x.id} className={cx('flex items-center gap-2 px-3 py-1.5 text-sm', x.kind === 'subject' && subjectSel === x.id && 'bg-brand-50 dark:bg-brand-500/10')}>
      <span className={cx('min-w-0 flex-1 truncate', x.kind === 'subject' && 'cursor-pointer')} onClick={() => x.kind === 'subject' && setSubjectSel(x.id)}>{x.name}</span>
      {extra}
      <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600 sm:!size-7" onClick={() => remove(x)}><Trash2 className="size-3.5" /></IconButton>
    </li>
  )
  const adder = (value: string, set: (v: string) => void, onAdd: () => void, ph: string) => (
    <form className="flex gap-2 border-t border-slate-100 p-3 dark:border-slate-800" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(); set('') } }}>
      <Input value={value} onChange={(e) => set(e.target.value)} placeholder={ph} className="!h-9" /><Button size="sm" type="submit" icon={<Plus className="size-4" />}>{t('যোগ', 'Add')}</Button>
    </form>
  )
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card title={t('শ্রেণি', 'Classes')}>
        <ul className="py-1 lg:max-h-[28rem] lg:overflow-y-auto">{classes.map((x) => row(x))}</ul>
        {adder(newClass, setNewClass, () => add('class', newClass), t('নতুন শ্রেণি', 'New class'))}
      </Card>
      <Card title={t('বিষয়', 'Subjects')}>
        <ul className="py-1 lg:max-h-[28rem] lg:overflow-y-auto">{subjects.map((x) => row(x,
          <button title={t('মিশ্র বাংলা-ইংরেজি গণিত ফরমেট', 'Mixed Bangla-English math format')} onClick={() => call(() => api(`/admin/taxonomy/${x.id}`, { method: 'PUT', body: { mixed: !x.mixed } }))}
            className={cx('flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-medium', x.mixed ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'text-slate-400 hover:text-slate-600')}>
            <Sigma className="size-3.5" />{t('মিশ্র', 'Mixed')}
          </button>))}</ul>
        {adder(newSubject, setNewSubject, () => add('subject', newSubject), t('নতুন বিষয়', 'New subject'))}
      </Card>
      <Card title={subjectSel ? `${t('অধ্যায়', 'Chapters')}: ${subjects.find((x) => x.id === subjectSel)?.name ?? ''}` : t('অধ্যায়', 'Chapters')}>
        {!subjectSel ? <p className="p-4 text-sm text-slate-500">{t('অধ্যায় দেখতে "বিষয়" তালিকার কোনো বিষয়ে ট্যাপ করুন।', 'Tap a subject in the list to see its chapters.')}</p> : <>
          <ul className="py-1 lg:max-h-[28rem] lg:overflow-y-auto">{chapters.map((x) => row(x))}</ul>
          {chapters.length === 0 && <p className="px-4 pb-2 text-sm text-slate-500">{t('কোনো অধ্যায় নেই', 'No chapters')}</p>}
          {adder(newChapter, setNewChapter, () => add('chapter', newChapter, subjectSel), t('নতুন অধ্যায়', 'New chapter'))}
        </>}
      </Card>
      <p className="text-sm text-slate-500 xl:col-span-3">{t('"মিশ্র" চালু থাকা বিষয়ে (গণিত, পদার্থ, রসায়ন, ICT…) সমীকরণ বোর্ডের মতো ইংরেজি সংখ্যায় লেখা হয় — ৬ষ্ঠ শ্রেণি থেকে সব শ্রেণিতে।', 'Subjects with "Mixed" on (maths, physics, chemistry, ICT…) write equations with English digits as on board papers — for every class from 6 up.')}</p>
      {askNode}
    </div>
  )
}

// ---------- usage ----------
interface ModelRow { id: number; name: string; model: string; enabled: boolean; autoOffAt: number | null; autoOffReason: string; calls: number; ok: number; fails: number; rateLimited: number; tokensIn: number; tokensOut: number; avgMs: number | null; kept: number; edited: number; deleted: number; successRate: number | null; keepRate: number | null; score: number | null; recentFails: number; recentTotal: number }

function ModelReport() {
  const t = useT()
  const [days, setDays] = useState(30)
  const [rows] = useLoad<ModelRow[]>(`/admin/usage/models?days=${days}`)
  const pct = (v: number | null) => (v == null ? '—' : `${uiNum(Math.round(v * 100))}%`)
  const num = (v: number) => uiNum(v.toLocaleString('en-US'))
  const sorted = rows ? [...rows].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) : null
  const total = rows?.reduce((a, r) => [a[0] + r.tokensIn, a[1] + r.tokensOut], [0, 0]) ?? [0, 0]
  return (
    <Card title={t('কোন মডেল কেমন কাজ করছে', 'How each model performs')} actions={
      <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="!w-auto">
        <option value="7">{t('৭ দিন', '7 days')}</option><option value="30">{t('৩০ দিন', '30 days')}</option><option value="365">{t('১ বছর', '1 year')}</option>
      </Select>}>
      {!sorted ? <div className="grid place-items-center py-10"><Spinner /></div> : sorted.length === 0 ? <Empty icon={<Bot className="size-5" />} title={t('কোনো মডেল নেই', 'No models')} /> : (
        <>
          <p className="px-4 pt-3 text-sm text-slate-500">{t('মোট টোকেন', 'Total tokens')}: <b className="tabular-nums text-slate-700 dark:text-slate-200">{num(total[0])}</b> {t('পাঠানো', 'in')} · <b className="tabular-nums text-slate-700 dark:text-slate-200">{num(total[1])}</b> {t('উত্তর', 'out')}</p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 lg:hidden">
            {sorted.map((r) => (
              <li key={r.id} className={cx('px-4 py-3', !r.enabled && 'opacity-60')}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 font-medium">{r.name}{r.autoOffAt ? <Badge color="red">{t('অটো বন্ধ', 'Auto-off')}</Badge> : !r.enabled && <Badge>{t('বন্ধ', 'Off')}</Badge>}</p>
                    <code className="break-all text-xs text-slate-500">{r.model}</code>
                  </div>
                  {r.score != null && <Badge color={r.score >= 75 ? 'green' : r.score >= 50 ? 'amber' : 'red'}>{t('স্কোর', 'Score')} {uiNum(r.score)}</Badge>}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <div><dt className="inline text-slate-500">{t('সফল', 'Success')}: </dt><dd className="inline tabular-nums">{pct(r.successRate)} ({uiNum(r.ok)}/{uiNum(r.ok + r.fails)})</dd></div>
                  <div><dt className="inline text-slate-500">{t('শেষ ২০টিতে ব্যর্থ', 'Failed (last 20)')}: </dt><dd className={cx('inline tabular-nums', r.recentTotal > 0 && r.recentFails / r.recentTotal >= 0.5 && 'text-red-600')}>{uiNum(r.recentFails)}/{uiNum(r.recentTotal)}</dd></div>
                  <div><dt className="inline text-slate-500">{t('রাখা/বদল/মোছা', 'Kept/edit/del')}: </dt><dd className="inline tabular-nums">{uiNum(r.kept)}/{uiNum(r.edited)}/{uiNum(r.deleted)}</dd></div>
                  <div><dt className="inline text-slate-500">{t('গড় সময়', 'Avg time')}: </dt><dd className="inline tabular-nums">{r.avgMs == null ? '—' : `${uiNum((r.avgMs / 1000).toFixed(1))} ${t('সে.', 's')}`}</dd></div>
                  <div className="col-span-2"><dt className="inline text-slate-500">{t('টোকেন', 'Tokens')}: </dt><dd className="inline tabular-nums">{num(r.tokensIn)} / {num(r.tokensOut)}</dd>{r.rateLimited > 0 && <span className="text-slate-500"> · {t('লিমিট', 'Limited')} {uiNum(r.rateLimited)}</span>}</div>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr className="border-b border-slate-100 dark:border-slate-800">
                <th className="px-4 py-2 font-medium">{t('মডেল', 'Model')}</th>
                <th className="px-2 py-2 text-right font-medium" title={t('সফলতা ৫০% + শিক্ষক রেখেছেন ৩৫% + গতি ১৫%', 'success 50% + kept 35% + speed 15%')}>{t('স্কোর', 'Score')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('সফল', 'Success')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('শেষ ২০টিতে ব্যর্থ', 'Failed (last 20)')}</th>
                <th className="px-2 py-2 text-right font-medium" title={t('শিক্ষক অপরিবর্তিত রেখেছেন / বদলেছেন / মুছেছেন', 'kept / edited / deleted by teachers')}>{t('রাখা / বদল / মোছা', 'Kept / edited / deleted')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('গড় সময়', 'Avg time')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('টোকেন (পাঠানো / উত্তর)', 'Tokens (in / out)')}</th>
                <th className="px-2 py-2 text-right font-medium" title={t('ফ্রি লিমিট শেষ — খারাপ ফলাফল হিসেবে ধরা হয় না', 'Free-tier limit hits: not counted as bad results')}>{t('লিমিট', 'Limited')}</th>
              </tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id} className={cx('border-b border-slate-50 dark:border-slate-800/60', !r.enabled && 'opacity-60')}>
                    <td className="px-4 py-1.5"><span className="font-medium">{r.name}</span> <code className="text-xs text-slate-500">{r.model}</code>
                      {r.autoOffAt ? <Badge color="red" className="ml-1">{t('অটো বন্ধ', 'Auto-off')}</Badge> : !r.enabled && <Badge className="ml-1">{t('বন্ধ', 'Off')}</Badge>}</td>
                    <td className="px-2 py-1.5 text-right">{r.score == null ? '—' : <Badge color={r.score >= 75 ? 'green' : r.score >= 50 ? 'amber' : 'red'}>{uiNum(r.score)}</Badge>}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{pct(r.successRate)} <span className="text-xs text-slate-400">({uiNum(r.ok)}/{uiNum(r.ok + r.fails)})</span></td>
                    <td className={cx('px-2 py-1.5 text-right tabular-nums', r.recentTotal && r.recentFails / r.recentTotal >= 0.5 ? 'text-red-600' : 'text-slate-500')}>{uiNum(r.recentFails)}/{uiNum(r.recentTotal)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{uiNum(r.kept)} / {uiNum(r.edited)} / {uiNum(r.deleted)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{r.avgMs == null ? '—' : `${uiNum((r.avgMs / 1000).toFixed(1))} ${t('সে.', 's')}`}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{num(r.tokensIn)} / {num(r.tokensOut)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{uiNum(r.rateLimited)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-xs text-slate-500">{t('কোনো মডেল শেষ ২০টি কাজের ৫০% বা বেশিতে ব্যর্থ হলে নিজে থেকে বন্ধ হয়ে যায় (key মোছে না)। ফ্রি লিমিট শেষ হওয়াকে ব্যর্থ ধরা হয় না। শেষ চালু মডেলটি কখনো বন্ধ হয় না।', 'A model that fails 50% or more of its last 20 jobs is switched off automatically (its key is kept). Free-tier limit hits do not count. The last working model is never switched off.')}</p>
        </>
      )}
    </Card>
  )
}

interface UsageRow { id: number; task: string; ok: number; tokens_in: number | null; tokens_out: number | null; ms?: number | null; error: string | null; created_at: number; user_name: string | null; provider_name: string | null; model: string | null }

function FeedbackTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const L = (x: [string, string]) => (lang === 'bn' ? x[0] : x[1])
  const [rows, reload] = useLoad<Feedback[]>('/feedback/all')
  const [filter, setFilter] = useState<'all' | FeedbackStatus>('all')
  const [replies, setReplies] = useState<Record<number, string>>({})
  const [del, setDel] = useState<number | null>(null)
  const [pics, setPics] = useState<Record<number, string[]>>({})
  const [view, setView] = useState<{ images: string[]; start: number; name: string } | null>(null)
  // the order is fixed when the list loads: a reply or status change must not move the card under the admin's hand
  const order = useRef<number[]>([])
  if (rows && order.current.length !== rows.length) order.current = rows.map((r) => r.id)
  const update = async (id: number, body: { status?: FeedbackStatus; reply?: string }, msg?: string) => {
    try { await api(`/feedback/${id}`, { method: 'PUT', body }); if (msg) toast(msg); reload() } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const showPics = (id: number) => api<string[]>(`/feedback/${id}/images`).then((p) => setPics((x) => ({ ...x, [id]: p })), (e) => toast(errorText(e, lang), 'error'))
  const pos = (id: number) => { const i = order.current.indexOf(id); return i < 0 ? -1 : i }
  const list = (rows ?? []).filter((r) => filter === 'all' || r.status === filter).sort((a, b) => pos(a.id) - pos(b.id))
  const count = (s: FeedbackStatus) => (rows ?? []).filter((r) => r.status === s).length
  return (
    <Card title={t('শিক্ষকদের মতামত, সমস্যা ও প্রস্তাব', 'Teacher feedback, problems and ideas')}
      actions={<div className="flex flex-wrap gap-1">{(['all', 'new', 'seen', 'done'] as const).map((k) => (
        <Button key={k} size="sm" variant={filter === k ? 'primary' : 'secondary'} onClick={() => setFilter(k)}>
          {k === 'all' ? t('সব', 'All') : `${L(STATUS_LABEL[k])} (${uiNum(count(k))})`}
        </Button>))}</div>}>
      {!rows ? <div className="grid place-items-center py-10"><Spinner /></div> : list.length === 0
        ? <Empty icon={<MessageSquareWarning className="size-5" />} title={t('কোনো বার্তা নেই', 'No messages')} />
        : (
          <ul className="space-y-3">
            {list.map((f) => (
              <li key={f.id} className={cx('rounded-lg border p-4', f.status === 'new' ? 'border-amber-300 dark:border-amber-500/40' : 'border-slate-200 dark:border-slate-700')}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{L(FB_KIND[f.kind])}</Badge>
                  <Badge color={STATUS_COLOR[f.status]}>{L(STATUS_LABEL[f.status])}</Badge>
                  <span className="text-sm font-medium">{f.userName ?? t('মুছে ফেলা অ্যাকাউন্ট', 'Deleted account')}</span>
                  {f.page && <code className="text-xs text-slate-500">{f.page}</code>}
                  <span className="ml-auto text-xs text-slate-500">{fmtDate(f.createdAt, lang)}</span>
                  <IconButton label={t('মুছুন', 'Delete')} className="hover:!text-red-600" onClick={() => setDel(f.id)}><Trash2 className="size-4" /></IconButton>
                </div>
                <p className="mt-2 font-semibold">{f.title}</p>
                {f.body && <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{f.body}</p>}
                {!pics[f.id] && (f.imageCount ?? 0) > 0 && <Button size="sm" className="mt-2" onClick={() => showPics(f.id)}>{t(`ছবি দেখুন (${uiNum(f.imageCount!)})`, `Show pictures (${f.imageCount})`)}</Button>}
                {(pics[f.id] ?? f.images).length > 0 && <div className="mt-2 flex flex-wrap gap-2">{(pics[f.id] ?? f.images).map((src, i, all) => (
                  <button key={i} type="button" onClick={() => setView({ images: all, start: i, name: `feedback-${f.id}` })} aria-label={t(`ছবি ${uiNum(i + 1)} বড় করে দেখুন`, `View picture ${i + 1}`)}
                    className="overflow-hidden rounded border border-slate-200 transition hover:border-brand-500 hover:ring-2 hover:ring-brand-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-slate-700">
                    <img src={src} alt="" className="h-28 cursor-zoom-in object-contain" />
                  </button>))}</div>}
                <div className="mt-3 space-y-2">
                  <Textarea rows={2} placeholder={t('উত্তর লিখুন — শিক্ষক তাঁর "মতামত ও সমস্যা" পাতায় দেখবেন', 'Write a reply — the teacher sees it on their Feedback page')}
                    value={replies[f.id] ?? f.reply} onChange={(e) => setReplies({ ...replies, [f.id]: e.target.value })} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" onClick={() => update(f.id, { reply: replies[f.id] ?? f.reply, status: f.status === 'new' ? 'seen' : f.status }, t('উত্তর সংরক্ষিত', 'Reply saved'))}>{t('উত্তর পাঠান', 'Send reply')}</Button>
                    {f.status !== 'seen' && <Button size="sm" onClick={() => update(f.id, { status: 'seen' })}>{t('দেখা হয়েছে', 'Mark seen')}</Button>}
                    {f.status !== 'done' && <Button size="sm" icon={<Check className="size-4" />} onClick={() => update(f.id, { status: 'done' })}>{t('সমাধান হয়েছে', 'Mark done')}</Button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      <Confirm open={del != null} onClose={() => setDel(null)} danger onConfirm={async () => { await api(`/feedback/${del}`, { method: 'DELETE' }); reload() }}
        title={t('বার্তা মুছবেন?', 'Delete message?')} text={t('বার্তা ও ছবি স্থায়ীভাবে মুছে যাবে।', 'The message and its pictures are deleted for good.')} confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
      <ImageViewer images={view?.images ?? []} start={view?.start ?? null} name={view?.name} onClose={() => setView(null)} />
    </Card>
  )
}

function UsageTab() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [all] = useLoad<UsageRow[]>('/admin/usage')
  const [sub, setSub] = useState<'models' | 'log'>('models')
  const [failedOnly, setFailedOnly] = useState(false)
  // ok: 1 done, 0 failed, 2 running now, 3 refused or stopped (not a use)
  const rows = all && (failedOnly ? all.filter((r) => r.ok === 0 || r.ok === 3) : all)
  const result = (r: UsageRow, wide?: boolean) => r.ok === 1 ? <Badge color="green">{t('সফল', 'OK')}</Badge>
    : r.ok === 2 ? <Badge>{t('চলছে', 'Running')}</Badge>
    : r.ok === 3 ? <Badge color="amber" className={wide ? 'max-w-56 truncate' : undefined}>{wide && r.error ? r.error : t('ফেরত/থামানো', 'Refused/stopped')}</Badge>
    : <Badge color="red" className={wide ? 'max-w-56 truncate' : undefined}>{wide && r.error ? r.error : t('ব্যর্থ', 'Failed')}</Badge>
  const [logLimit, logMore] = useMore(rows?.length ?? 0, 40, String(failedOnly))
  const TASK: Record<string, [string, string]> = { extract: ['ছবি পড়া', 'Read image'], generate: ['প্রশ্ন তৈরি', 'Generate'], analyze: ['গাইড বিশ্লেষণ', 'Analyze'], improve: ['উন্নত করা', 'Improve'] }
  return (
    <div className="space-y-4">
    <Segmented label={t('দেখুন', 'View')} value={sub} onChange={setSub} options={[
      { value: 'models', label: t('মডেল রিপোর্ট', 'Model report') },
      { value: 'log', label: t('ব্যবহারের লগ', 'Usage log') },
    ]} />
    {sub === 'models' ? <ModelReport /> : (
    <Card title={t('AI ব্যবহারের লগ (শেষ ৩০০টি)', 'AI usage log (last 300)')} actions={<Switch checked={failedOnly} onChange={setFailedOnly} label={t('শুধু ব্যর্থ ও ফেরত', 'Failed and refused only')} />}>
      {!rows ? <div className="grid place-items-center py-10"><Spinner /></div> : rows.length === 0 ? <Empty icon={<Activity className="size-5" />} title={t('এখনো কোনো ব্যবহার নেই', 'No usage yet')} /> : (<>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 lg:hidden">
          {rows.slice(0, logLimit).map((r) => (
            <li key={r.id} className="px-4 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{(TASK[r.task] ?? [r.task, r.task])[lang === 'bn' ? 0 : 1]} · {r.user_name ?? '—'}</span>
                {result(r)}
              </div>
              <p className="truncate text-xs text-slate-500">{r.provider_name ?? '—'}{r.model && <> · <code>{r.model}</code></>}</p>
              <p className="text-xs text-slate-500">{fmtDate(r.created_at, lang)}{r.tokens_in != null && <> · {t('টোকেন', 'Tokens')} {uiNum(r.tokens_in)} / {uiNum(r.tokens_out ?? 0)}</>}</p>
              {(r.ok === 0 || r.ok === 3) && r.error && <p className={cx('mt-0.5 line-clamp-2 break-words text-xs', r.ok === 3 ? 'text-amber-700' : 'text-red-600')}>{r.error}</p>}
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr className="border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-2 font-medium">{t('সময়', 'Time')}</th><th className="px-2 py-2 font-medium">{t('ব্যবহারকারী', 'User')}</th><th className="px-2 py-2 font-medium">{t('কাজ', 'Task')}</th>
              <th className="px-2 py-2 font-medium">AI</th><th className="px-2 py-2 text-right font-medium">{t('টোকেন', 'Tokens')}</th><th className="px-2 py-2 font-medium">{t('ফল', 'Result')}</th>
            </tr></thead>
            <tbody>
              {rows.slice(0, logLimit).map((r) => (
                <tr key={r.id} className="border-b border-slate-50 dark:border-slate-800/60">
                  <td className="whitespace-nowrap px-4 py-1.5 text-slate-500">{fmtDate(r.created_at, lang)}</td>
                  <td className="px-2 py-1.5">{r.user_name ?? '—'}</td>
                  <td className="px-2 py-1.5">{(TASK[r.task] ?? [r.task, r.task])[lang === 'bn' ? 0 : 1]}</td>
                  <td className="px-2 py-1.5 text-slate-500">{r.provider_name ?? '—'}{r.model && <code className="ml-1 text-xs">{r.model}</code>}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{r.tokens_in != null ? `${uiNum(r.tokens_in)} / ${uiNum(r.tokens_out ?? 0)}` : '—'}</td>
                  <td className="px-2 py-1.5">{result(r, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logMore}
      </>)}
    </Card>
    )}
    </div>
  )
}
