import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'
export type Lang = 'bn' | 'en'

interface UiState {
  theme: Theme
  lang: Lang
  setTheme: (t: Theme) => void
  setLang: (l: Lang) => void
}

export const useUi = create<UiState>()(persist((set) => ({
  theme: 'system',
  lang: 'bn',
  setTheme: (theme) => { set({ theme }); applyTheme(theme) },
  setLang: (lang) => { set({ lang }); document.documentElement.lang = lang },
}), { name: 'questionlens-ui' }))

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

/** Bilingual text: t('বাংলা', 'English'). */
export function useT() {
  const lang = useUi((s) => s.lang)
  return (bn: string, en: string) => (lang === 'bn' ? bn : en)
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
/** Number in the interface language (Bangla digits in the Bangla UI). */
export const uiNum = (n: number | string) => (useUi.getState().lang === 'bn' ? String(n).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]) : String(n))
