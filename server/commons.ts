// Free pictures from Wikimedia Commons: the search query, reading its answer (freely licensed
// files only) and the strict check of which addresses the picture proxy may fetch.
// Kept apart from the route so it can be tested without the database.

const API = 'https://commons.wikimedia.org/w/api.php'
// Wikimedia asks every client to name itself; no personal data in it
export const UA = 'QuestionLens/1.0 (education app)'
const IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org'])
export const MAX_BYTES = 5 * 1024 * 1024
const MAX_RESULTS = 8
const OK_MIME = /^image\/(jpeg|png|webp|svg\+xml|tiff)$/

export interface ImageHit {
  /** about 1280 px wide: what goes on the slide */
  url: string
  /** a small one for the picker */
  preview: string
  /** the original file */
  full: string
  width: number; height: number
  title: string; author: string; license: string
  /** the file's page on Commons */
  source: string
}

/** Only licences that let a teacher reuse the picture with a credit line. */
export function freeLicense(name: string): boolean {
  const n = name.trim().toLowerCase()
  return /^cc0\b/.test(n) || /^cc[ -]by(-sa)?([ -]\d(\.\d)?)?( [a-z-]+)?$/.test(n) || /^(public domain|pd\b|pd-)/.test(n)
}

/** Plain text from Commons' HTML snippets (artist names come as links). */
export function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
}

/** The Commons query for one search (files only, with their size, links and licence). */
export function searchUrl(q: string): string {
  const u = new URL(API)
  const p = {
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: `${q} filetype:bitmap|drawing`,
    gsrnamespace: '6', gsrlimit: '30', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '1280',
    iiextmetadatafilter: 'LicenseShortName|Artist|NonFree|ObjectName',
  }
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v)
  return u.toString()
}

/** A file name that ends in a language code other than English or Bangla, like a translated diagram. */
export function foreignCopy(title = ''): boolean {
  const m = /[\s_(-]([a-z]{2})(-[a-z]{2,4})?\)?\.[a-zA-Z0-9]+$/.exec(title)
  return !!m && !['en', 'bn'].includes(m[1])
}

/** Good results from a Commons answer, in search order: free licence, a picture type, not tiny. */
export function readCommons(body: unknown): ImageHit[] {
  type Info = { url?: string; thumburl?: string; descriptionurl?: string; width?: number; height?: number; mime?: string; extmetadata?: Record<string, { value?: unknown }> }
  const pages = ((body as { query?: { pages?: { index?: number; title?: string; imageinfo?: Info[] }[] } })?.query?.pages ?? []).slice()
  // search order, but copies labelled in another language ("… (zh-cn).svg", "… vi.svg") go last
  pages.sort((a, b) => Number(foreignCopy(a.title)) - Number(foreignCopy(b.title)) || (a.index ?? 0) - (b.index ?? 0))
  const out: ImageHit[] = []
  for (const p of pages) {
    const i = p.imageinfo?.[0]
    if (!i?.thumburl || !i.url || !i.width || !i.height) continue
    if (!OK_MIME.test(i.mime ?? '')) continue
    if (i.width < 400 || i.height < 250) continue
    const m = i.extmetadata ?? {}
    const lic = stripHtml(String(m.LicenseShortName?.value ?? ''))
    if (String(m.NonFree?.value ?? '') === 'true' || !freeLicense(lic)) continue
    if (!allowedImageUrl(i.thumburl)) continue
    const w = Math.min(1280, i.width), h = Math.round((w * i.height) / i.width)
    const title = stripHtml(String(m.ObjectName?.value ?? '')) || String(p.title ?? '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '')
    out.push({
      url: i.thumburl,
      preview: i.thumburl.replace(/\/1280px-/, '/330px-'),
      full: i.url, width: w, height: h,
      title: title.slice(0, 200),
      author: (stripHtml(String(m.Artist?.value ?? '')) || 'Unknown').slice(0, 120),
      license: lic.slice(0, 60),
      source: String(i.descriptionurl ?? ''),
    })
    if (out.length >= MAX_RESULTS) break
  }
  return out
}

/** Openverse search for the same free pictures: used when Commons' own search is busy or limits us.
 *  Only files that come from Wikimedia, so the proxy's host list stays the same. */
export function openverseUrl(q: string): string {
  const u = new URL('https://api.openverse.org/v1/images/')
  const p = { q, source: 'wikimedia', license: 'cc0,pdm,by,by-sa', mature: 'false', page_size: '20' }
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v)
  return u.toString()
}

/** Commons' resized copy of an upload.wikimedia.org file (SVG and TIFF come back as PNG). */
export function commonsThumb(url: string, width: number): string | null {
  const m = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/.exec(url)
  if (!m) return null
  const [, a, ab, name] = m
  const png = /\.(svg|tiff?)$/i.test(name) ? '.png' : ''
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${a}/${ab}/${name}/${width}px-${name}${png}`
}

const LICENSE_NAME: Record<string, string> = { cc0: 'CC0', pdm: 'Public domain', by: 'CC BY', 'by-sa': 'CC BY-SA' }

/** Good results from an Openverse answer, in the same shape as readCommons. */
export function readOpenverse(body: unknown): ImageHit[] {
  type R = { url?: string; title?: string; creator?: string; license?: string; license_version?: string; foreign_landing_url?: string; width?: number; height?: number; filetype?: string }
  const out: ImageHit[] = []
  for (const r of (body as { results?: R[] })?.results ?? []) {
    const lic = LICENSE_NAME[String(r.license ?? '')]
    if (!lic || !r.url || !r.width || !r.height || r.width < 400 || r.height < 250) continue
    if (!/^(jpe?g|png|webp|svg|tiff?)$/i.test(r.filetype ?? '')) continue
    const vector = /^(svg|tiff?)$/i.test(r.filetype ?? '')
    const big = vector || r.width > 1280
    const url = big ? commonsThumb(r.url, 1280) : r.url
    const preview = commonsThumb(r.url, 330)
    if (!url || !preview || !allowedImageUrl(url)) continue
    const w = Math.min(1280, r.width), h = Math.round((w * r.height) / r.width)
    out.push({
      url, preview, full: r.url, width: w, height: h,
      title: String(r.title ?? '').slice(0, 200),
      author: (String(r.creator ?? '').trim() || 'Unknown').slice(0, 120),
      license: `${lic}${r.license_version && lic.startsWith('CC BY') ? ' ' + r.license_version : ''}`,
      source: String(r.foreign_landing_url ?? ''),
    })
    if (out.length >= MAX_RESULTS) break
  }
  return out
}

/** The proxy fetches only https pictures on Wikimedia's image hosts: never any other address. */
export function allowedImageUrl(raw: string): boolean {
  let u: URL
  try { u = new URL(raw) } catch { return false }
  return u.protocol === 'https:' && IMAGE_HOSTS.has(u.hostname) && !u.port && !u.username && !u.password
}
