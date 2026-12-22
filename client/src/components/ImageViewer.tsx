import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react'
import { useT, uiNum } from '../store/ui.ts'
import { download } from '../lib/util.ts'
import { dataUrlToBlob, imageFileName, stepIndex } from '../lib/imageView.ts'
import { toast } from './ui.tsx'

const ctrl = 'grid size-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70'

/**
 * Opens pictures large on the same page (a lightbox). Pictures are often data: URLs, which browsers
 * refuse to open in a new tab, so nothing here leaves the page. `start` is the picture to show first;
 * null keeps the viewer closed.
 */
export function ImageViewer({ images, start, onClose, name = 'picture' }: { images: string[]; start: number | null; onClose: () => void; name?: string }) {
  const t = useT()
  const open = start !== null && images.length > 0
  const [i, setI] = useState(0)
  const boxRef = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const n = images.length
  const many = n > 1

  useEffect(() => { if (start !== null) setI(Math.min(Math.max(0, start), Math.max(0, n - 1))) }, [start, n])

  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    // the phone's Back button closes the viewer instead of leaving the page (as in Modal)
    const mark = { viewer: Math.random() }
    history.pushState(mark, '')
    let byBack = false
    const onPop = () => { if (history.state === mark) return; byBack = true; closeRef.current() }
    window.addEventListener('popstate', onPop)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('popstate', onPop)
      if (!byBack && history.state === mark) history.back()
      back?.focus?.()
    }
  }, [open])

  if (!open) return null
  const src = images[Math.min(i, n - 1)]
  const go = (d: number) => setI((x) => stepIndex(x, d, n))

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    else if (many && e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    else if (many && e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    else if (e.key === 'Tab') {
      // keep the focus inside the viewer
      const els = [...(boxRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
      if (!els.length) return
      const first = els[0], last = els[els.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
  }

  const save = async () => {
    try {
      const blob = dataUrlToBlob(src) ?? await (await fetch(src)).blob()
      download(imageFileName(many ? `${name}-${i + 1}` : name, blob.type), blob)
    } catch { toast(t('ছবিটি নামানো গেল না', 'Could not download the picture'), 'error') }
  }

  const counter = `${uiNum(i + 1)}/${uiNum(n)}`
  return createPortal(
    <div ref={boxRef} role="dialog" aria-modal="true" aria-label={many ? t(`ছবি ${counter}`, `Picture ${counter}`) : t('ছবি', 'Picture')} onKeyDown={onKey} tabIndex={-1}
      className="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 outline-none animate-fade">
      <div className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 text-white">
        {many && <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium tabular-nums" aria-live="polite">{counter}</span>}
        <div className="ml-auto flex gap-2">
          <button type="button" className={ctrl} onClick={save} aria-label={t('ছবি নামান', 'Download picture')} title={t('ছবি নামান', 'Download picture')}><Download className="size-5" /></button>
          <button ref={closeBtn} type="button" className={ctrl} onClick={onClose} aria-label={t('বন্ধ করুন', 'Close')} title={t('বন্ধ করুন (Esc)', 'Close (Esc)')}><X className="size-5" /></button>
        </div>
      </div>
      {/* a click on the dark area around the picture closes the viewer */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-16" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        <img key={src} src={src} alt={many ? t(`ছবি ${counter}`, `Picture ${counter}`) : t('ছবি', 'Picture')}
          className="max-h-full max-w-full rounded-md object-contain shadow-2xl animate-pop select-none" draggable={false} />
        {many && <>
          <button type="button" className={`${ctrl} absolute left-2 top-1/2 -translate-y-1/2 sm:left-4`} onClick={() => go(-1)} aria-label={t('আগের ছবি', 'Previous picture')} title={t('আগের ছবি', 'Previous picture')}><ChevronLeft className="size-6" /></button>
          <button type="button" className={`${ctrl} absolute right-2 top-1/2 -translate-y-1/2 sm:right-4`} onClick={() => go(1)} aria-label={t('পরের ছবি', 'Next picture')} title={t('পরের ছবি', 'Next picture')}><ChevronRight className="size-6" /></button>
        </>}
      </div>
    </div>,
    document.body,
  )
}
