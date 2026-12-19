// Paper tools: exam sets (ক/খ/গ/ঘ), a paper picked from the bank, renaming and copying saved papers.
import { useEffect, useMemo, useState } from 'react'
import { Shuffle, Wand2 } from 'lucide-react'
import { Q_TYPES, type Difficulty, type Question, type QType } from '../../../shared/types.ts'
import { usePaper, newPaperId, DEFAULT_HEADER, DEFAULT_SETTINGS, type PaperState } from '../store/paper.ts'
import { useAuth } from '../store/auth.ts'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { typeLabel, diffLabel } from '../lib/labels.ts'
import { SET_NAMES, makeSet, pickQuestions, rng, type PickRule } from '../lib/sets.ts'
import { Button, Field, Input, Modal, Segmented, Select, Switch, toast } from './ui.tsx'

/** What the server stores for a paper (the same shape the page saves). */
export type PaperSnap = Pick<PaperState, 'id' | 'title' | 'header' | 'settings' | 'questions' | 'texts' | 'styles'>
export const snapOf = (st: PaperSnap): PaperSnap => ({
  id: st.id, title: st.title || st.header.examName || st.header.subject || 'প্রশ্নপত্র',
  header: st.header, settings: st.settings, questions: st.questions, texts: st.texts, styles: st.styles,
})
const savePaper = (p: PaperSnap) => api(`/papers/${p.id}`, { method: 'PUT', body: snapOf(p) })
const savedEvent = () => window.dispatchEvent(new Event('ql-paper-saved'))
/** A title without an old " — সেট খ" ending, so sets of sets do not pile up names. */
const baseTitle = (s: string) => s.replace(/\s*—\s*সেট\s+[কখগঘ]$/, '').trim()

// ---------- sets ----------
export function SetsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [count, setCount] = useState('4')
  const [opts, setOpts] = useState(true)
  const [busy, setBusy] = useState(false)
  const nMcq = usePaper((s) => s.questions.filter((q) => q.type === 'mcq').length)
  const make = async () => {
    setBusy(true)
    try {
      const cur = usePaper.getState()
      const title = baseTitle(cur.title || [cur.header.examName, cur.header.subject].filter(Boolean).join(' — ') || 'প্রশ্নপত্র')
      const seed = Date.now() % 100000
      const n = Number(count)
      // set ক is the open paper itself; the others are new saved papers
      for (let k = 1; k < n; k++) {
        await savePaper({ ...cur, id: newPaperId(), title: `${title} — সেট ${SET_NAMES[k]}`, header: { ...cur.header, setCode: SET_NAMES[k] }, questions: makeSet(cur.questions, seed + k * 7919, opts) })
      }
      cur.set({ title: `${title} — সেট ${SET_NAMES[0]}` })
      cur.setHeader({ setCode: SET_NAMES[0] })
      await savePaper(usePaper.getState())
      savedEvent()
      toast(t(`${uiNum(n)}টি সেট তৈরি হয়েছে। এখন সেট ক খোলা আছে; বাকিগুলো "সংরক্ষিত" তালিকায়। প্রতিটি সেটের উত্তরমালা আলাদা।`, `${n} sets made. Set ক is open; the others are in the saved list. Each set has its own answer key.`))
      onClose()
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title={t('একাধিক সেট বানান (ক/খ/গ/ঘ)', 'Make sets (ক/খ/গ/ঘ)')}
      footer={<><Button onClick={onClose}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" icon={<Shuffle className="size-4" />} loading={busy} disabled={!nMcq} onClick={make}>{t('সেট বানান', 'Make sets')}</Button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600 dark:text-slate-300">{t('প্রতিটি সেটে বহুনির্বাচনি প্রশ্নের ক্রম আলাদা হবে। সৃজনশীল ও অন্য প্রশ্ন একই জায়গায় থাকবে। সঠিক উত্তর তার অপশনের সাথেই সরে যায়, তাই প্রতিটি সেটের উত্তরমালা নিজে থেকে ঠিক থাকে।', 'In each set the MCQs come in a different order. Creative and other questions stay in place. The right answer moves with its option, so each set\'s answer key is right by itself.')}</p>
        {!nMcq && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t('প্রশ্নপত্রে কোনো বহুনির্বাচনি প্রশ্ন নেই।', 'The paper has no MCQs.')}</p>}
        <div className="space-y-1.5">
          <p className="font-medium">{t('কয়টি সেট', 'How many sets')}</p>
          <Segmented size="sm" label={t('কয়টি সেট', 'How many sets')} value={count} onChange={setCount} options={['2', '3', '4'].map((v) => ({ value: v, label: SET_NAMES.slice(0, Number(v)).join(', ') }))} />
        </div>
        <Switch checked={opts} onChange={setOpts} label={t('অপশনের ক্রমও বদলান', 'Shuffle the options too')} description={t('"ক ও খ", "উপরের সবগুলো" ধরনের অপশন থাকলে সেই প্রশ্নের অপশন সরবে না।', 'Questions with options like "ক ও খ" or "all of the above" keep their option order.')} />
      </div>
    </Modal>
  )
}

