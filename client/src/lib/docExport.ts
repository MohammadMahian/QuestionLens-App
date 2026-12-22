// Slides (.pptx, editable text) and assignments (.docx) made by the AI from a topic.
// Both follow the chosen theme and each part's layout, like the on-screen preview.
import type { AiDoc, DocSection, SlideAnim, SlideImage } from '../../../shared/types.ts'
import { type Box, type DocTheme, hex, imageBox, slideFrame, statParts, bodyPt, stepCards, statGrid, titleColors, titleFrame, SLIDE_W, SLIDE_H } from './docThemes.ts'
import { richRuns, plainText, type RichStyle } from './rich.ts'

// Unicode Bangla font that ships with Windows; PowerPoint and Word fall back on other systems
const BN_FONT = 'Nirmala UI'

export interface DocInfo {
  className: string; subject: string; teacher: string; institution: string
  studentName?: string; roll?: string; section?: string; date?: string
  /** add a closing "thank you" slide */
  thanks?: boolean
}

const layoutOf = (s: DocSection) => s.layout ?? 'bullets'
const nonEmpty = (xs: string[] | undefined) => (xs ?? []).filter((x) => plainText(x).trim())

/** A light page needs a dark accent for print: dark themes use their background colour instead. */
function lum(c: string) {
  const n = parseInt(c.replace('#', ''), 16)
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}
export const printAccent = (th: DocTheme) => (lum(th.bg) < 0.4 ? th.bg : th.accent)
export const printSoft = (th: DocTheme) => (lum(th.bg) < 0.4 ? '#eef2ff' : th.soft)

// ---------- PowerPoint ----------
type PRun = { text: string; options?: Record<string, unknown> }

/** One paragraph of rich text as pptx runs; `para` options (bullet, align…) go on every run of it. */
function pRuns(text: string, para: Record<string, unknown> = {}, last = true): PRun[] {
  const rs = richRuns(text)
  return rs.map((r, i) => {
    const st: RichStyle = r.style ?? {}
    return {
      text: r.text,
      options: {
        ...para,
        ...(st.color ? { color: hex(st.color) } : {}),
        ...(st.highlight ? { highlight: hex(st.highlight) } : {}),
        ...(st.bold ? { bold: true } : {}),
        ...(st.italic ? { italic: true } : {}),
        ...(st.underline ? { underline: { style: 'sng' } } : {}),
        ...(i === rs.length - 1 && !last ? { breakLine: true } : {}),
      },
    }
  })
}
const bulletRuns = (pts: string[], extra: Record<string, unknown> = {}) =>
  pts.flatMap((x, i) => pRuns(x, { bullet: { indent: 22 }, paraSpaceAfter: 8, ...extra }, i === pts.length - 1))

