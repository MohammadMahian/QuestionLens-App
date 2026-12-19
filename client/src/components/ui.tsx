import { forwardRef, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, CheckCircle2, AlertTriangle, Info, Eye, EyeOff } from 'lucide-react'
import { create } from 'zustand'
import { useUi, uiNum } from '../store/ui.ts'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm disabled:bg-brand-600/50',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
}
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode; loading?: boolean }
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', icon, loading, className, children, disabled, ...rest }, ref) {
  return (
    <button ref={ref} disabled={disabled || loading} {...rest}
      className={cx('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap [&>svg]:shrink-0',
        size === 'sm' ? 'h-8 px-2.5 text-sm' : 'h-10 px-4 text-[15px]', VARIANT[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})

export function IconButton({ label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...rest}
    className={cx('inline-flex size-10 items-center justify-center rounded-md sm:size-8 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-100', className)} />
}

// ---------- Field / inputs ----------
// 16px on phones: iOS zooms the page into any smaller field
const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</label>
      {children(id)}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={cx(inputCls, 'h-10', className)} />
})

/** A password box with an eye button to show or hide what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function PasswordInput({ className, ...rest }, ref) {
  const [show, setShow] = useState(false)
  const bn = useUi((s) => s.lang) === 'bn'
  const label = show ? (bn ? 'পাসওয়ার্ড লুকান' : 'Hide password') : (bn ? 'পাসওয়ার্ড দেখান' : 'Show password')
  return (
    <div className="relative">
      <input ref={ref} {...rest} type={show ? 'text' : 'password'} className={cx(inputCls, 'h-10 pr-11', className)} />
      <button type="button" onClick={() => setShow(!show)} aria-label={label} title={label} aria-pressed={show}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-lg text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 dark:text-slate-400 dark:hover:text-white">
        {show ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
      </button>
    </div>
  )
})

export function Textarea({ className, autoGrow = true, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !autoGrow) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [rest.value, autoGrow])
  return <textarea ref={ref} rows={1} {...rest} className={cx(inputCls, 'resize-none py-2 leading-relaxed', className)} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={cx(inputCls, 'h-10 pr-8', className)}>{children}</select>
}

export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; size?: 'sm' | 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx('rounded-md font-medium transition-colors', size === 'sm' ? 'px-2.5 py-2 text-sm sm:py-1' : 'px-3.5 py-1.5 text-[15px]',
            value === o.value ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4.5' : 'translate-x-0.5')} />
      </button>
      <span className="text-sm">
        <span className="font-medium text-slate-800 dark:text-slate-200">{label}</span>
        {description && <span className="block text-slate-500">{description}</span>}
      </span>
    </label>
  )
}

// ---------- Card / Badge / Empty ----------
export function Card({ className, children, title, actions }: { className?: string; children: ReactNode; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cx('rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      {children}
    </section>
  )
}

const BADGE = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
}
export function Badge({ children, color = 'slate', className }: { children: ReactNode; color?: keyof typeof BADGE; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium', BADGE[color], className)}>{children}</span>
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="mb-1 rounded-full bg-slate-100 p-3 text-slate-500 dark:bg-slate-800">{icon}</div>
      <p className="font-semibold text-slate-800 dark:text-slate-200">{title}</p>
      {text && <p className="max-w-md text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) { return <Loader2 className={cx('size-5 animate-spin text-brand-600', className)} /> }

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean | 'xl' }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // the phone's Back button closes the dialog instead of leaving the page
    const mark = { modal: Math.random() }
    history.pushState(mark, '')
    let byBack = false
    // (a dialog opened on top of this one going back lands on our own entry: stay open)
    const onPop = () => { if (history.state === mark) return; byBack = true; closeRef.current() }
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('keydown', onKey); document.body.style.overflow = prev
      window.removeEventListener('popstate', onPop)
      if (!byBack && history.state === mark) history.back()
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 animate-fade sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !footer) onClose() /* a form (with buttons) closes only by its buttons */ }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl animate-pop dark:bg-slate-900 sm:rounded-2xl', wide === 'xl' ? 'sm:max-w-5xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-lg font-semibold">{title}</h2>
          <IconButton label="বন্ধ / Close" onClick={onClose}><X className="size-5" /></IconButton>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Confirm({ open, title, text, confirmLabel, danger, onConfirm, onClose, cancelLabel = 'বাতিল' }: { open: boolean; title: string; text: ReactNode; confirmLabel: string; cancelLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><Button onClick={onClose}>{cancelLabel}</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button></>}>
      <div className="text-slate-600 dark:text-slate-300">{text}</div>
    </Modal>
  )
}

