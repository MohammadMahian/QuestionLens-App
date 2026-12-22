// Ready-made looks for slides and assignments, used by the on-screen preview, PowerPoint and Word alike.

/** band: stripes top and bottom; bar: a side bar; circles/corner: soft shapes; rule: a hairline above the footer;
 *  block: a colour tab behind the heading; glow: large see-through circles (for dark themes) */
export type Deco = 'band' | 'bar' | 'circles' | 'corner' | 'rule' | 'block' | 'glow'
export interface DocTheme {
  id: string
  name: [string, string] // Bangla, English
  bg: string // slide background
  ink: string // body text
  accent: string // headings, title slide background, table header
  soft: string // cards, callouts, second accent
  onAccent: string // text on the accent colour
  deco: Deco
  /** title and closing slides: their own background and text colour (default: accent / onAccent) */
  titleBg?: string; titleInk?: string
}

export const THEMES: DocTheme[] = [
  { id: 'classic', name: ['নীল ক্লাসিক', 'Classic blue'], bg: '#ffffff', ink: '#1e293b', accent: '#4f46e5', soft: '#e0e7ff', onAccent: '#ffffff', deco: 'band' },
  { id: 'navy', name: ['নেভি কর্পোরেট', 'Navy corporate'], bg: '#0b1630', ink: '#e2e8f0', accent: '#38bdf8', soft: '#15284d', onAccent: '#0b1630', deco: 'rule', titleBg: '#050d1f', titleInk: '#ffffff' },
  { id: 'bold', name: ['সাদা ও গাঢ় নীল', 'Bold white'], bg: '#ffffff', ink: '#0f172a', accent: '#1d4ed8', soft: '#eef2ff', onAccent: '#ffffff', deco: 'block' },
  { id: 'graphite', name: ['গ্রাফাইট (গাঢ়)', 'Graphite (dark)'], bg: '#0f172a', ink: '#e5e7eb', accent: '#a78bfa', soft: '#1e293b', onAccent: '#0f172a', deco: 'glow', titleBg: '#111827', titleInk: '#ffffff' },
  { id: 'teal', name: ['টিল মডার্ন', 'Teal modern'], bg: '#ffffff', ink: '#0f172a', accent: '#0d9488', soft: '#ccfbf1', onAccent: '#ffffff', deco: 'rule', titleBg: '#0f766e' },
  { id: 'ember', name: ['কালো ও কমলা', 'Charcoal & orange'], bg: '#fffbf5', ink: '#1c1917', accent: '#ea580c', soft: '#ffedd5', onAccent: '#ffffff', deco: 'block', titleBg: '#1c1917', titleInk: '#ffffff' },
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
/** Colours of the title and closing slides. */
export const titleColors = (th: DocTheme) => ({ bg: th.titleBg ?? th.accent, ink: th.titleInk ?? th.onAccent, rule: th.titleBg ? th.accent : th.titleInk ?? th.onAccent })

// ---------- slide geometry (inches on a 13.33 × 7.5 slide), shared by the preview and PowerPoint ----------
export const SLIDE_W = 13.333, SLIDE_H = 7.5
/** inches as a share of the slide width, for the preview (which sizes everything in cqw) */
export const cq = (inches: number) => `${((inches * 100) / SLIDE_W).toFixed(3)}cqw`
export interface Box { x: number; y: number; w: number; h: number }
export interface SlideFrame {
  heading: Box
  /** the short accent line under the heading */
  rule: Box
  body: Box
  /** the picture panel (on the right, top down to the footer band) when the slide has one */
  image: Box | null
}
/** The footer band of a content slide: institution · subject on the left, the slide number on the right. */
export const FOOTER_TOP = 6.9
export const FOOTER_TEXT: Box = { x: 0.6, y: 7.0, w: 7, h: 0.35 }
export const SLIDE_NUM: Box = { x: 12.3, y: 7.0, w: 0.6, h: 0.35 }
/** Where the heading, body and picture go on a content slide. */
export function slideFrame(th: DocTheme, withImage: boolean): SlideFrame {
  const x0 = th.deco === 'bar' || th.deco === 'block' ? 0.8 : 0.6
  // the picture stops above the footer band, so it never hides the slide number or the institution
  const image = withImage ? { x: SLIDE_W * 0.6, y: 0, w: SLIDE_W * 0.4, h: FOOTER_TOP } : null
  const right = image ? image.x - 0.45 : SLIDE_W - 0.6
  const w = right - x0
  return {
    heading: { x: x0, y: 0.4, w: image ? w : w - 1.2, h: 1.0 },
    rule: { x: x0, y: 1.45, w: 0.9, h: 0.07 },
    body: { x: x0, y: 1.8, w, h: 5.0 },
    image,
  }
}
/** Title slide: the text side, and the picture side when there is one. */
export function titleFrame(withImage: boolean): { text: Box; image: Box | null } {
  return withImage
    ? { text: { x: 0.75, y: 0, w: SLIDE_W * 0.55 - 1.3, h: SLIDE_H }, image: { x: SLIDE_W * 0.55, y: 0, w: SLIDE_W * 0.45, h: SLIDE_H } }
    : { text: { x: 0.8, y: 0, w: 11, h: SLIDE_H }, image: null }
}
/**
 * How a picture fills the picture panel: an upright or square one covers it edge to edge (trimmed a
 * little), a wide one (a diagram, a map) sits whole on a card so nothing is cut off.
 */
export function imageBox(panel: Box, img: { w: number; h: number }): { mode: 'cover' | 'card'; box: Box } {
  const r = img.h / Math.max(1, img.w)
  if (r >= 0.75) return { mode: 'cover', box: panel }
  const pad = 0.45
  let w = panel.w - pad * 2, h = w * r
  const maxH = panel.h - 2.2
  if (h > maxH) { h = maxH; w = h / r }
  return { mode: 'card', box: { x: panel.x + (panel.w - w) / 2, y: panel.y + (panel.h - h) / 2 - 0.2, w, h } }
}
/** font points as a share of the slide width, so the preview's text is the size PowerPoint shows */
export const pt = (points: number) => cq(points / 72)
/** A "stats" point "৭১%: ব্যাখ্যা" (or "1971 — …", or "৭১% ব্যাখ্যা") as its big number and its label. */
export function statParts(p: string): { big: string; label: string } {
  const m = /^\s*([^:：]{1,24}?)\s*(?:[:：]|\s[—–-]\s)\s*([\s\S]+)$/.exec(p)
  if (m) return { big: m[1], label: m[2].trim() }
  const n = /^\s*([0-9০-৯][0-9০-৯.,]*\s?(?:%|৳|\$)?)\s+([\s\S]+)$/.exec(p)
  return n ? { big: n[1].trim(), label: n[2].trim() } : { big: '', label: p.trim() }
}
export const statJoin = (big: string, label: string) => (big.trim() ? `${big.trim()}: ${label.trim()}` : label.trim())
/** Body text size (points) for n lines; a slide with a picture has a narrower column. */
export const bodyPt = (n: number, withImage = false) => (n > 6 ? 17 : n > 4 ? 20 : 22) - (withImage ? 2 : 0)
/** Steps drawn as numbered cards in a row (more than this become a numbered list). */
export const stepCards = (n: number, withImage = false) => n > 0 && n <= (withImage ? 4 : 5)
/** Stats cards: columns and rows for n numbers. */
export const statGrid = (n: number, withImage = false) => { const cols = n <= 3 ? n : withImage ? 2 : 4; return { cols, rows: Math.ceil(n / Math.max(1, cols)) } }