/** 16:9 slides: a title slide, one slide per section in its layout, an optional closing slide. */
/** withAnim: keep each slide's entrance animation (and a soft fade between slides); false makes a still file. */
/** loadImage: turns a slide's picture into a data URL; a picture that fails to load is left out. */
export async function slidesPptx(d: AiDoc, info: DocInfo, th: DocTheme, withAnim = true, lang: 'bn' | 'en' = 'bn', loadImage?: (img: SlideImage) => Promise<string>): Promise<Blob> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const p = new PptxGenJS()
  p.layout = 'LAYOUT_WIDE' // 13.33 × 7.5 in
  p.title = plainText(d.title)
  const W = SLIDE_W, H = SLIDE_H
  const A = hex(th.accent), S = hex(th.soft), INK = hex(th.ink), BG = hex(th.bg), ON = hex(th.onAccent)
  const TC = titleColors(th), TBG = hex(TC.bg), TINK = hex(TC.ink), TRULE = hex(TC.rule)
  const F = { fontFace: BN_FONT }
  type Slide = ReturnType<typeof p.addSlide>

  // every picture as a data URL first, all at once; one that fails is simply left out
  const load = async (img?: SlideImage | null) => (img && loadImage ? loadImage(img).catch(() => '') : '')
  const [titleData, ...data] = await Promise.all([load(d.image), ...d.sections.map((s) => load(s.image))])

  const deco = (sl: Slide) => {
    if (th.deco === 'band') { sl.addShape('rect', { x: 0, y: 0, w: W, h: 0.16, fill: { color: A }, line: { color: A } }); sl.addShape('rect', { x: 0, y: H - 0.08, w: W, h: 0.08, fill: { color: S }, line: { color: S } }) }
    if (th.deco === 'bar') sl.addShape('rect', { x: 0, y: 0, w: 0.22, h: H, fill: { color: A }, line: { color: A } })
    if (th.deco === 'circles') { sl.addShape('ellipse', { x: W - 1.6, y: -0.9, w: 2.6, h: 2.6, fill: { color: S }, line: { color: S } }); sl.addShape('ellipse', { x: W - 0.9, y: 1.1, w: 1.1, h: 1.1, fill: { color: A, transparency: 70 }, line: { color: A, transparency: 70 } }) }
    if (th.deco === 'corner') sl.addShape('rtTriangle', { x: W - 2.2, y: H - 1.6, w: 2.2, h: 1.6, flipH: true, fill: { color: S }, line: { color: S } })
    if (th.deco === 'rule') sl.addShape('rect', { x: 0.6, y: 6.88, w: W - 1.2, h: 0.02, fill: { color: S }, line: { color: S } })
    if (th.deco === 'block') sl.addShape('rect', { x: 0, y: 0.45, w: 0.32, h: 0.9, fill: { color: A }, line: { color: A } })
    if (th.deco === 'glow') { sl.addShape('ellipse', { x: W - 3.6, y: -2.2, w: 5.5, h: 5.5, fill: { color: A, transparency: 88 }, line: { color: A, transparency: 88 } }); sl.addShape('ellipse', { x: -1.5, y: H - 2, w: 3.2, h: 3.2, fill: { color: A, transparency: 92 }, line: { color: A, transparency: 92 } }) }
  }
  /** a picture in its panel (edge to edge, or whole on a card) with its credit line */
  const picture = (sl: Slide, img: SlideImage, src: string, panel: Box, name: Record<string, string>, forceCover = false) => {
    const fit = forceCover ? { mode: 'cover' as const, box: panel } : imageBox(panel, img)
    const b = fit.box, r = img.h / Math.max(1, img.w)
    if (fit.mode === 'card') sl.addShape('rect', { ...name, x: panel.x, y: panel.y, w: panel.w, h: panel.h, fill: { color: S }, line: { color: S } })
    sl.addImage({ ...name, data: src, x: b.x, y: b.y, w: b.w, h: b.w * r, ...(fit.mode === 'cover' ? { sizing: { type: 'cover', w: b.w, h: b.h } } : {}), altText: img.credit || 'picture' })
    if (!img.credit) return
    if (fit.mode === 'cover') {
      sl.addShape('rect', { ...name, x: panel.x, y: panel.y + panel.h - 0.34, w: panel.w, h: 0.34, fill: { color: '000000', transparency: 45 }, line: { color: '000000', transparency: 45 } })
      sl.addText(img.credit, { ...F, ...name, x: panel.x + 0.1, y: panel.y + panel.h - 0.34, w: panel.w - 0.2, h: 0.34, fontSize: 8, color: 'FFFFFF', align: 'right', valign: 'middle' })
    } else sl.addText(img.credit, { ...F, ...name, x: panel.x + 0.3, y: b.y + b.h + 0.08, w: panel.w - 0.6, h: 0.4, fontSize: 8, color: INK, transparency: 30, align: 'center', valign: 'top' })
  }
  p.defineSlideMaster({
    title: 'BODY', background: { color: BG },
    objects: [{ text: { text: [info.institution, info.subject].filter(Boolean).join(' · '), options: { ...F, x: 0.6, y: 7.0, w: 7, h: 0.35, fontSize: 11, color: INK, transparency: 40 } } }],
    slideNumber: { x: 12.3, y: 7.0, w: 0.6, h: 0.35, ...F, fontSize: 11, color: INK },
  })

  // title slide: the title on the theme's title colour, the picture (if any) filling the right side
  const t = p.addSlide()
  t.background = { color: TBG }
  const tf = titleFrame(!!titleData)
  if (titleData && d.image) picture(t, d.image, titleData, tf.image!, {}, true)
  else {
    t.addShape('ellipse', { x: W - 4.2, y: -1.8, w: 6, h: 6, fill: { color: TINK, transparency: 90 }, line: { color: TINK, transparency: 90 } })
    t.addShape('ellipse', { x: -1.2, y: H - 2.2, w: 3.4, h: 3.4, fill: { color: TINK, transparency: 92 }, line: { color: TINK, transparency: 92 } })
  }
  const tx = tf.text.x, tw = tf.text.w
  const kicker = info.institution || [info.className, info.subject].filter(Boolean).join(' · ')
  if (kicker) t.addText(kicker, { ...F, x: tx, y: 1.2, w: tw, h: 0.5, fontSize: 15, bold: true, color: TINK, transparency: 20, valign: 'bottom' })
  t.addShape('rect', { x: tx, y: 1.85, w: 1.1, h: 0.08, fill: { color: TRULE }, line: { color: TRULE } })
  t.addText(pRuns(d.title), { ...F, x: tx, y: 2.1, w: tw, h: 2.1, fontSize: titleData ? 36 : 42, bold: true, color: TINK, valign: 'top', fit: 'shrink' })
  const sub = d.subtitle || [info.className, info.subject].filter(Boolean).join(' · ')
  if (sub) t.addText(pRuns(sub), { ...F, x: tx, y: 4.3, w: tw, h: 0.9, fontSize: 20, color: TINK, transparency: 20, valign: 'top', fit: 'shrink' })
  const by = [info.teacher, info.date].filter(Boolean).join('\n')
  if (by) t.addText(by, { ...F, x: tx, y: 5.7, w: tw, h: 1.0, fontSize: 15, color: TINK, transparency: 20, valign: 'top' })

  d.sections.forEach((s, si) => {
    const sl = p.addSlide({ masterName: 'BODY' })
    deco(sl)
    const src = data[si], img = src ? s.image ?? null : null
    const fr = slideFrame(th, !!img)
    const N = (g: number, p = false) => ({ objectName: `qa_${g}${p ? '_p' : ''}` })
    sl.addText(pRuns(s.heading), { ...F, ...fr.heading, fontSize: 28, bold: true, color: A, valign: 'bottom', fit: 'shrink' })
    sl.addShape('rect', { ...fr.rule, fill: { color: A }, line: { color: A } })
    // the picture comes in with the first part of the slide
    if (img && src) picture(sl, img, src, fr.image!, N(0))
    const { x: x0, y: top, w: cw, h: bh } = fr.body
    const pts = nonEmpty(s.points), pts2 = nonEmpty(s.points2)
    const size = (n: number) => bodyPt(n, !!img)
    const lay = layoutOf(s)

    if (lay === 'highlight') {
      const big = s.text || pts[0] || ''
      sl.addShape('roundRect', { ...N(0), x: x0, y: top, w: cw, h: 2.3, fill: { color: A }, line: { color: A }, rectRadius: 0.12 })
      sl.addText(pRuns(big), { ...F, ...N(0), x: x0 + 0.45, y: top + 0.1, w: cw - 0.9, h: 2.1, fontSize: img ? 24 : 28, bold: true, color: ON, valign: 'middle', fit: 'shrink' })
      const rest = s.text ? pts : pts.slice(1)
      if (rest.length) sl.addText(bulletRuns(rest), { ...F, ...N(1, true), x: x0 + 0.1, y: top + 2.6, w: cw - 0.2, h: bh - 2.6, fontSize: size(rest.length + 2), color: INK, valign: 'top', fit: 'shrink' })
    } else if (lay === 'stats' && pts.length) {
      const items = pts.slice(0, 4).map(statParts)
      const { cols, rows } = statGrid(items.length, !!img), gap = 0.3
      const cwc = (cw - gap * (cols - 1)) / cols, ch = Math.min(2.8, (bh - gap * (rows - 1)) / rows)
      items.forEach((it, k) => {
        const x = x0 + (k % cols) * (cwc + gap), y = top + Math.floor(k / cols) * (ch + gap)
        sl.addShape('roundRect', { ...N(k), x, y, w: cwc, h: ch, fill: { color: S }, line: { color: S }, rectRadius: 0.1 })
        sl.addShape('rect', { ...N(k), x, y, w: cwc, h: 0.09, fill: { color: A }, line: { color: A } })
        sl.addText(pRuns(it.big || '•'), { ...F, ...N(k), x: x + 0.25, y: y + 0.25, w: cwc - 0.5, h: ch * 0.45, fontSize: items.length > 3 || img ? 34 : 40, bold: true, color: A, valign: 'bottom', fit: 'shrink' })
        sl.addText(pRuns(it.label), { ...F, ...N(k), x: x + 0.25, y: y + 0.3 + ch * 0.45, w: cwc - 0.5, h: ch * 0.55 - 0.45, fontSize: 15, color: INK, valign: 'top', fit: 'shrink' })
      })
      const rest = pts.slice(4)
      if (rest.length) sl.addText(bulletRuns(rest), { ...F, ...N(items.length, true), x: x0, y: top + rows * (ch + gap), w: cw, h: Math.max(0.6, bh - rows * (ch + gap)), fontSize: 16, color: INK, valign: 'top', fit: 'shrink' })
    } else if (lay === 'steps' && stepCards(pts.length, !!img)) {
      const n = pts.length, gap = cw / n
      sl.addShape('line', { x: x0 + gap / 2, y: top + 0.5, w: cw - gap, h: 0, line: { color: A, width: 3 } })
      pts.forEach((x, i) => {
        const cx = x0 + gap * i + gap / 2
        sl.addShape('ellipse', { ...N(i), x: cx - 0.5, y: top, w: 1, h: 1, fill: { color: A }, line: { color: BG, width: 3 } })
        sl.addText(String(i + 1), { ...F, ...N(i), x: cx - 0.5, y: top, w: 1, h: 1, fontSize: 24, bold: true, color: ON, align: 'center', valign: 'middle' })
        sl.addShape('roundRect', { ...N(i), x: cx - gap / 2 + 0.1, y: top + 1.3, w: gap - 0.2, h: bh - 1.4, fill: { color: S }, line: { color: S }, rectRadius: 0.1 })
        sl.addText(pRuns(x, { align: 'center' }), { ...F, ...N(i), x: cx - gap / 2 + 0.2, y: top + 1.4, w: gap - 0.4, h: bh - 1.6, fontSize: n > 4 || img ? 16 : 18, color: INK, valign: 'top', fit: 'shrink' })
      })
    } else if ((lay === 'compare' || lay === 'two_column') && (pts.length || pts2.length)) {
      const w2 = (cw - 0.35) / 2
      ;[[s.label1, pts, A, ON], [s.label2, pts2, lay === 'compare' ? INK : A, lay === 'compare' ? BG : ON]].forEach(([label, list, fill, fg], k) => {
        const x = x0 + k * (w2 + 0.35)
        sl.addShape('roundRect', { ...N(k), x, y: top, w: w2, h: bh, fill: { color: S }, line: { color: S }, rectRadius: 0.12 })
        sl.addShape('rect', { ...N(k), x, y: top, w: w2, h: 0.75, fill: { color: fill as string }, line: { color: fill as string } })
        sl.addText(pRuns((label as string) || ''), { ...F, ...N(k), x: x + 0.2, y: top, w: w2 - 0.4, h: 0.75, fontSize: 20, bold: true, color: fg as string, valign: 'middle' })
        const l = list as string[]
        if (l.length) sl.addText(bulletRuns(l), { ...F, ...N(k), x: x + 0.2, y: top + 0.9, w: w2 - 0.4, h: bh - 1.05, fontSize: size(Math.max(pts.length, pts2.length)), color: INK, valign: 'top', fit: 'shrink' })
      })
    } else if (lay === 'table' && (s.table?.length ?? 0) > 1) {
      const rows = s.table!.map((r, ri) => r.map((c) => ({
        text: pRuns(c),
        options: ri === 0 ? { bold: true, color: ON, fill: { color: A } } : { color: INK, fill: { color: ri % 2 ? BG : S } },
      })))
      const big = rows.length > 6 || (rows[0]?.length ?? 0) > 3
      sl.addTable(rows as never, { ...F, ...N(0), x: x0, y: top, w: cw, fontSize: big || img ? 14 : 18, border: { type: 'solid', pt: 1, color: A }, valign: 'middle', margin: 0.08 })
    } else {
      // bullets (also steps with many items, and stats without numbers, as a list)
      const runs: PRun[] = []
      if (s.text) runs.push(...pRuns(s.text, { paraSpaceAfter: 10 }, !pts.length))
      if (lay === 'steps') runs.push(...pts.flatMap((x, i) => pRuns(x, { bullet: { type: 'number' }, paraSpaceAfter: 8 }, i === pts.length - 1)))
      else runs.push(...bulletRuns(pts))
      if (runs.length) sl.addText(runs, { ...F, ...N(0, true), x: x0 + 0.1, y: top, w: cw - 0.2, h: bh, fontSize: size(pts.length + (s.text ? 2 : 0)), color: INK, valign: 'top', fit: 'shrink' })
    }
    if (s.notes) sl.addNotes(plainText(s.notes))
  })

  if (info.thanks) {
    const e = p.addSlide()
    e.background = { color: TBG }
    e.addShape('rect', { x: W / 2 - 0.55, y: 2.35, w: 1.1, h: 0.08, fill: { color: TRULE }, line: { color: TRULE } })
    e.addText(lang === 'en' ? 'Thank you' : 'ধন্যবাদ', { ...F, x: 0, y: 2.6, w: W, h: 1.4, fontSize: 54, bold: true, color: TINK, align: 'center' })
    const q = [info.teacher, info.institution].filter(Boolean).join(' · ')
    if (q) e.addText(q, { ...F, x: 0, y: 4.1, w: W, h: 0.6, fontSize: 18, color: TINK, align: 'center', transparency: 15 })
  }
  const out = (await p.write({ outputType: 'arraybuffer' })) as ArrayBuffer
  if (!withAnim || !d.sections.some((x) => x.anim && x.anim !== 'none')) return new Blob([out], { type: PPTX_MIME })
  return addAnimations(out, d.sections)
}

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

