// Small pure helpers for the in-page picture viewer (components/ImageViewer.tsx).

/** Move through a list of n pictures, wrapping round at both ends. */
export function stepIndex(i: number, delta: number, n: number): number {
  if (n <= 0) return 0
  return (((i + delta) % n) + n) % n
}

/** Turn a data: URL into a Blob (browsers block data: URLs in new tabs, so pictures are saved through a blob: URL). */
export function dataUrlToBlob(src: string): Blob | null {
  const m = /^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,(.*)$/s.exec(src)
  if (!m) return null
  const type = m[1] || 'application/octet-stream'
  if (m[3]) {
    const bin = atob(m[4])
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type })
  }
  return new Blob([decodeURIComponent(m[4])], { type })
}

/** A file name with the right extension for a picture's type, e.g. ('report-3-1', 'image/jpeg') -> 'report-3-1.jpg'. */
export function imageFileName(base: string, type: string): string {
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' } as Record<string, string>)[type] ?? 'png'
  return `${base}.${ext}`
}
