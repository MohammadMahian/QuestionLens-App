import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Library, Search, Trash2, FileText, Download, Upload, Share2, Lock, Pencil, CheckSquare, Square as SquareIcon, SlidersHorizontal, X } from 'lucide-react'
import { Q_TYPES, type Difficulty, type Question, type QType } from '../../../shared/types.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { useAuth, isMixedSubject } from '../store/auth.ts'
import { api, errorText } from '../lib/api.ts'
import { Badge, Button, Card, Confirm, Empty, IconButton, Input, Modal, Segmented, Select, Spinner, toast, cx } from '../components/ui.tsx'
import { QuestionEditor } from '../components/QuestionEditor.tsx'
import { MathText } from '../components/MathText.tsx'
import { typeLabel, qLabel, diffLabel, DIFF_COLOR } from '../lib/labels.ts'
import { addToPaper } from '../store/paper.ts'
import { download, uid, BN_LETTERS } from '../lib/util.ts'
import { go } from '../App.tsx'

type BankQ = Question & { ownerId: number; ownerName: string; shared: boolean }

export function BankPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const user = useAuth((s) => s.user)!
  const tax = useAuth((s) => s.taxonomy)
  const [scope, setScope] = useState<'bank' | 'mine' | 'shared'>('bank')
  const [list, setList] = useState<BankQ[] | null>(null)
  const [q, setQ] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [fClass, setFClass] = useState('')
  const [fSubject, setFSubject] = useState('')
  const [fType, setFType] = useState<QType | ''>('')
  const [fDiff, setFDiff] = useState<Difficulty | 'any'>('any')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<BankQ | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setList(null)
    try { setList(await api<BankQ[]>(`/questions?scope=${scope}`)) } catch (e) { toast(errorText(e, lang), 'error'); setList([]) }
  }, [scope, lang])
  useEffect(() => { load(); setSel(new Set()) }, [load])

  const filtered = useMemo(() => {
    // "২৫" finds "25" and the other way round
    const digits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    const needle = digits(q.trim().toLowerCase())
    return (list ?? []).filter((x) =>
      (!fClass || x.meta.className === fClass) && (!fSubject || x.meta.subject === fSubject) && (!fType || x.type === fType) &&
      (fDiff === 'any' || x.meta.difficulty === fDiff) &&
      (!needle || digits([x.stem, x.meta.chapter, ...x.items.map((i) => i.text)].join(' ').toLowerCase()).includes(needle)))
  }, [list, q, fClass, fSubject, fType, fDiff])

  const selected = filtered.filter((x) => sel.has(x.id))
  const mineSelected = selected.filter((x) => x.ownerId === user.id)
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allSel = filtered.length > 0 && filtered.every((x) => sel.has(x.id))

  const del = async () => {
    try {
      await api('/questions/delete', { body: { ids: mineSelected.map((x) => x.id) } })
      toast(t(`${uiNum(mineSelected.length)}টি প্রশ্ন মুছে ফেলা হয়েছে`, `${mineSelected.length} questions deleted`)); setSel(new Set()); load()
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  const share = async (shared: boolean) => {
    try {
      await api('/questions/share', { body: { ids: mineSelected.map((x) => x.id), shared } })
      toast(shared ? t('শেয়ার করা হয়েছে', 'Shared') : t('ব্যক্তিগত করা হয়েছে', 'Made private')); load()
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
  const exportJson = () => {
    const data = { app: 'questionlens', kind: 'questions', version: 1, questions: (selected.length ? selected : filtered).map(({ ownerId: _o, ownerName: _n, shared: _s, ...rest }) => rest) }
    download('questionlens-questions.json', JSON.stringify(data, null, 2), 'application/json')
  }
  const importJson = async (f: File) => {
    try {
      const d = JSON.parse(await f.text())
      const qs = (Array.isArray(d) ? d : d.questions) as Question[]
      if (!Array.isArray(qs) || !qs.every((x) => x && typeof x.stem === 'string' && x.type)) throw new Error('bad')
      // importing the same file twice must not double the bank: skip questions already there
      const key = (x: Question) => x.type + '|' + x.stem.replace(/\s+/g, ' ').trim()
      const have = new Set((list ?? []).filter((x) => x.ownerId === user.id).map(key))
      const fresh = qs.filter((x) => !have.has(key(x)))
      if (fresh.length) await api('/questions', { body: { questions: fresh.map((x) => ({ ...x, id: uid(), aiOriginal: undefined })) } })
      const skipped = qs.length - fresh.length
      toast(t(`${uiNum(fresh.length)}টি প্রশ্ন ইমপোর্ট হয়েছে`, `${fresh.length} questions imported`) + (skipped ? t(` (${uiNum(skipped)}টি আগে থেকেই ছিল)`, ` (${skipped} were already there)`) : ''), fresh.length ? 'success' : 'info'); load()
    } catch { toast(t('ফাইলটি সঠিক QuestionLens JSON নয়', 'Not a valid QuestionLens JSON file'), 'error') }
  }
  const saveEdit = async (x: BankQ) => {
    try { await api(`/questions/${x.id}`, { method: 'PUT', body: x }); setEditing(null); load(); toast(t('সংরক্ষিত', 'Saved')) } catch (e) { toast(errorText(e, lang), 'error') }
  }

  const nFilters = [fClass, fSubject, fType, fDiff !== 'any'].filter(Boolean).length
  const selActions = <>
    <Button size="sm" variant="primary" icon={<FileText className="size-4" />} disabled={!selected.length} onClick={toPaper}>{t('প্রশ্নপত্রে যোগ', 'Add to paper')}</Button>
    {/* sharing and deleting work on the teacher's own questions only; others' are just used */}
    {mineSelected.length > 0 && <>
      <Button size="sm" icon={<Share2 className="size-4" />} onClick={() => share(true)}>{t('শেয়ার', 'Share')}</Button>
      <Button size="sm" icon={<Lock className="size-4" />} onClick={() => share(false)}>{t('ব্যক্তিগত', 'Private')}</Button>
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
        <span className="text-sm text-slate-500">{t(`${uiNum(filtered.length)}টি প্রশ্ন · ${uiNum(selected.length)}টি বাছাই`, `${filtered.length} questions · ${selected.length} selected`)}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <span className="hidden flex-wrap gap-2 sm:flex">{selActions}</span>
          <Button size="sm" icon={<Download className="size-4" />} disabled={!filtered.length} onClick={exportJson}>JSON</Button>
          <Button size="sm" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>{t('ইমপোর্ট', 'Import')}</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = '' }} />
        </div>
      </div>

      {list === null ? <div className="grid place-items-center py-16"><Spinner className="size-7" /></div>
        : filtered.length === 0 ? (
          <Card><Empty icon={<Library className="size-5" />} title={list.length ? t('কিছু পাওয়া যায়নি', 'Nothing found') : t('ব্যাংক এখনো খালি', 'The bank is empty')}
            text={list.length ? t('ফিল্টার বদলে দেখুন।', 'Try other filters.') : t('"প্রশ্ন তৈরি" পাতায় প্রশ্ন বানিয়ে "ব্যাংকে সংরক্ষণ" চাপুন।', 'Make questions on "Create Question" and press "Save to bank".')}
            action={!list.length ? <Button variant="primary" onClick={() => go('create')}>{t('প্রশ্ন তৈরি করুন', 'Create questions')}</Button>
              : <Button onClick={() => { setQ(''); setFClass(''); setFSubject(''); setFType(''); setFDiff('any') }}>{t('ফিল্টার মুছুন', 'Clear filters')}</Button>} /></Card>
        ) : (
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
        )}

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
        text={t(`${uiNum(mineSelected.length)}টি প্রশ্ন স্থায়ীভাবে মুছে যাবে। এটা ফেরানো যাবে না।`, `${mineSelected.length} questions will be deleted permanently. This cannot be undone.`)}
        confirmLabel={t('মুছুন', 'Delete')} cancelLabel={t('বাতিল', 'Cancel')} />
    </div>
  )
}
