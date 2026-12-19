// PDF and PowerPoint copies of the question paper that look exactly like the website.
// The server prints the page as it is on screen (same browser engine, same print CSS);
// PowerPoint gets one slide per PDF page, as a picture.
import { BASE, ApiError } from './api.ts'

/** The paper as a standalone HTML page: the print area plus every style rule of the app. */
function paperHtml(): string {
  const area = document.querySelector('.print-area')
  if (!area) throw new Error('no paper')
  const css = [...document.styleSheets].map((ss) => {
    try {
      // url(../fonts/x.ttf) is relative to the stylesheet: make it a path from the site root
      return [...ss.cssRules].map((r) => r.cssText.replace(/url\("([^"]+)"\)/g, (m, u: string) =>
        u.startsWith('data:') ? m : `url("${new URL(u, ss.href ?? location.href).pathname}")`)).join('\n')
    } catch { return '' }
  }).join('\n')
  // on a phone the page is shrunk on screen: the file gets it at full size
  const copy = area.cloneNode(true) as HTMLElement
  copy.style.transform = ''; copy.style.width = ''
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><style>${css}</style></head><body>${copy.outerHTML}</body></html>`
}

export async function paperPdf(): Promise<Blob> {
  await document.fonts.ready
  const res = await fetch(`${BASE}/export/pdf`, {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html: paperHtml() }),
  })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw new ApiError(res.status, d.error ?? 'error', d.error ?? `HTTP ${res.status}`)
  }
  return res.blob()
}

/**
 * PowerPoint: one A4 slide per PDF page, as a picture. Built on a blank A4 file saved by
 * PowerPoint 2007 itself (public/slide-template.pptx), so old Office versions open it too.
 */
export async function paperPptx(): Promise<Blob> {
  const pdf = await paperPdf()
  const [{ unzipSync, zipSync, strToU8, strFromU8 }, pdfjs, tpl] = await Promise.all([
    import('fflate'), import('pdfjs-dist'), fetch(`${import.meta.env.BASE_URL}slide-template.pptx`).then((r) => r.arrayBuffer()),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href
  const task = pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) })
  const doc = await task.promise
  const z = unzipSync(new Uint8Array(tpl))
  const W = 7559675, H = 10691813 // slide size in the template (EMU)
  const slideRels = strFromU8(z['ppt/slides/_rels/slide1.xml.rels'])
  const SLIDE_CT = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'
  let types = strFromU8(z['[Content_Types].xml']).replace(/<Override PartName="\/ppt\/slides\/slide1\.xml"[^>]*\/>/, '')
  let rels = strFromU8(z['ppt/_rels/presentation.xml.rels']).replace(/<Relationship Id="rId2" [^>]*slides\/slide1\.xml"\/>/, '')
  const ids: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const vp = page.getViewport({ scale: 200 / 72 }) // 200 dpi: sharp when printed
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: g, viewport: vp }).promise
    const png = new Uint8Array(await (await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/png'))).arrayBuffer())
    z[`ppt/media/page${i}.png`] = png
    z[`ppt/slides/slide${i}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${i}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W}" cy="${H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`)
    z[`ppt/slides/_rels/slide${i}.xml.rels`] = strToU8(slideRels.replace('</Relationships>', `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/page${i}.png"/></Relationships>`))
    types = types.replace('</Types>', `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="${SLIDE_CT}"/></Types>`)
    rels = rels.replace('</Relationships>', `<Relationship Id="rIdS${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/></Relationships>`)
    ids.push(`<p:sldId id="${255 + i}" r:id="rIdS${i}"/>`)
  }
  await task.destroy()
  if (!types.includes('Extension="png"')) types = types.replace('<Default ', '<Default Extension="png" ContentType="image/png"/><Default ')
  z['[Content_Types].xml'] = strToU8(types)
  z['ppt/_rels/presentation.xml.rels'] = strToU8(rels)
  z['ppt/presentation.xml'] = strToU8(strFromU8(z['ppt/presentation.xml']).replace(/<p:sldIdLst>.*?<\/p:sldIdLst>/, `<p:sldIdLst>${ids.join('')}</p:sldIdLst>`))
  // the template's thumbnail shows a blank slide: drop it
  delete z['docProps/thumbnail.jpeg']
  z['_rels/.rels'] = strToU8(strFromU8(z['_rels/.rels']).replace(/<Relationship [^>]*thumbnail[^>]*\/>/, ''))
  return new Blob([zipSync(z, { level: 0 })], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
}
