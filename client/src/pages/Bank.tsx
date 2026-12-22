import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Library, Search, Trash2, FileText, Download, Upload, Share2, Pencil, CheckSquare, Square as SquareIcon, SlidersHorizontal, X } from 'lucide-react'
import { Q_TYPES, type Difficulty, type Question, type QType } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth, isMixedSubject } from '../store/auth.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Confirm, Empty, IconButton, Input, Modal, Segmented, Select, Spinner, toast, cx } from '../components/ui.tsx'
import { QuestionEditor } from '../components/QuestionEditor.tsx'
import { noteReward } from '../components/QuestionList.tsx'
import { MathText } from '../components/MathText.tsx'
import { typeLabel, qLabel, diffLabel, DIFF_COLOR } from '../lib/labels.ts'
import { addToPaper } from '../store/paper.ts'
import { download, uid, BN_LETTERS } from '../lib/util.ts'
import { go } from '../App.tsx'

type BankQ = Question & { ownerId: number; ownerName: string; shared: boolean }
/** questions asked from the server at a time; "show more" asks the next page */
const PAGE = 100

export function BankPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)!
  const tax = useAuth((s) => s.taxonomy)
  const [scope, setScope] = useState<'bank' | 'mine' | 'shared'>('bank')
  const [list, setList] = useState<BankQ[] | null>(null)
  const [total, setTotal] = useState(0)
  const [moreBusy, setMoreBusy] = useState(false)
  const [q, setQ] = useState('')
  const [needle, setNeedle] = useState('') // the search, sent once typing pauses
  const [showFilters, setShowFilters] = useState(false)
  const [fClass, setFClass] = useState('')
  const [fSubject, setFSubject] = useState('')
  const [fType, setFType] = useState<QType | ''>('')
  const [fDiff, setFDiff] = useState<Difficulty | 'any'>('any')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<BankQ | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { const id = setTimeout(() => setNeedle(q.trim()), 300); return () => clearTimeout(id) }, [q])
  // search and filters run on the server ("২৫" still finds "25"), so a big bank is never sent all at once
  const filters = useMemo(() => {
    const p = new URLSearchParams({ scope })
    if (needle) p.set('q', needle)
    if (fClass) p.set('className', fClass)
    if (fSubject) p.set('subject', fSubject)
    if (fType) p.set('type', fType)
    if (fDiff !== 'any') p.set('difficulty', fDiff)
    return p.toString()
  }, [scope, needle, fClass, fSubject, fType, fDiff])
  const anyFilter = !!(needle || fClass || fSubject || fType || fDiff !== 'any')
  // only the newest request may fill the list (an older, slower answer is dropped)
  const ask = useRef(0)
  const fetchPage = useCallback((offset: number, limit = PAGE) => api<{ items: BankQ[]; total: number }>(`/questions?${filters}&limit=${limit}&offset=${offset}`), [filters])
  // keep: after a delete, share, edit or import, ask again for as many as were shown (the server caps it at
  // 500), so a teacher deep in the list is not sent back to the first 100
  const load = useCallback(async (keep = 0) => {
    const n = ++ask.current
    if (!keep) setList(null)
    try { const r = await fetchPage(0, Math.min(Math.max(keep, PAGE), 500)); if (n === ask.current) { setList(r.items); setTotal(r.total) } }
    catch (e) { if (n === ask.current) { toast(errorText(e, lang), 'error'); setList([]); setTotal(0) } }
  }, [fetchPage, lang])
  useEffect(() => { load() }, [load])
  useEffect(() => { setSel(new Set()) }, [scope])
  const more = async () => {
    const n = ask.current
    setMoreBusy(true)
    try {
      const r = await fetchPage(list?.length ?? 0)
      if (n !== ask.current) return
      setList((cur) => { const have = new Set((cur ?? []).map((x) => x.id)); return [...(cur ?? []), ...r.items.filter((x) => !have.has(x.id))] })
      setTotal(r.total)
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setMoreBusy(false) }
  }

  const filtered = list ?? []

  const selected = filtered.filter((x) => sel.has(x.id))
  const mineSelected = selected.filter((x) => x.ownerId === user.id)
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allSel = filtered.length > 0 && filtered.every((x) => sel.has(x.id))

  const del = async () => {
    try {
      await api('/questions/delete', { body: { ids: mineSelected.map((x) => x.id) } })
      toast(t(`${uiNum(mineSelected.length)}টি প্রশ্ন মুছে ফেলা হয়েছে`, `${mineSelected.length} questions deleted`)); setSel(new Set()); load(list?.length)
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const share = async () => {
    try {
      const r = await api<{ rewarded?: number }>('/questions/share', { body: { ids: mineSelected.map((x) => x.id), shared: true } })
      toast(t('শেয়ার করা হয়েছে', 'Shared')); noteReward(r?.rewarded); load(list?.length)
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const toPaper = () => {
    // questions from others are copied so the paper does not depend on them
    const n = addToPaper(selected.map(({ ownerId: _o, ownerName: _n, shared: _s, ...rest }) => rest))
    setSel(new Set()) // so the same questions are not added twice
    const skip = selected.length - n
    if (!n) toast(t('এগুলো আগে থেকেই প্রশ্নপত্রে আছে', 'These are already on the paper'), 'info')
    else toast(t(`${uiNum(n)}টি প্রশ্ন প্রশ্নপত্রে যোগ হয়েছে`, `${n} questions added to the paper`) + (skip ? t(` (${uiNum(skip)}টি আগে থেকেই ছিল)`, ` (${skip} were already there)`) : ''))
  }
  const exportJson = async () => {
    try {
      // nothing picked: every question that matches the search and filters, not only the pages shown
      const all = selected.length ? selected : await api<BankQ[]>(`/questions?${filters}`)
      const data = { app: 'questionlens', kind: 'questions', version: 1, questions: all.map(({ ownerId: _o, ownerName: _n, shared: _s, ...rest }) => rest) }
      download('questionlens-questions.json', JSON.stringify(data, null, 2), 'application/json')
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const importJson = async (f: File) => {
    try {
      const d = JSON.parse(await f.text())
      const qs = (Array.isArray(d) ? d : d.questions) as Question[]
      if (!Array.isArray(qs) || !qs.every((x) => x && typeof x.stem === 'string' && x.type)) throw new Error('bad')
      // importing the same file twice must not double the bank: skip questions already there
      const key = (x: Question) => x.type + '|' + x.stem.replace(/\s+/g, ' ').trim()
      const have = new Set((await api<BankQ[]>('/questions?scope=mine')).map(key)) // all of mine, not only the pages shown
      const fresh = qs.filter((x) => !have.has(key(x)))
      if (fresh.length) await api('/questions', { body: { questions: fresh.map((x) => ({ ...x, id: uid(), aiOriginal: undefined })) } })
      const skipped = qs.length - fresh.length
      toast(t(`${uiNum(fresh.length)}টি প্রশ্ন ইমপোর্ট হয়েছে`, `${fresh.length} questions imported`) + (skipped ? t(` (${uiNum(skipped)}টি আগে থেকেই ছিল)`, ` (${skipped} were already there)`) : ''), fresh.length ? 'success' : 'info'); load(list?.length)
    } catch { toast(t('ফাইলটি সঠিক QuestionLens JSON নয়', 'Not a valid QuestionLens JSON file'), 'error') }
  }
  const saveEdit = async (x: BankQ) => {
    try { const r = await api<{ rewarded?: number }>(`/questions/${x.id}`, { method: 'PUT', body: x }); setEditing(null); load(list?.length); toast(t('সংরক্ষিত', 'Saved')); noteReward(r?.rewarded) } catch (e) { toast(errorText(e, lang), 'error') }
  }

  const nFilters = [fClass, fSubject, fType, fDiff !== 'any'].filter(Boolean).length
  const selActions = <>
    <Button size="sm" variant="primary" icon={<FileText className="size-4" />} disabled={!selected.length} onClick={toPaper}>{t('প্রশ্নপত্রে যোগ', 'Add to paper')}</Button>
    {/* sharing and deleting work on the teacher's own questions only; others' are just used */}
    {mineSelected.length > 0 && <>
      <Button size="sm" icon={<Share2 className="size-4" />} onClick={share}>{t('শেয়ার', 'Share')}</Button>
      <Button size="sm" variant="ghost" className="hover:!text-red-600" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDel(true)}>
        {mineSelected.length < selected.length ? t(`নিজের ${uiNum(mineSelected.length)}টি মুছুন`, `Delete my ${mineSelected.length}`) : t('মুছুন', 'Delete')}</Button>
    </>}
  </>

  return (
    <div className={cx('space-y-5', selected.length > 0 && 'max-sm:pb-28')}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('প্রশ্ন ব্যাংক', 'Question bank')}</h1>
          <p className="text-slate-500">{t('নিজের ও শেয়ার করা প্রশ্ন খুঁজুন, বাছাই করে প্রশ্নপত্রে যোগ করুন।', 'Find your own and shared questions, pick some and add them to a paper.')}</p>
        </div>
        <Segmented label={t('কোন প্রশ্ন', 'Which questions')} value={scope} onChange={setScope} options={[
          { value: 'bank', label: t('সব', 'All') },
          { value: 'mine', label: t('আমার', 'Mine') },
          { value: 'shared', label: t('শেয়ার করা', 'Shared') },
        ]} />
      </div>

      <Card>
        <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input type="search" enterKeyHint="search" className="pl-9 pr-9" placeholder={t('খুঁজুন…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('খুঁজুন', 'Search')} />
              {q && <IconButton label={t('মুছুন', 'Clear')} className="absolute right-0.5 top-1/2 -translate-y-1/2" onClick={() => setQ('')}><X className="size-4" /></IconButton>}
            </div>
            {/* phones: the four filters fold away behind one button */}
            <Button className="sm:hidden" icon={<SlidersHorizontal className="size-4" />} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
              {nFilters > 0 && <Badge color="brand">{uiNum(nFilters)}</Badge>}
            </Button>
          </div>
          <div className={cx('contents', !showFilters && 'max-sm:hidden')}>
          <Select aria-label={t('শ্রেণি', 'Class')} value={fClass} onChange={(e) => setFClass(e.target.value)}>
            <option value="">{t('সব শ্রেণি', 'All classes')}</option>{tax.filter((x) => x.kind === 'class').map((c) => <option key={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label={t('বিষয়', 'Subject')} value={fSubject} onChange={(e) => setFSubject(e.target.value)}>
            <option value="">{t('সব বিষয়', 'All subjects')}</option>{tax.filter((x) => x.kind === 'subject').map((c) => <option key={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label={t('ধরন', 'Type')} value={fType} onChange={(e) => setFType(e.target.value as QType | '')}>
            <option value="">{t('সব ধরন', 'All types')}</option>{Q_TYPES.map((ty) => <option key={ty} value={ty}>{typeLabel(ty, lang)}</option>)}
          </Select>
          <Select aria-label={t('কাঠিন্য', 'Difficulty')} value={fDiff} onChange={(e) => setFDiff(e.target.value as Difficulty | 'any')}>
            <option value="any">{t('সব মান', 'Any level')}</option>
            {(['easy', 'medium', 'hard', ''] as Difficulty[]).map((d) => <option key={d} value={d}>{diffLabel(d, lang)}</option>)}
          </Select>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" icon={allSel ? <CheckSquare className="size-4" /> : <SquareIcon className="size-4" />}
          onClick={() => setSel(allSel ? new Set() : new Set(filtered.map((x) => x.id)))}>{allSel ? t('বাছাই বাতিল', 'Clear selection') : t('সব বাছাই', 'Select all')}</Button>
        <span className="text-sm text-slate-500">{t(`${uiNum(total)}টি প্রশ্ন · ${uiNum(selected.length)}টি বাছাই`, `${total} questions · ${selected.length} selected`)}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <span className="hidden flex-wrap gap-2 sm:flex">{selActions}</span>
          <Button size="sm" icon={<Download className="size-4" />} disabled={!filtered.length} onClick={exportJson}>JSON</Button>
          <Button size="sm" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>{t('ইমপোর্ট', 'Import')}</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = '' }} />
        </div>
      </div>

      {list === null ? <div className="grid place-items-center py-16"><Spinner className="size-7" /></div>
        : filtered.length === 0 ? (
          <Card><Empty icon={<Library className="size-5" />} title={anyFilter ? t('কিছু পাওয়া যায়নি', 'Nothing found') : t('ব্যাংক এখনো খালি', 'The bank is empty')}
            text={anyFilter ? t('ফিল্টার বদলে দেখুন।', 'Try other filters.') : t('"প্রশ্ন তৈরি" পাতায় প্রশ্ন বানিয়ে "ব্যাংকে সংরক্ষণ" চাপুন।', 'Make questions on "Create Question" and press "Save to bank".')}
            action={!anyFilter ? <Button variant="primary" onClick={() => go('create')}>{t('প্রশ্ন তৈরি করুন', 'Create questions')}</Button>
              : <Button onClick={() => { setQ(''); setFClass(''); setFSubject(''); setFType(''); setFDiff('any') }}>{t('ফিল্টার মুছুন', 'Clear filters')}</Button>} /></Card>
        ) : (<>
          <ul className="space-y-2">
            {filtered.map((x) => {
              const mixed = x.mixed ?? isMixedSubject(x.meta.subject)
              const own = x.ownerId === user.id
              return (
                <li key={x.id} className={cx('flex gap-3 rounded-xl border bg-white p-3 shadow-sm dark:bg-slate-900', sel.has(x.id) ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200 dark:border-slate-800')}>
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand-600 sm:mt-1 sm:size-4" checked={sel.has(x.id)} onChange={() => toggle(x.id)} aria-label={t('বাছাই', 'Select')} />
                  <div className="min-w-0 flex-1 cursor-pointer" onClick={() => toggle(x.id)}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Badge>{qLabel(x, lang)}</Badge>
                      {x.meta.difficulty && <Badge color={DIFF_COLOR[x.meta.difficulty]}>{diffLabel(x.meta.difficulty, lang)}</Badge>}
                      {x.meta.className && <Badge color="brand">{x.meta.className}</Badge>}
                      {x.meta.subject && <span className="text-xs text-slate-500">{x.meta.subject}{x.meta.chapter && ` · ${x.meta.chapter}`}</span>}
                      {x.shared && <Badge color="green"><Share2 className="size-3" />{t('শেয়ার', 'Shared')}</Badge>}
                      {x.ownerId !== user.id && <span className="text-xs text-slate-400">— {x.ownerName}</span>}
                      <span className="ml-auto text-xs text-slate-400">{uiNum(x.marks)} {t('নম্বর', 'marks')}</span>
                    </div>
                    <div className="line-clamp-3 text-[15px]"><MathText text={x.stem} mixed={mixed} /></div>
                    {x.type === 'mcq' && (
                      <div className="mt-1 grid grid-cols-2 gap-x-4 text-sm text-slate-600 dark:text-slate-400 sm:grid-cols-4">
                        {x.items.map((it, k) => <span key={it.id} className={cx(x.answer === it.id && 'font-semibold text-emerald-700 dark:text-emerald-400')}>{BN_LETTERS[k]}. <MathText text={it.text} mixed={mixed} /></span>)}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col">
                    {own && <IconButton label={t('এডিট', 'Edit')} onClick={() => setEditing(x)}><Pencil className="size-4" /></IconButton>}
                  </div>
                </li>
              )
            })}
          </ul>
          {filtered.length < total && (
            <div className="flex justify-center p-3">
              <Button size="sm" disabled={moreBusy} icon={moreBusy ? <Spinner className="size-4" /> : undefined} onClick={more}>
                {t(`আরো দেখুন (${uiNum(Math.min(PAGE, total - filtered.length))}টি · মোট ${uiNum(total)})`, `Show more (${Math.min(PAGE, total - filtered.length)} of ${total - filtered.length} left)`)}
              </Button>
            </div>
          )}
        </>)}

      {selected.length > 0 && (
        <div className="fixed inset-x-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:hidden">
          <div className="mb-1.5 flex items-center px-1 text-sm font-medium">
            {t(`${uiNum(selected.length)}টি বাছাই`, `${selected.length} selected`)}
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSel(new Set())}>{t('বাতিল', 'Clear')}</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">{selActions}</div>
        </div>
      )}
      {editing && (
        <Modal open onClose={() => setEditing(null)} title={t('প্রশ্ন এডিট', 'Edit question')} wide
          footer={<><Button onClick={() => setEditing(null)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" onClick={() => saveEdit(editing)}>{t('সংরক্ষণ', 'Save')}</Button></>}>
          <QuestionEditor q={editing} index={0} onChange={(nq) => setEditing({ ...editing, ...nq })} />
        </Modal>
      )}
      <Confirm open={confirmDel} onClose={() => setConfirmDel(false)} onConfirm={del} danger title={t('প্রশ্ন মুছবেন?', 'Delete questions?')}
        text={t(`${uiNum(mineSelected.length)}টি প্রশ্ন আপনার তালিকা থেকে মুছে যাবে। শেয়ার করা প্রশ্ন অন্য শিক্ষকদের জন্য ব্যাংকে থেকে যাবে।`, `${mineSelected.length} questions will be removed from your list. Shared questions stay in the bank for other teachers.`)}
        confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
    </div>
  )
}
