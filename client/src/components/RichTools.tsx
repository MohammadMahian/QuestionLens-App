import { useEffect, useRef, useState } from 'react'
import { Bold, Italic, Underline, Highlighter, Palette, RemoveFormatting } from 'lucide-react'
import { useT } from '../store/ui.ts'
import { toast, cx } from './ui.tsx'

/** Word-like colours: a short row people know, plus any colour from the picker. */
const TEXT_COLORS = ['#000000', '#c8102e', '#e11d48', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#64748b']
const MARKS = ['#fef08a', '#bbf7d0', '#bae6fd', '#fbcfe8', '#fed7aa', '#e9d5ff']

/** The box being edited right now (one at a time), and the words last selected in it. */
const box = () => document.querySelector<HTMLElement>('[data-editing]')
let saved: Range | null = null
function remember() {
  const b = box(), s = getSelection()
  if (b && s && s.rangeCount && b.contains(s.getRangeAt(0).commonAncestorContainer)) saved = s.getRangeAt(0).cloneRange()
}
function restore(): boolean {
  const b = box()
  if (!b) return false
  b.focus()
  if (saved && b.contains(saved.commonAncestorContainer)) { const s = getSelection()!; s.removeAllRanges(); s.addRange(saved) }
  return true
}

/**
 * Colour, highlight, bold, italic and underline for the selected words of the text being edited.
 * Works on any element with data-editing (a contenteditable box); the box turns the result into stored text.
 */
export function RichTools({ className }: { className?: string }) {
  const t = useT()
  const [open, setOpen] = useState<'' | 'color' | 'mark'>('')
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    document.addEventListener('selectionchange', remember)
    const close = (e: MouseEvent) => {
      if (wrap.current?.contains(e.target as Node)) return
      setOpen('')
      // after the colour picker the edit box lost focus: give it back so this click can finish the edit
      const b = box(); if (b && document.activeElement !== b && !b.contains(e.target as Node)) b.focus()
    }
    document.addEventListener('mousedown', close)
    return () => { document.removeEventListener('selectionchange', remember); document.removeEventListener('mousedown', close) }
  }, [])

  const run = (cmd: string, value?: string) => {
    if (!restore()) return toast(t('আগে লেখায় দুইবার ক্লিক করুন, তারপর যে শব্দগুলোর রঙ বদলাবেন সেগুলো সিলেক্ট করুন।', 'Double-click a text first, then select the words to change.'), 'info')
    if (getSelection()?.isCollapsed) return toast(t('যে শব্দগুলো বদলাবেন সেগুলো মাউস টেনে (বা আঙুল চেপে) সিলেক্ট করুন।', 'Select the words to change first.'), 'info')
    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand(cmd, false, value)
    remember()
    setOpen('')
  }
  const keep = (e: React.MouseEvent) => e.preventDefault() // a click on the tools must not end the edit
  const btn = 'grid size-8 place-items-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  const swatch = (c: string, cmd: string) => (
    <button key={c} type="button" onMouseDown={keep} onClick={() => run(cmd, c)} aria-label={c} title={c}
      className="size-6 rounded-md border border-slate-300 dark:border-slate-600" style={{ background: c }} />
  )

  return (
    <div ref={wrap} data-rich-tools className={cx('relative flex items-center gap-0.5', className)}>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => setOpen(open === 'color' ? '' : 'color')} title={t('লেখার রঙ', 'Text colour')} aria-label={t('লেখার রঙ', 'Text colour')}><Palette className="size-4" /></button>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => setOpen(open === 'mark' ? '' : 'mark')} title={t('হাইলাইট', 'Highlight')} aria-label={t('হাইলাইট', 'Highlight')}><Highlighter className="size-4" /></button>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => run('bold')} title={t('বোল্ড (সিলেক্ট করা শব্দ)', 'Bold (selected words)')} aria-label={t('বোল্ড', 'Bold')}><Bold className="size-4" /></button>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => run('italic')} title={t('ইটালিক (সিলেক্ট করা শব্দ)', 'Italic (selected words)')} aria-label={t('ইটালিক', 'Italic')}><Italic className="size-4" /></button>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => run('underline')} title={t('আন্ডারলাইন', 'Underline')} aria-label={t('আন্ডারলাইন', 'Underline')}><Underline className="size-4" /></button>
      <button type="button" className={btn} onMouseDown={keep} onClick={() => run('removeFormat')} title={t('সিলেক্ট করা শব্দের ফরম্যাট মুছুন', 'Clear formatting of selected words')} aria-label={t('ফরম্যাট মুছুন', 'Clear formatting')}><RemoveFormatting className="size-4" /></button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-[230px] rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <p className="mb-1.5 text-xs font-medium text-slate-500">{open === 'color' ? t('লেখার রঙ', 'Text colour') : t('হাইলাইট রঙ', 'Highlight colour')}</p>
          <div className="flex flex-wrap gap-1.5">
            {(open === 'color' ? TEXT_COLORS : MARKS).map((c) => swatch(c, open === 'color' ? 'foreColor' : 'hiliteColor'))}
            {open === 'mark' && <button type="button" onMouseDown={keep} onClick={() => run('hiliteColor', 'transparent')} className="h-6 rounded-md border border-slate-300 px-1.5 text-xs dark:border-slate-600">{t('নেই', 'None')}</button>}
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            {t('নিজের রঙ:', 'Custom:')}
            <input type="color" className="h-7 w-12 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-600"
              onChange={(e) => run(open === 'color' ? 'foreColor' : 'hiliteColor', e.target.value)} />
          </label>
        </div>
      )}
    </div>
  )
}
