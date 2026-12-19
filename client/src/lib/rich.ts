// Word-like formatting inside a text: colour, highlight, bold, italic and underline on any words.
// Stored in the text itself as flat runs:  ⟦c=#e11d48;h=#fef08a;b;i;u⟧some words⟦/⟧
// The brackets ⟦ ⟧ never appear in normal question text, so plain text stays as it was.

export interface RichStyle { color?: string; highlight?: string; bold?: boolean; italic?: boolean; underline?: boolean }
export interface RichRun { text: string; style: RichStyle | null }

const RUN = /⟦([^⟧]*)⟧([\s\S]*?)⟦\/⟧/g
const HEX = /^#[0-9a-f]{6}$/i

export const hasRich = (s: string) => s.includes('⟦')

function parseStyle(spec: string): RichStyle {
  const st: RichStyle = {}
  for (const part of spec.split(';')) {
    const [k, v] = part.split('=')
    if (k === 'c' && HEX.test(v ?? '')) st.color = v.toLowerCase()
    else if (k === 'h' && HEX.test(v ?? '')) st.highlight = v.toLowerCase()
    else if (k === 'b') st.bold = true
    else if (k === 'i') st.italic = true
    else if (k === 'u') st.underline = true
  }
  return st
}

const isEmpty = (st: RichStyle | null) => !st || (!st.color && !st.highlight && !st.bold && !st.italic && !st.underline)

function specOf(st: RichStyle): string {
  return [st.color && `c=${st.color}`, st.highlight && `h=${st.highlight}`, st.bold && 'b', st.italic && 'i', st.underline && 'u'].filter(Boolean).join(';')
}

/** Split a text into plain and styled runs. */
export function richRuns(s: string): RichRun[] {
  if (!hasRich(s)) return [{ text: s, style: null }]
  const out: RichRun[] = []
  let last = 0
  for (const m of s.matchAll(RUN)) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index), style: null })
    const st = parseStyle(m[1])
    out.push({ text: m[2], style: isEmpty(st) ? null : st })
    last = m.index! + m[0].length
  }
  if (last < s.length) out.push({ text: s.slice(last), style: null })
  return out.filter((r) => r.text)
}

/** The text without any formatting marks (for search, AI, plain-text files). */
export const plainText = (s: string) => (hasRich(s) ? s.replace(RUN, '$2').replace(/⟦[^⟧]*⟧/g, '') : s)

const same = (a: RichStyle | null, b: RichStyle | null) => (isEmpty(a) && isEmpty(b)) || (!!a && !!b && specOf(a) === specOf(b))

/** Runs back into the stored text, joining neighbours that look the same. */
export function fromRuns(runs: RichRun[]): string {
  const merged: RichRun[] = []
  for (const r of runs) {
    if (!r.text) continue
    const prev = merged[merged.length - 1]
    if (prev && same(prev.style, r.style)) prev.text += r.text
    else merged.push({ text: r.text, style: isEmpty(r.style) ? null : { ...r.style } })
  }
  return merged.map((r) => (r.style ? `⟦${specOf(r.style)}⟧${r.text.replace(/[⟦⟧]/g, '')}⟦/⟧` : r.text.replace(/[⟦⟧]/g, ''))).join('')
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function cssOf(st: RichStyle): Record<string, string> {
  const c: Record<string, string> = {}
  if (st.color) c.color = st.color
  if (st.highlight) c.backgroundColor = st.highlight
  if (st.bold) c.fontWeight = '700'
  if (st.italic) c.fontStyle = 'italic'
  if (st.underline) c.textDecoration = 'underline'
  return c
}

/** HTML for the in-place editor: styled runs become spans the browser's editing commands understand. */
export function toEditHtml(s: string): string {
  return richRuns(s).map((r) => {
    const body = esc(r.text).replace(/\n/g, '<br>')
    if (!r.style) return body
    const css = Object.entries(cssOf(r.style)).map(([k, v]) => `${k.replace(/[A-Z]/g, (x) => '-' + x.toLowerCase())}:${v}`).join(';')
    return `<span style="${css}">${body}</span>`
  }).join('')
}

function hexOf(css: string): string | undefined {
  const m = css.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/)
  if (m) {
    if (m[4] !== undefined && Number(m[4]) === 0) return undefined
    return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
  }
  return HEX.test(css) ? css.toLowerCase() : undefined
}

/**
 * Read what the teacher typed and formatted in the editor back into stored text.
 * Only formatting set inside the editor counts; the box's own look is the baseline.
 */
export function fromEditDom(box: HTMLElement): string {
  const runs: RichRun[] = []
  const walk = (node: Node, st: RichStyle, first: { v: boolean }) => {
    if (node.nodeType === Node.TEXT_NODE) { runs.push({ text: node.textContent ?? '', style: st }); first.v = false; return }
    if (!(node instanceof HTMLElement)) return
    const tag = node.tagName
    if (tag === 'BR') { runs.push({ text: '\n', style: null }); return }
    const block = tag === 'DIV' || tag === 'P'
    if (block && !first.v) runs.push({ text: '\n', style: null })
    const next: RichStyle = { ...st }
    const s = node.style
    const color = node.getAttribute('color') ?? (s.color ? s.color : '')
    if (color) { const h = hexOf(color.trim()); if (h) next.color = h }
    if (s.backgroundColor) { const h = hexOf(s.backgroundColor.trim()); if (h) next.highlight = h }
    if (tag === 'B' || tag === 'STRONG' || s.fontWeight === 'bold' || Number(s.fontWeight) >= 600) next.bold = true
    if (s.fontWeight === 'normal' || (s.fontWeight && Number(s.fontWeight) < 600)) next.bold = false
    if (tag === 'I' || tag === 'EM' || s.fontStyle === 'italic') next.italic = true
    if (s.fontStyle === 'normal') next.italic = false
    if (tag === 'U' || s.textDecorationLine?.includes('underline') || s.textDecoration?.includes('underline')) next.underline = true
    node.childNodes.forEach((c) => walk(c, next, first))
  }
  const first = { v: true }
  box.childNodes.forEach((c) => walk(c, {}, first))
  return fromRuns(runs).replace(/\n+$/, '')
}
