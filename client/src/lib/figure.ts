// Drawings (geometry figures, graphs) come from the AI as SVG. SVG can carry script and
// links, so every figure is rebuilt from a short allow-list of shapes before it is shown.
const TAGS = new Set(['svg', 'g', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect', 'path', 'text', 'tspan'])
const ATTRS = new Set([
  'viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'points', 'd', 'dx', 'dy',
  'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'fill', 'fill-opacity', 'opacity',
  'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'transform',
])
const SAFE_VALUE = /^[\w\s.,#%()+\-°/]*$/ // numbers, colours, simple transforms: no url(), no script
const NS = 'http://www.w3.org/2000/svg'
const SHAPES = new Set(['line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect', 'path'])

function copy(src: Element, doc: XMLDocument): Element | null {
  const tag = src.localName
  if (!TAGS.has(tag)) return null
  const el = doc.createElementNS(NS, tag)
  for (const a of [...src.attributes]) if (ATTRS.has(a.name) && SAFE_VALUE.test(a.value)) el.setAttribute(a.name, a.value)
  // AI drawings often leave out colours: lines then vanish and labels turn hollow
  if (SHAPES.has(tag)) {
    if (!el.hasAttribute('stroke')) el.setAttribute('stroke', 'black')
    if (!el.hasAttribute('fill')) el.setAttribute('fill', 'none')
    if (!el.hasAttribute('stroke-width')) el.setAttribute('stroke-width', '1.5')
  } else if (tag === 'text') {
    if (!el.hasAttribute('fill')) el.setAttribute('fill', 'black')
    el.setAttribute('stroke', 'none')
    if (!el.hasAttribute('font-size')) el.setAttribute('font-size', '14')
  }
  for (const n of [...src.childNodes]) {
    if (n.nodeType === 3 && (tag === 'text' || tag === 'tspan')) el.appendChild(doc.createTextNode(n.textContent ?? ''))
    else if (n.nodeType === 1) { const c = copy(n as Element, doc); if (c) el.appendChild(c) }
  }
  return el
}

/** Returns a clean SVG string, or "" when the input is empty or not a drawing. */
export function cleanSvg(raw: string | undefined | null): string {
  const s = (raw ?? '').trim()
  if (!s.startsWith('<svg') || s.length > 60_000) return ''
  try {
    const parsed = new DOMParser().parseFromString(s, 'image/svg+xml')
    const root = parsed.documentElement
    if (root.localName !== 'svg' || parsed.getElementsByTagName('parsererror').length) return ''
    const doc = document.implementation.createDocument(NS, 'svg', null)
    const out = copy(root, doc) as SVGSVGElement
    if (!out.getAttribute('viewBox')) out.setAttribute('viewBox', `0 0 ${parseFloat(root.getAttribute('width') ?? '') || 320} ${parseFloat(root.getAttribute('height') ?? '') || 220}`)
    out.removeAttribute('width'); out.removeAttribute('height')
    if (!out.childElementCount) return ''
    return new XMLSerializer().serializeToString(out)
  } catch { return '' }
}

/** Draws a figure into a PNG (for the Word file). Width in pixels; height follows the drawing. */
export async function svgToPng(svg: string, width = 520): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  const clean = cleanSvg(svg)
  if (!clean) return null
  const vb = /viewBox="([\d.\-\s]+)"/.exec(clean)?.[1].trim().split(/\s+/).map(Number) ?? [0, 0, 320, 220]
  const height = Math.round(width * (vb[3] / vb[2] || 0.7))
  const sized = clean.replace('<svg', `<svg width="${width}" height="${height}"`)
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url })
    const c = document.createElement('canvas')
    c.width = width * 2; c.height = height * 2 // double size keeps lines sharp in print
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    const b64 = c.toDataURL('image/png').split(',')[1]
    return { data: Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)), width, height }
  } catch { return null } finally { URL.revokeObjectURL(url) }
}
