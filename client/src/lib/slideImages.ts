// Pictures on slides: free ones found on Wikimedia Commons (through this site's search and picture
// proxy, so no other site is contacted from the page) or the teacher's own, made smaller first.
import type { AiDoc, SlideImage } from '../../../shared/types.ts'
import { api, BASE } from './api.ts'

export interface ImageHit {
  url: string; preview: string; full: string; width: number; height: number
  title: string; author: string; license: string; source: string
}

export const searchImages = (q: string, signal?: AbortSignal) =>
  api<{ results: ImageHit[] }>(`/images/search?q=${encodeURIComponent(q.trim())}`, { signal }).then((r) => r.results ?? [])

/** The credit line under a Commons picture. */
export const creditOf = (h: Pick<ImageHit, 'author' | 'license'>) => {
  const who = h.author.length > 60 ? h.author.slice(0, 57).trimEnd() + '…' : h.author
  return `Photo: ${who}, ${h.license}, Wikimedia Commons`
}
export const fromHit = (h: ImageHit): SlideImage => ({ src: h.url, w: h.width, h: h.height, credit: creditOf(h) })

/** What the page loads: an upload as it is, a Commons picture through this site's proxy. */
export const imgSrc = (src: string) => (src.startsWith('data:') ? src : `${BASE}/images/fetch?url=${encodeURIComponent(src)}`)

/** Runs fn on every item, at most n at a time; results keep the items' order. */
export async function mapLimit<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = Array.from({ length: items.length })
  let next = 0
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) } }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker))
  return out
}

/**
 * After the AI writes the slides: the first good picture for the title (index -1) and for every slide
 * that asked for one. Each one found is handed over at once; a failed search just leaves that slide as it is.
 */
export async function autoImages(d: AiDoc, onFound: (index: number, img: SlideImage) => void, signal?: AbortSignal): Promise<number> {
  const jobs = [{ i: -1, q: d.image_query ?? '' }, ...d.sections.map((s, i) => ({ i, q: s.image_query ?? '' }))].filter((j) => j.q.trim())
  let found = 0
  await mapLimit(jobs, 3, async (j) => {
    if (signal?.aborted) return
    try {
      const hits = await searchImages(j.q, signal)
      if (hits[0] && !signal?.aborted) { onFound(j.i, fromHit(hits[0])); found++ }
    } catch { /* no picture for this one */ }
  })
  return found
}

const readAsDataUrl = (b: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result))
  r.onerror = () => bad(r.error)
  r.readAsDataURL(b)
})

/** Draws a picture no wider or taller than max as a JPEG (white behind see-through parts). */
async function toJpeg(b: Blob, max: number): Promise<{ data: string; w: number; h: number }> {
  const bmp = await createImageBitmap(b)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, w, h)
  g.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  return { data: c.toDataURL('image/jpeg', 0.85), w, h }
}

/** The teacher's own picture, made at most 1600 px so the slides stay light. */
export async function fromUpload(file: File, max = 1600): Promise<SlideImage> {
  if (!/^image\/(jpeg|png|webp|gif|bmp)$/.test(file.type)) throw new Error('bad_image')
  const j = await toJpeg(file, max)
  return { src: j.data, w: j.w, h: j.h, credit: '' }
}

/** The picture as a data URL PowerPoint can hold (JPEG or PNG). */
export async function imageData(img: SlideImage): Promise<string> {
  if (img.src.startsWith('data:image/jpeg') || img.src.startsWith('data:image/png')) return img.src
  const res = await fetch(imgSrc(img.src), { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const b = await res.blob()
  return /^image\/(jpeg|png)$/.test(b.type) ? readAsDataUrl(b) : (await toJpeg(b, 1600)).data
}