// ---------- a paper from the bank ----------
type BankQ = Question & { ownerId?: number; ownerName?: string; shared?: boolean }
const RULE_TYPES: QType[] = [...Q_TYPES]

export function AutoPaperModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const tax = useAuth((s) => s.taxonomy)
  const [bank, setBank] = useState<BankQ[] | null>(null)
  const [withShared, setWithShared] = useState(false)
  const [f, setF] = useState({ className: '', subject: '', chapters: [] as string[] })
  const [rules, setRules] = useState<Record<QType, { count: number; difficulty: Difficulty | 'any' }>>(
    Object.fromEntries(RULE_TYPES.map((ty) => [ty, { count: 0, difficulty: 'any' }])) as never)
  const [where, setWhere] = useState<'add' | 'new'>(usePaper.getState().questions.length ? 'new' : 'add')

  useEffect(() => { if (open) setWhere(usePaper.getState().questions.length ? 'new' : 'add') }, [open])
  useEffect(() => {
    if (!open) return
    setBank(null)
    Promise.all([api<BankQ[]>('/questions?scope=mine'), withShared ? api<BankQ[]>('/questions?scope=shared') : Promise.resolve([])])
      .then(([a, b]) => setBank([...a, ...b])).catch((e) => { toast(errorText(e, lang), 'error'); setBank([]) })
  }, [open, withShared, lang])

  const inScope = useMemo(() => (bank ?? []).filter((q) => (!f.className || q.meta.className === f.className) && (!f.subject || q.meta.subject === f.subject)), [bank, f.className, f.subject])
  const chapters = useMemo(() => [...new Set(inScope.map((q) => q.meta.chapter).filter(Boolean))].sort(), [inScope])
  const avail = (ty: QType, d: Difficulty | 'any') => inScope.filter((q) => q.type === ty && (d === 'any' || q.meta.difficulty === d) && (!f.chapters.length || f.chapters.includes(q.meta.chapter))).length
  const wanted = RULE_TYPES.reduce((a, ty) => a + rules[ty].count, 0)

  const make = () => {
    const cur = usePaper.getState()
    const list: PickRule[] = RULE_TYPES.map((ty) => ({ type: ty, ...rules[ty] }))
    const strip = (q: BankQ): Question => { const { ownerId: _o, ownerName: _n, shared: _s, aiOriginal: _a, ...rest } = q; return rest }
    const { picked, short } = pickQuestions((bank ?? []).map(strip), f, list, new Set(where === 'add' ? cur.questions.map((q) => q.id) : []), rng(Date.now() % 1e9))
    if (!picked.length) return toast(t('এই শর্তে ব্যাংকে কোনো প্রশ্ন পাওয়া যায়নি', 'No questions in the bank match'), 'error')
    const apply = async () => {
      if (where === 'new') {
        if (cur.questions.length) { await savePaper(cur); savedEvent() } // the open paper is kept in the saved list
        cur.set({ id: newPaperId(), title: '', questions: picked, texts: {}, styles: {}, header: { ...DEFAULT_HEADER, institution: cur.header.institution, address: cur.header.address, logo: cur.header.logo, className: f.className, subject: f.subject }, settings: { ...DEFAULT_SETTINGS, ...cur.settings, answerAny: {} } })
      } else cur.set({ questions: [...cur.questions, ...picked] })
    }
    apply().then(() => {
      const miss = short.map((x) => t(`${typeLabel(x.rule.type, lang)} ${uiNum(x.missing)}টি কম`, `${x.missing} fewer ${typeLabel(x.rule.type, lang)}`)).join(', ')
      toast(t(`${uiNum(picked.length)}টি প্রশ্ন বসানো হয়েছে`, `${picked.length} questions placed`) + (miss ? ` — ${miss}` : ''), miss ? 'info' : 'success')
      onClose()
    }).catch((e) => toast(errorText(e, lang), 'error'))
  }

  return (
    <Modal open={open} onClose={onClose} title={t('ব্যাংক থেকে প্রশ্নপত্র বানান', 'Make a paper from the bank')}
      footer={<><Button onClick={onClose}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" icon={<Wand2 className="size-4" />} disabled={!bank || !wanted} onClick={make}>{t(`বানান (${uiNum(wanted)}টি)`, `Make (${wanted})`)}</Button></>}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600 dark:text-slate-300">{t('কোন ধরনের কয়টি প্রশ্ন লাগবে বলুন — ব্যাংক থেকে এলোমেলোভাবে বেছে বসানো হবে। AI লাগে না, খরচও নেই।', 'Say how many of each type you need — they are picked at random from the bank. No AI, no cost.')}</p>
        <div className="grid grid-cols-2 gap-2">
          <Select aria-label={t('শ্রেণি', 'Class')} value={f.className} onChange={(e) => setF({ ...f, className: e.target.value, chapters: [] })}>
            <option value="">{t('সব শ্রেণি', 'All classes')}</option>
            {tax.filter((x) => x.kind === 'class').map((c) => <option key={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label={t('বিষয়', 'Subject')} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value, chapters: [] })}>
            <option value="">{t('সব বিষয়', 'All subjects')}</option>
            {tax.filter((x) => x.kind === 'subject').map((c) => <option key={c.id}>{c.name}</option>)}
          </Select>
        </div>
        {chapters.length > 0 && (
          <div className="space-y-1.5">
            <p className="font-medium">{t('অধ্যায় (না বাছলে সব)', 'Chapters (none = all)')}</p>
            <div className="flex flex-wrap gap-1.5">
              {chapters.map((c) => {
                const on = f.chapters.includes(c)
                return <button key={c} type="button" aria-pressed={on} onClick={() => setF({ ...f, chapters: on ? f.chapters.filter((x) => x !== c) : [...f.chapters, c] })}
                  className={on ? 'rounded-full bg-brand-600 px-3 py-1.5 text-white' : 'rounded-full border border-slate-300 px-3 py-1.5 dark:border-slate-600'}>{c}</button>
              })}
            </div>
          </div>
        )}
        <Switch checked={withShared} onChange={setWithShared} label={t('অন্য শিক্ষকদের শেয়ার করা প্রশ্নও নিন', 'Also use questions shared by other teachers')} />
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {RULE_TYPES.map((ty) => {
            const r = rules[ty], have = avail(ty, r.difficulty)
            return (
              <div key={ty} className="grid grid-cols-[1fr_4.5rem_6.5rem] items-center gap-2 px-3 py-2">
                <span><span className="font-medium">{typeLabel(ty, lang)}</span><span className="block text-xs text-slate-500">{bank ? t(`ব্যাংকে আছে ${uiNum(have)}টি`, `${have} in the bank`) : '…'}</span></span>
                <Input type="number" min={0} max={100} aria-label={t(`${typeLabel(ty, lang)} কয়টি`, `How many ${typeLabel(ty, lang)}`)} value={r.count || ''} placeholder="০"
                  onChange={(e) => setRules({ ...rules, [ty]: { ...r, count: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} className={r.count > have && bank ? '!border-amber-500' : ''} />
                <Select aria-label={t('কাঠিন্য', 'Difficulty')} value={r.difficulty} onChange={(e) => setRules({ ...rules, [ty]: { ...r, difficulty: e.target.value as Difficulty | 'any' } })}>
                  <option value="any">{t('যেকোনো', 'Any')}</option>
                  {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => <option key={d} value={d}>{diffLabel(d, lang)}</option>)}
                </Select>
              </div>
            )
          })}
        </div>
        <div className="space-y-1.5">
          <p className="font-medium">{t('কোথায় বসাবে', 'Where')}</p>
          <Segmented size="sm" label={t('কোথায় বসাবে', 'Where')} value={where} onChange={setWhere} options={[
            { value: 'new', label: t('নতুন প্রশ্নপত্রে', 'A new paper') },
            { value: 'add', label: t('এই প্রশ্নপত্রে যোগ', 'Add to this paper') },
          ]} />
          {where === 'new' && usePaper.getState().questions.length > 0 && <p className="text-xs text-slate-500">{t('খোলা প্রশ্নপত্রটি "সংরক্ষিত" তালিকায় থেকে যাবে।', 'The open paper stays in the saved list.')}</p>}
        </div>
      </div>
    </Modal>
  )
}

// ---------- rename / copy a saved paper ----------
export function RenameModal({ id, title, onClose }: { id: string | null; title: string; onClose: (changed: boolean) => void }) {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const [name, setName] = useState(title)
  useEffect(() => setName(title), [title, id])
  const save = async () => {
    const v = name.trim()
    if (!v || !id) return
    try {
      const cur = usePaper.getState()
      if (id === cur.id) { cur.set({ title: v }); await savePaper(usePaper.getState()) }
      else { const d = await api<PaperSnap>(`/papers/${id}`); await savePaper({ ...d, id, title: v }) }
      toast(t('নাম বদলানো হয়েছে', 'Renamed'))
      onClose(true)
    } catch (e) { toast(errorText(e, lang), 'error') }
  }
  return (
    <Modal open={!!id} onClose={() => onClose(false)} title={t('নাম বদলান', 'Rename')}
      footer={<><Button onClick={() => onClose(false)}>{t('বাতিল', 'Cancel')}</Button><Button variant="primary" disabled={!name.trim()} onClick={save}>{t('সংরক্ষণ', 'Save')}</Button></>}>
      <Field label={t('নাম', 'Name')}>{(fid) => <Input id={fid} autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />}</Field>
    </Modal>
  )
}

/** Saves a copy of a saved paper under a new name ("… (কপি)"); returns the new id. */
export async function copyPaper(id: string): Promise<string> {
  const d = await api<PaperSnap>(`/papers/${id}`)
  const nid = newPaperId()
  await savePaper({ ...d, id: nid, title: `${baseTitle(d.title)} (কপি)`, header: { ...DEFAULT_HEADER, ...d.header }, settings: { ...DEFAULT_SETTINGS, ...d.settings } })
  savedEvent()
  return nid
}
