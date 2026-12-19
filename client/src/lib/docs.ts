// Turns any uploaded file into what the AI can read: PDF pages become pictures,
// Word / PowerPoint / text files become plain text.
import { unzipSync, strFromU8 } from 'fflate'

export const MAX_PAGES = 50
export const ACCEPT = 'image/*,.pdf,application/pdf,.docx,.pptx,.txt,text/plain'

export type Loaded = { kind: 'images'; files: File[]; total: number } | { kind: 'text'; text: string } | { kind: 'unsupported' }

const ext = (f: File) => f.name.toLowerCase().split('.').pop() ?? ''

/** Renders up to `limit` pages of a PDF as JPEG files. `total` is the PDF's real page count. */
async function pdfPages(file: File, limit: number): Promise<{ files: File[]; total: number }> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const doc = await task.promise
  const files: File[] = []
  const base = file.name.replace(/\.pdf$/i, '')
  for (let i = 1; i <= Math.min(doc.numPages, limit); i++) {
    const page = await doc.getPage(i)
    const vp1 = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: Math.min(2.5, 1800 / Math.max(vp1.width, vp1.height)) }) // about 1800 px on the long side
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: g, viewport: vp }).promise
    const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/jpeg', 0.85))
    files.push(new File([blob], `${base}-${i}.jpg`, { type: 'image/jpeg' }))
  }
  const total = doc.numPages
  await task.destroy()
  return { files, total }
}

/** Text of the <w:t> / <a:t> runs in an Office XML part, one line per paragraph. */
function officeText(xml: string, para: string, run: string): string {
  return xml.split(`</${para}>`).map((p) => [...p.matchAll(new RegExp(`<${run}(?:\\s[^>]*)?>([^<]*)</${run}>`, 'g'))].map((m) => m[1]).join(''))
    .map((l) => l.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim())
    .filter(Boolean).join('\n')
}

function docxText(buf: Uint8Array): string {
  const z = unzipSync(buf, { filter: (f) => f.name === 'word/document.xml' })
  return z['word/document.xml'] ? officeText(strFromU8(z['word/document.xml']), 'w:p', 'w:t') : ''
}

function pptxText(buf: Uint8Array): string {
  const z = unzipSync(buf, { filter: (f) => /^ppt\/slides\/slide\d+\.xml$/.test(f.name) })
  return Object.keys(z).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .map((k, i) => `--- স্লাইড ${i + 1} ---\n${officeText(strFromU8(z[k]), 'a:p', 'a:t')}`).join('\n\n')
}

/** Reads one uploaded file. `room` is how many more pages may be added. */
export async function loadFile(file: File, room: number): Promise<Loaded> {
  const e = ext(file)
  if (file.type.startsWith('image/')) return { kind: 'images', files: room > 0 ? [file] : [], total: 1 }
  if (e === 'pdf' || file.type === 'application/pdf') return { kind: 'images', ...(await pdfPages(file, Math.max(0, room))) }
  if (e === 'docx') return { kind: 'text', text: docxText(new Uint8Array(await file.arrayBuffer())) }
  if (e === 'pptx') return { kind: 'text', text: pptxText(new Uint8Array(await file.arrayBuffer())) }
  if (e === 'txt' || file.type === 'text/plain') return { kind: 'text', text: await file.text() }
  return { kind: 'unsupported' }
}
