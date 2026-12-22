import { useEffect, useRef, useState } from 'react'
import { MessageSquareWarning, ImagePlus, Send, X, Bug, Lightbulb, MessageCircle } from 'lucide-react'
import { useT, useUi, uiNum } from '../store/ui.ts'
import { api, errorText } from '../lib/api.ts'
import { fmtDate } from '../lib/util.ts'
import { prepareImage, canvasToDataUrl } from '../lib/imageProcessing.ts'
import { Badge, Button, Card, Empty, Field, IconButton, Input, Segmented, Spinner, Textarea, toast } from '../components/ui.tsx'
import { ImageViewer } from '../components/ImageViewer.tsx'
import { KIND_LABEL, STATUS_COLOR, STATUS_LABEL, type Feedback, type FeedbackKind } from '../lib/feedback.ts'

const MAX_IMAGES = 4

/** Teachers report a problem or suggest a feature, with screenshots; the admin replies. */
export function FeedbackPage() {
  const t = useT()
  const lang = useUi((s) => s.lang)
  const L = (x: [string, string]) => (lang === 'bn' ? x[0] : x[1])
  const [kind, setKind] = useState<FeedbackKind>('problem')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [mine, setMine] = useState<Feedback[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<{ images: string[]; start: number; name: string } | null>(null)

  const load = () => api<Feedback[]>('/feedback/mine').then(setMine).catch(() => setMine([]))
  useEffect(() => { load() }, [])

  const addFiles = async (files: Iterable<File>) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    const room = MAX_IMAGES - images.length
    if (list.length > room) toast(t(`সর্বোচ্চ ${uiNum(MAX_IMAGES)}টি ছবি দেওয়া যাবে`, `At most ${MAX_IMAGES} pictures`), 'error')
    // shrink big screenshots so they upload quickly
    const urls = await Promise.all(list.slice(0, Math.max(0, room)).map(async (f) => canvasToDataUrl(await prepareImage(f, { rotation: 0, crop: null, enhance: false, maxSide: 1600 }), 0.82)))
    setImages((x) => [...x, ...urls].slice(0, MAX_IMAGES))
  }
  // Ctrl+V pastes a screenshot straight in
  useEffect(() => {
    const on = (e: ClipboardEvent) => { const fs = [...(e.clipboardData?.files ?? [])]; if (fs.length) { e.preventDefault(); addFiles(fs) } }
    window.addEventListener('paste', on)
    return () => window.removeEventListener('paste', on)
  })

  const send = async () => {
    if (!title.trim()) return toast(t('একটি ছোট শিরোনাম লিখুন', 'Write a short title'), 'error')
    setSending(true)
    try {
      await api('/feedback', { body: { kind, title, body, images, page: location.hash } })
      toast(t('পাঠানো হয়েছে — ধন্যবাদ! এডমিন দেখে উত্তর দেবেন।', 'Sent — thank you! The admin will reply.'))
      setTitle(''); setBody(''); setImages([])
      load()
    } catch (e) { toast(errorText(e, lang), 'error') } finally { setSending(false) }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('মতামত ও সমস্যা', 'Feedback & problems')}</h1>
        <p className="text-slate-500">{t('ব্যবহারে কোনো সমস্যা হলে বা নতুন কিছু চাইলে জানান। ছবি (স্ক্রিনশট) দিলে বুঝতে সহজ হয়।', 'Tell us about a problem or an idea. A screenshot makes it easier to understand.')}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title={t('নতুন বার্তা', 'New message')}>
          <div className="space-y-4 p-4">
            <Segmented label={t('ধরন', 'Kind')} value={kind} onChange={setKind} options={[
              { value: 'problem', label: <span className="flex items-center gap-1.5"><Bug className="size-4" />{t('সমস্যা', 'Problem')}</span> },
              { value: 'feature', label: <span className="flex items-center gap-1.5"><Lightbulb className="size-4" />{t('নতুন ফিচার', 'New feature')}</span> },
              { value: 'other', label: <span className="flex items-center gap-1.5"><MessageCircle className="size-4" />{t('অন্যান্য', 'Other')}</span> },
            ]} />
            <Field label={t('শিরোনাম', 'Title')}>{(id) => <Input id={id} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'feature' ? t('যেমন: প্রশ্নপত্রে জলছাপ দেওয়ার ব্যবস্থা', 'e.g. A watermark on the paper') : t('যেমন: Word ফাইলে ভগ্নাংশ ভেঙে যাচ্ছে', 'e.g. Fractions break in the Word file')} />}</Field>
            <Field label={t('বিস্তারিত', 'Details')} hint={kind === 'problem' ? t('কোন পাতায়, কী করছিলেন, কী হলো — লিখুন।', 'Which page, what you did and what happened.') : undefined}>
              {(id) => <Textarea id={id} rows={5} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
            <div>
              <p className="mb-1.5 text-sm font-medium">{t('ছবি', 'Pictures')} <span className="font-normal text-slate-500">({t(`সর্বোচ্চ ${uiNum(MAX_IMAGES)}টি`, `up to ${MAX_IMAGES}`)}<span className="hidden sm:inline"> · {t('Ctrl+V দিয়ে স্ক্রিনশট পেস্ট করা যায়', 'paste a screenshot with Ctrl+V')}</span>)</span></p>
              <div className="flex flex-wrap gap-2">
                {images.map((src, i) => (
                  <div key={i} className="relative size-24 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                    <button type="button" className="size-full cursor-zoom-in" onClick={() => setView({ images, start: i, name: 'feedback' })} aria-label={t(`ছবি ${uiNum(i + 1)} বড় করে দেখুন`, `View picture ${i + 1}`)}>
                      <img src={src} alt="" className="size-full object-cover" />
                    </button>
                    <IconButton label={t('সরান', 'Remove')} className="!absolute right-1 top-1 !size-6 bg-white/90 hover:!text-red-600" onClick={() => setImages(images.filter((_, k) => k !== i))}><X className="size-3.5" /></IconButton>
                  </div>
                ))}
                {images.length < MAX_IMAGES && (
                  <button type="button" onClick={() => fileRef.current?.click()} className="grid size-24 place-items-center rounded-lg border-2 border-dashed border-slate-300 text-slate-500 hover:border-brand-500 hover:text-brand-600 dark:border-slate-700">
                    <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus className="size-5" />{t('ছবি দিন', 'Add')}</span>
                  </button>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
            </div>
            <Button variant="primary" icon={<Send className="size-4" />} loading={sending} onClick={send}>{t('পাঠান', 'Send')}</Button>
          </div>
        </Card>
        <Card title={t('আমার পাঠানো বার্তা', 'My messages')}>
          {!mine ? <div className="grid place-items-center py-10"><Spinner /></div> : mine.length === 0
            ? <Empty icon={<MessageSquareWarning className="size-5" />} title={t('এখনো কিছু পাঠাননি', 'Nothing sent yet')} />
            : (
              <ul className="space-y-3">
                {mine.map((f) => (
                  <li key={f.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{L(KIND_LABEL[f.kind])}</Badge>
                      <Badge color={STATUS_COLOR[f.status]}>{L(STATUS_LABEL[f.status])}</Badge>
                      <span className="ml-auto text-xs text-slate-500">{fmtDate(f.createdAt, lang)}</span>
                    </div>
                    <p className="mt-1.5 font-medium">{f.title}</p>
                    {f.body && <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{f.body}</p>}
                    {f.images.length > 0 && <div className="mt-2 flex gap-2">{f.images.map((src, i) => (
                      <button key={i} type="button" onClick={() => setView({ images: f.images, start: i, name: `feedback-${f.id}` })} aria-label={t(`ছবি ${uiNum(i + 1)} বড় করে দেখুন`, `View picture ${i + 1}`)}
                        className="overflow-hidden rounded border border-slate-200 transition hover:border-brand-500 hover:ring-2 hover:ring-brand-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-slate-700">
                        <img src={src} alt="" className="size-14 cursor-zoom-in object-cover" />
                      </button>))}</div>}
                    {f.reply && (
                      <div className="mt-2 rounded-md bg-brand-50 p-2 text-sm dark:bg-brand-500/10">
                        <span className="font-semibold">{t('এডমিনের উত্তর:', 'Admin reply:')} </span><span className="whitespace-pre-wrap">{f.reply}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
        </Card>
      </div>
      <ImageViewer images={view?.images ?? []} start={view?.start ?? null} name={view?.name} onClose={() => setView(null)} />
    </div>
  )
}
