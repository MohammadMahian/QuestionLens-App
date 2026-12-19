// Ready-made looks for slides and assignments, used by the on-screen preview, PowerPoint and Word alike.

export type Deco = 'band' | 'bar' | 'circles' | 'corner'
export interface DocTheme {
  id: string
  name: [string, string] // Bangla, English
  bg: string // slide background
  ink: string // body text
  accent: string // headings, title slide background, table header
  soft: string // cards, callouts, second accent
  onAccent: string // text on the accent colour
  deco: Deco
}

export const THEMES: DocTheme[] = [
  { id: 'classic', name: ['নীল ক্লাসিক', 'Classic blue'], bg: '#ffffff', ink: '#1e293b', accent: '#4f46e5', soft: '#e0e7ff', onAccent: '#ffffff', deco: 'band' },
  { id: 'ocean', name: ['সমুদ্র', 'Ocean'], bg: '#f0f9ff', ink: '#0c4a6e', accent: '#0369a1', soft: '#bae6fd', onAccent: '#ffffff', deco: 'bar' },
  { id: 'forest', name: ['সবুজ প্রকৃতি', 'Forest'], bg: '#f0fdf4', ink: '#14532d', accent: '#15803d', soft: '#bbf7d0', onAccent: '#ffffff', deco: 'circles' },
  { id: 'sunset', name: ['সূর্যাস্ত', 'Sunset'], bg: '#fff7ed', ink: '#431407', accent: '#c2410c', soft: '#fed7aa', onAccent: '#ffffff', deco: 'corner' },
  { id: 'rose', name: ['গোলাপি', 'Rose'], bg: '#fff1f2', ink: '#4c0519', accent: '#be123c', soft: '#fecdd3', onAccent: '#ffffff', deco: 'circles' },
  { id: 'royal', name: ['রাজকীয় (গাঢ়)', 'Royal (dark)'], bg: '#1e1b4b', ink: '#eef2ff', accent: '#fbbf24', soft: '#312e81', onAccent: '#1e1b4b', deco: 'corner' },
  { id: 'board', name: ['ব্ল্যাকবোর্ড', 'Chalkboard'], bg: '#14532d', ink: '#f0fdf4', accent: '#fde68a', soft: '#166534', onAccent: '#14532d', deco: 'bar' },
  { id: 'mono', name: ['সাদাকালো (প্রিন্ট)', 'Black & white (print)'], bg: '#ffffff', ink: '#111827', accent: '#111827', soft: '#e5e7eb', onAccent: '#ffffff', deco: 'band' },
]

export const themeOf = (id: string | undefined) => THEMES.find((x) => x.id === id) ?? THEMES[0]
/** PowerPoint / Word want colours without the # */
export const hex = (c: string) => c.replace('#', '').toUpperCase()