// ---------- animations ----------
// pptxgenjs writes no animations, so they are added to each slide's XML afterwards: every body object
// was named qa_<group>[_p]; a group comes in on one click, and with "stagger" each group (or each
// paragraph of a _p text box) gets its own click. Effects are PowerPoint's built-in entrance presets.

/** frame: a table (graphicFrame) or a picture (pic), which PowerPoint animates without a build group */
type Target = { spid: string; para?: number; frame?: boolean }
/** one entrance effect on one target, in PowerPoint's timing XML */
function effectXml(anim: Exclude<SlideAnim, 'none'>, t: Target, first: boolean, next: () => number): string {
  const id = next() // the effect's own node first, so ids grow in document order
  const tgt = `<p:tgtEl><p:spTgt spid="${t.spid}">${t.para === undefined ? '' : `<p:txEl><p:pRg st="${t.para}" end="${t.para}"/></p:txEl>`}</p:spTgt></p:tgtEl>`
  const show = () => `<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`
  const prop = (name: string, from: string, to: string) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${next()}" dur="500" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>${name}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`
  const filter = (f: string) => `<p:animEffect transition="in" filter="${f}"><p:cBhvr><p:cTn id="${next()}" dur="500"/>${tgt}</p:cBhvr></p:animEffect>`
  const [preset, sub, body] = anim === 'fade' ? [10, 0, () => filter('fade')]
    : anim === 'fly' ? [2, 4, () => prop('ppt_x', '#ppt_x', '#ppt_x') + prop('ppt_y', '1+#ppt_h/2', '#ppt_y')]
    : anim === 'zoom' ? [53, 16, () => prop('ppt_w', '0', '#ppt_w') + prop('ppt_h', '0', '#ppt_h') + filter('fade')]
    : [22, 8, () => filter('wipe(left)')]
  return `<p:par><p:cTn id="${id}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold"${t.frame ? '' : ' grpId="0"'} nodeType="${first ? 'clickEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${show()}${body()}</p:childTnLst></p:cTn></p:par>`
}

