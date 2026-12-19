export type Rotation = 0 | 90 | 180 | 270
export interface Crop { x: number; y: number; w: number; h: number }

export async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob)
}

/** Rotate, crop, scale (so the longest side is between minSide and maxSide) and optionally enhance. */
export async function prepareImage(blob: Blob, opts: { rotation: Rotation; crop: Crop | null; enhance: boolean; maxSide?: number; minSide?: number }): Promise<HTMLCanvasElement> {
  const bmp = await loadBitmap(blob)
  const rot = opts.rotation
  const swap = rot === 90 || rot === 270
  const rw = swap ? bmp.height : bmp.width
  const rh = swap ? bmp.width : bmp.height

  // 1. rotate into a canvas
  const r = document.createElement('canvas')
  r.width = rw; r.height = rh
  const rc = r.getContext('2d')!
  rc.translate(rw / 2, rh / 2)
  rc.rotate((rot * Math.PI) / 180)
  rc.drawImage(bmp, -bmp.width / 2, -bmp.height / 2)
  bmp.close()

  // 2. crop (normalized coords on the rotated image) and scale
  const c = opts.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const sx = c.x * rw, sy = c.y * rh, sw = Math.max(1, c.w * rw), sh = Math.max(1, c.h * rh)
  const long = Math.max(sw, sh)
  let scale = 1
  if (opts.maxSide && long > opts.maxSide) scale = opts.maxSide / long
  if (opts.minSide && long < opts.minSide) scale = Math.min(3, opts.minSide / long) // upscale small photos for OCR
  const out = document.createElement('canvas')
  out.width = Math.round(sw * scale); out.height = Math.round(sh * scale)
  const oc = out.getContext('2d', { willReadFrequently: opts.enhance })!
  oc.imageSmoothingQuality = 'high'
  oc.drawImage(r, sx, sy, sw, sh, 0, 0, out.width, out.height)

  // 3. enhance: grayscale + contrast stretch
  if (opts.enhance) {
    const img = oc.getImageData(0, 0, out.width, out.height)
    const d = img.data
    let min = 255, max = 0
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      d[i] = g
      if (g < min) min = g
      if (g > max) max = g
    }
    const lo = min + (max - min) * 0.08, hi = max - (max - min) * 0.05
    const k = 255 / Math.max(1, hi - lo)
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, (d[i] - lo) * k))
      d[i] = d[i + 1] = d[i + 2] = v
    }
    oc.putImageData(img, 0, 0)
  }
  return out
}

export function canvasToDataUrl(c: HTMLCanvasElement, quality = 0.85) { return c.toDataURL('image/jpeg', quality) }