// ---------- Toast ----------
type ToastKind = 'success' | 'error' | 'info'
interface ToastAction { label: string; run: () => void }
interface ToastItem { id: number; kind: ToastKind; text: string; action?: ToastAction; at: number }
const useToasts = create<{ items: ToastItem[] }>(() => ({ items: [] }))
let tid = 0
/** Clears messages from the page being left; one shown in the last second (e.g. "saved, opening the paper") stays. */
export const clearToasts = () => useToasts.setState((s) => ({ items: s.items.filter((t) => Date.now() - t.at < 1000) }))

const dropToast = (id: number) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }))
/** A short message at the bottom; with an action (e.g. Undo) it stays a little longer. */
export function toast(text: string, kind: ToastKind = 'success', action?: ToastAction) {
  const id = ++tid
  useToasts.setState((s) => ({ items: [...s.items, { id, kind, text, action, at: Date.now() }] }))
  setTimeout(() => dropToast(id), action ? 7000 : kind === 'error' ? 6000 : 3200)
}
export function Toaster() {
  const items = useToasts((s) => s.items)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-md items-start gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg animate-toast dark:bg-slate-700">
          {t.kind === 'success' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : t.kind === 'error' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-400" /> : <Info className="mt-0.5 size-4 shrink-0 text-sky-300" />}
          <span className="min-w-0 flex-1">{t.text}</span>
          {t.action && <button type="button" className="-my-1 shrink-0 rounded-md px-2 py-1 font-semibold text-brand-300 hover:bg-white/10" onClick={() => { t.action!.run(); dropToast(t.id) }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  )
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800', className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  )
}

/** Long lists show a page at a time: returns how many to show and a "show more" button. */
export function useMore(total: number, step = 30, resetKey: unknown = null): [number, ReactNode] {
  const [n, setN] = useState(step)
  // a new search, filter or tab starts again from the first page
  const [key, setKey] = useState(resetKey)
  if (key !== resetKey) { setKey(resetKey); setN(step) }
  const more = total > n ? (
    <div className="flex justify-center p-3">
      <Button size="sm" onClick={() => setN((x: number) => x + step)}>
        {useUi.getState().lang === 'bn' ? `আরও দেখুন (${uiNum(Math.min(step, total - n))}টি · মোট ${uiNum(total)})` : `Show more (${Math.min(step, total - n)} of ${total - n} left)`}
      </Button>
    </div>
  ) : null
  return [n, more]
}

/** Asks before a delete: `ask(title, text, run)` opens the dialog; render the returned node once. */
export function useAsk(): [(title: string, text: ReactNode, run: () => void) => void, ReactNode] {
  const [q, setQ] = useState<{ title: string; text: ReactNode; run: () => void } | null>(null)
  const bn = useUi.getState().lang === 'bn'
  const node = <Confirm open={!!q} onClose={() => setQ(null)} onConfirm={() => q?.run()} danger title={q?.title ?? ''} text={q?.text ?? ''} confirmLabel={bn ? 'মুছুন' : 'Delete'} cancelLabel={bn ? 'বাতিল' : 'Cancel'} />
  return [(title, text, run) => setQ({ title, text, run }), node]
}