/** The <p:timing> for one slide, or '' when it has nothing to animate. */
export function slideTiming(xml: string, anim: SlideAnim, stagger: boolean): string {
  if (anim === 'none') return ''
  type Obj = { spid: string; group: number; byPara: boolean; paras: number; frame: boolean; text: boolean }
  const objs: Obj[] = []
  const re = /<p:(sp|graphicFrame|pic)>[\s\S]*?<\/p:\1>/g
  for (const m of xml.matchAll(re)) {
    const id = /<p:cNvPr id="(\d+)" name="qa_(\d+)(_p)?"/.exec(m[0])
    if (!id) continue
    objs.push({ spid: id[1], group: Number(id[2]), byPara: !!id[3], paras: (m[0].match(/<a:p>|<a:p /g) ?? []).length, frame: m[1] !== 'sp', text: /<a:t>[^<]/.test(m[0]) })
  }
  if (!objs.length) return ''
  const steps: { t: Target; para: boolean }[][] = []
  if (!stagger) steps.push(objs.map((o) => ({ t: { spid: o.spid, frame: o.frame }, para: false })))
  else for (const g of [...new Set(objs.map((o) => o.group))].sort((a, b) => a - b)) {
    const inG = objs.filter((o) => o.group === g)
    const whole = inG.filter((o) => !o.byPara || o.paras < 2)
    if (whole.length) steps.push(whole.map((o) => ({ t: { spid: o.spid, frame: o.frame }, para: false })))
    for (const o of inG.filter((o) => o.byPara && o.paras >= 2)) for (let k = 0; k < o.paras; k++) steps.push([{ t: { spid: o.spid, para: k }, para: true }])
  }
  let n = 2
  const next = () => ++n
  const clicks = steps.map((st) => {
    const outer = next(), inner = next()
    return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${st.map((e, k) => effectXml(anim, e.t, k === 0, next)).join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`
  }).join('')
  const paraBuilt = new Set(steps.flat().filter((e) => e.para).map((e) => e.t.spid))
  const bld = objs.filter((o) => !o.frame).map((o) => `<p:bldP spid="${o.spid}" grpId="0"${paraBuilt.has(o.spid) ? ' build="p"' : ''}${o.text ? '' : ' animBg="1"'}/>`).join('')
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ''}</p:timing>`
}

async function addAnimations(buf: ArrayBuffer, sections: DocSection[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(buf)
  const total = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length
  for (let k = 2; k <= total; k++) {
    const s = sections[k - 2] // slide 1 is the title; a "thank you" slide may follow the sections
    const name = `ppt/slides/slide${k}.xml`
    let xml = await zip.file(name)!.async('string')
    const timing = s ? slideTiming(xml, s.anim ?? 'none', !!s.stagger) : ''
    const extra = '<p:transition spd="med"><p:fade/></p:transition>' + timing
    xml = xml.includes('<p:extLst>') && xml.lastIndexOf('<p:extLst>') > xml.indexOf('</p:cSld>')
      ? xml.slice(0, xml.lastIndexOf('<p:extLst>')) + extra + xml.slice(xml.lastIndexOf('<p:extLst>'))
      : xml.replace('</p:sld>', extra + '</p:sld>')
    zip.file(name, xml)
  }
  return zip.generateAsync({ type: 'blob', mimeType: PPTX_MIME, compression: 'DEFLATE' })
}

// ---------- Word ----------
/** Assignment as a Word file: a cover page in the theme colours, then each part in its layout. */
/** note: make lecture notes instead (a title band and an info line, no cover page) */
export async function assignmentDocx(d: AiDoc, info: DocInfo, th: DocTheme, note?: 'class' | 'student'): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, UnderlineType, PageBreak } = await import('docx')
  const A = hex(printAccent(th)), S = hex(printSoft(th))
  const font = { ascii: BN_FONT, hAnsi: BN_FONT, cs: BN_FONT, eastAsia: BN_FONT }
  type O = { bold?: boolean; size?: number; color?: string }
  const runs = (text: string, o: O = {}) => richRuns(text).map((r) => {
    const st: RichStyle = r.style ?? {}
    return new TextRun({
      text: r.text, font, size: (o.size ?? 12) * 2, bold: o.bold || st.bold, italics: st.italic,
      color: st.color ? hex(st.color) : o.color,
      ...(st.highlight ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(st.highlight) } } : {}),
      ...(st.underline ? { underline: { type: UnderlineType.SINGLE } } : {}),
    })
  })
  const para = (text: string, o: O & { center?: boolean; after?: number } = {}) =>
    new Paragraph({ children: runs(text, o), alignment: o.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED, spacing: { after: o.after ?? 120, line: 300 } })
  const line = { style: BorderStyle.SINGLE, size: 6, color: A }
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const fill = (c: string) => ({ type: ShadingType.CLEAR, color: 'auto', fill: c })
  const cellP = (text: string, o: O = {}) => new Paragraph({ children: runs(text, o), spacing: { before: 60, after: 60 } })

  // cover page
  const coverRows: [string, string][] = [
    ['শিক্ষার্থীর নাম', info.studentName ?? ''], ['রোল', info.roll ?? ''], ['শ্রেণি', info.className], ['শাখা', info.section ?? ''],
    ['বিষয়', info.subject], ['শিক্ষকের নাম', info.teacher], ['প্রতিষ্ঠান', info.institution], ['জমার তারিখ', info.date ?? ''],
  ]
  const band = (label: string, extra: InstanceType<typeof Paragraph>[] = []) => new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: [new TableRow({ children: [new TableCell({
        shading: fill(A), margins: { top: 500, bottom: 500, left: 400, right: 400 },
        children: [
          ...(info.institution ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: info.institution, font, size: 30, bold: true, color: 'FFFFFF' })] })] : []),
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: label, font, size: 24, color: 'FFFFFF' })] }),
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: richRuns(d.title).map((r) => new TextRun({ text: r.text, font, size: 44, bold: true, color: 'FFFFFF' })) }),
          ...(d.subtitle ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: plainText(d.subtitle), font, size: 26, color: 'FFFFFF' })] })] : []),
          ...extra,
        ],
      })] })],
    })
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = note ? [
    band(note === 'student' ? 'পড়ার নোট' : 'ক্লাস নোট'),
    new Paragraph({ spacing: { before: 120, after: 240 }, children: [new TextRun({ text: [info.className && `শ্রেণি: ${info.className}`, info.subject && `বিষয়: ${info.subject}`, info.teacher && `শিক্ষক: ${info.teacher}`].filter(Boolean).join('    ·    '), font, size: 22, color: '475569' })] }),
  ] : [
    band('অ্যাসাইনমেন্ট'),
    new Paragraph({ spacing: { after: 400 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: coverRows.map(([k, v]) => new TableRow({ children: [
        new TableCell({ width: { size: 32, type: WidthType.PERCENTAGE }, shading: fill(S), margins: { left: 120, right: 120 }, children: [cellP(k, { bold: true })] }),
        new TableCell({ width: { size: 68, type: WidthType.PERCENTAGE }, margins: { left: 120, right: 120 }, children: [cellP(v || ' ')] }),
      ] })),
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ]

  const table = (rows: string[][]) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: rows.map((r, ri) => new TableRow({ children: r.map((c) => new TableCell({
      shading: ri === 0 ? fill(A) : ri % 2 ? undefined : fill(S), margins: { left: 100, right: 100 },
      children: [cellP(c, ri === 0 ? { bold: true, color: 'FFFFFF' } : {})],
    })) })),
  })
  for (const s of d.sections) {
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 140 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: A, space: 2 } },
      children: runs(s.heading, { bold: true, size: 15, color: A }),
    }))
    const lay = layoutOf(s), pts = nonEmpty(s.points), pts2 = nonEmpty(s.points2)
    if (lay === 'highlight' && s.text) {
      children.push(new Paragraph({
        shading: fill(S), border: { left: { style: BorderStyle.SINGLE, size: 24, color: A, space: 8 } },
        spacing: { before: 80, after: 160, line: 320 }, indent: { left: 200, right: 200 }, children: runs(s.text, { bold: true, size: 13 }),
      }))
    } else for (const ln of s.text.split(/\n+/).filter((x) => x.trim())) children.push(para(ln.trim()))
    if ((lay === 'compare' || lay === 'two_column') && (pts.length || pts2.length)) {
      const n = Math.max(pts.length, pts2.length)
      children.push(table([[s.label1 || ' ', s.label2 || ' '], ...Array.from({ length: n }, (_, i) => [pts[i] ?? '', pts2[i] ?? ''])]))
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }))
    } else if (lay === 'table' && (s.table?.length ?? 0) > 1) {
      children.push(table(s.table!))
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }))
      for (const pt of pts) children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: runs(pt) }))
    } else if (lay === 'steps') {
      pts.forEach((pt, i) => children.push(new Paragraph({ spacing: { after: 80 }, indent: { left: 360, hanging: 360 }, children: [new TextRun({ text: `${'০১২৩৪৫৬৭৮৯'.split('').reduce((t, d, k) => t.replaceAll(String(k), d), String(i + 1))}. `, font, size: 24, bold: true, color: A }), ...runs(pt)] })))
    } else for (const pt of pts) children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: runs(pt) }))
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: BN_FONT, size: 24 } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children }],
  })
  return Packer.toBlob(doc)
}
