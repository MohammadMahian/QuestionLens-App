import { Sun, Moon, Monitor, Languages } from 'lucide-react'
import { useUi, useT, type Theme } from '../store/ui.ts'
import { IconButton, cx, toast } from './ui.tsx'

export function LangToggle({ className }: { className?: string }) {
  const { lang, setLang } = useUi()
  return (
    <button onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')} title={lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
      className={cx('flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800', className)}>
      <Languages className="size-4" />{lang === 'bn' ? 'EN' : 'বাং'}
    </button>
  )
}

export function ThemeToggle({ className }: { className?: string }) {
  const t = useT()
  const { theme, setTheme } = useUi()
  const next: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' }
  const icon = theme === 'light' ? <Sun className="size-4.5" /> : theme === 'dark' ? <Moon className="size-4.5" /> : <Monitor className="size-4.5" />
  const label = { light: t('লাইট', 'Light'), dark: t('ডার্ক', 'Dark'), system: t('সিস্টেম', 'System') }[theme]
  return <IconButton className={className} label={`${t('থিম', 'Theme')}: ${label}`} onClick={() => { const n = next[theme]; setTheme(n); toast(`${t('থিম', 'Theme')}: ${{ light: t('লাইট', 'Light'), dark: t('ডার্ক', 'Dark'), system: t('সিস্টেম', 'System') }[n]}`, 'info') }}>{icon}</IconButton>
}
