// Word (.docx) export of the question paper.
// Bangla runs use the chosen Bangla font (converted to Bijoy for SutonnyMJ), other runs the
// English font, and fractions become real Word equations (OMML) so they stay editable.
import { svgToPng } from './figure.ts'
import { Document, Packer, Paragraph, TextRun, ShadingType, UnderlineType, ImageRun, AlignmentType, TabStopType, SectionType, Math as OMath, MathRun, MathFraction, BorderStyle, Tab, Table, TableRow, TableCell, WidthType, type ParagraphChild } from 'docx'
import type { Question } from '../../../shared/types.ts'
import type { PaperState, ElementStyle } from '../store/paper.ts'
import { segments, boardText } from './format.ts'
import { splitRuns, unicodeToBijoy } from './bijoy.ts'
import { richRuns, hasRich, type RichStyle } from './rich.ts'
import { buildSections, questionLabel, sectionLabel, paperTotal, isMixed, shortOptions, answerText, letters, paperSettings, plabel } from './paperModel.ts'
import { numerals } from './util.ts'
  /** A real tab element (<w:tab/>). A tab character inside the text is ignored by older Word (2007), which runs the options together. */ const TAB = () => new TextRun({ children: [new Tab()] })

const PAGE_W = 11906, PAGE_H = 16838, MX = 850, MY = 794
const CONTENT_W = PAGE_W - 2 * MX
const IND = 420 // hanging indent for question numbers (twips)

interface RunOpts { bn: string; en: string; size: number; bold?: boolean; italic?: boolean; mixed?: boolean; rich?: RichStyle | null }

function runs(text: string, o: RunOpts): ParagraphChild[] {
  // words the teacher coloured / highlighted / made bold keep that look in Word
  if (hasRich(text)) return richRuns(text).flatMap((r) => runs(r.text, { ...o, rich: r.style, bold: o.bold || r.style?.bold, italic: o.italic || r.style?.italic }))
  const look = o.rich ? {
    ...(o.rich.color ? { color: o.rich.color.slice(1).toUpperCase() } : {}),
    ...(o.rich.highlight ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: o.rich.highlight.slice(1).toUpperCase() } } : {}),
    ...(o.rich.underline ? { underline: { type: UnderlineType.SINGLE } } : {}),
  } : {}
  const out: ParagraphChild[] = []
  const AR_FONT = 'Traditional Arabic' // Word falls back to another Arabic font when it is missing
  const font = (f: string) => ({ ascii: f, hAnsi: f, cs: f, eastAsia: f })
  boardText(text, !!o.mixed).split('\n').forEach((line, li) => {
    if (li > 0) out.push(new TextRun({ break: 1 }))
    for (const seg of segments(line)) {
      if (seg.kind === 'frac') {
        out.push(new OMath({ children: [new MathFraction({ numerator: [new MathRun(seg.num)], denominator: [new MathRun(seg.den)] })] }))
        continue
      }
      for (const r of splitRuns(seg.text)) {
        if (r.kind === 'ar') {
          out.push(new TextRun({ text: r.text, rightToLeft: true, font: font(AR_FONT), size: Math.round(o.size * 1.15), sizeComplexScript: Math.round(o.size * 1.15), bold: o.bold, boldComplexScript: o.bold, ...look }))
          continue
        }
        const bn = r.kind === 'bn'
        out.push(new TextRun({
          text: bn && o.bn === 'SutonnyMJ' ? unicodeToBijoy(r.text) : r.text,
          font: font(bn ? o.bn : o.en),
          size: bn ? o.size : Math.round(o.size * 0.92), sizeComplexScript: o.size,
          bold: o.bold, boldComplexScript: o.bold, italics: o.italic, ...look,
        }))
      }
    }
  })
  return out
}

/** The paper as a Word file; with answersOnly, just the answer key under a short header. */
export async function exportDocx(p: PaperState, opts: { answersOnly?: boolean } = {}): Promise<Blob> {
  const h = p.header, s = paperSettings(p.settings, h)
  const base = s.fontSize * 2
  const sections = buildSections(p.questions, s)
  const total = paperTotal(sections)
  const n = (x: number) => numerals(x, s.numerals)
  const tx = (id: string, def: string) => p.texts[id] ?? def
  /** run options for an element, honouring per-element fonts made in the editor */
  const ro = (id: string | null, extra: Partial<RunOpts> = {}): RunOpts => {
    const st: ElementStyle = (id && p.styles[id]) || {}
    return { bn: st.bn ?? s.bnFont, en: st.en ?? s.enFont, size: st.size ? st.size * 2 : base, italic: st.italic, ...extra, ...(st.bold !== undefined ? { bold: st.bold } : {}), ...(st.size ? { size: st.size * 2 } : {}) }
  }
  const T = (text: string, id: string | null = null, extra: Partial<RunOpts> = {}) => runs(text, ro(id, extra))
  const rightTab = [{ type: TabStopType.RIGHT, position: CONTENT_W }]
  /** paragraph indent/spacing for an element the teacher moved on screen (mm → twips).
   *  Word has no free positioning for text, so a move becomes an indent and space above. */
  const moved = (id: string, centered = false) => {
    const st = p.styles[id]
    const dx = Math.round((st?.dx ?? 0) * 56.7 * (centered ? 2 : 1)), dy = Math.round(Math.max(0, st?.dy ?? 0) * 56.7)
    return { indent: dx > 0 ? { left: dx } : dx < 0 ? { right: -dx } : undefined, before: dy || undefined }
  }
  const center = (children: ParagraphChild[], after = 0, id = '') => {
    const m = moved(id, true)
    return new Paragraph({ alignment: AlignmentType.CENTER, children, indent: m.indent, spacing: { after, before: m.before } })
  }
  const scaleOf = (id: string) => p.styles[id]?.scale ?? 1

  // ---------- header ----------
  const head: Paragraph[] = []
  if (h.setCode || h.subjectCode) {
    head.push(new Paragraph({ tabStops: rightTab, children: [
      ...(h.setCode ? T(`সেট: ${h.setCode}`, 'h:setCode', { bold: true }) : []),
      TAB(),
      ...(h.subjectCode ? T(`বিষয় কোড: ${h.subjectCode}`) : []),
    ] }))
  }
  if (h.logo) {
    const data = Uint8Array.from(atob(h.logo.split(',')[1]), (c) => c.charCodeAt(0))
    head.push(center([new ImageRun({ type: 'png', data, transformation: { width: Math.round(72 * scaleOf('logo')), height: Math.round(72 * scaleOf('logo')) } })], 0, 'logo'))
  }
  if (h.institution) head.push(center(T(h.institution, 'h:institution', { bold: true, size: Math.round(base * 1.2) }), 0, 'h:institution'))
  if (h.address) head.push(center(T(h.address, 'h:address', { size: Math.round(base * 0.85) }), 0, 'h:address'))
  if (h.examName) head.push(center(T(h.examName, 'h:examName', { bold: true, size: Math.round(base * 1.1) }), 0, 'h:examName'))
  if (s.layout === 'school') {
    if (h.className || h.subject) head.push(center([...T(`${tx('l:class', plabel(s, 'class'))}${h.className}`), new TextRun({ text: '      ' }), ...T(`${tx('l:subject', plabel(s, 'subject'))}${h.subject}`)]))
  } else if (h.subject) {
    const sub = s.en ? '' : sections.length === 1 && sections[0].type === 'mcq' ? '(বহুনির্বাচনি অভীক্ষা)' : sections.length === 1 && sections[0].type === 'cq' ? '(সৃজনশীল প্রশ্ন)' : ''
    head.push(center([...T(h.subject, 'h:subject', { bold: true }), ...(sub ? T(` ${tx('l:subtitle', sub)}`) : [])], 0, 'h:subject'))
  }
  // the line under the header sits on the last header paragraph: an empty paragraph right
  // before a column break is dropped by older Word, and the line went missing
  const rule = { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 4 } }
  head.push(new Paragraph({ tabStops: rightTab, ...(h.instructions ? {} : { border: rule, spacing: { after: 100 } }), children: [
    ...(h.time ? T(`${tx('l:time', plabel(s, 'time'))}${h.time}`) : []), TAB(),
    ...T(`${tx('l:full', plabel(s, 'full'))}${h.fullMarks || (total ? n(total) : '')}`),
  ] }))
  if (h.instructions) head.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, border: rule, indent: moved('h:instructions').indent, spacing: { before: moved('h:instructions').before, after: 100 }, children: T(h.instructions, 'h:instructions', { size: Math.round(base * 0.8) }) }))

  // ---------- questions ----------
  // drawings become pictures first (Word has no SVG)
  const figs = new Map((await Promise.all(p.questions.filter((q) => q.figure).map(async (q) => [q.id, await svgToPng(q.figure!)] as const))).filter((x) => x[1]))
  const docSections: { columns: number; children: (Paragraph | Table)[] }[] = [{ columns: 1, children: head }]
  const push = (columns: number, ps: (Paragraph | Table)[]) => {
    const last = docSections[docSections.length - 1]
    if (last.columns === columns) last.children.push(...ps)
    else docSections.push({ columns, children: ps })
  }

  sections.forEach((sec, si) => {
    const cols = sec.type === 'mcq' && s.mcqColumns === 2 ? 2 : 1
    const colW = cols === 2 ? Math.floor((CONTENT_W - 510) / 2) : CONTENT_W
    if (sec.title && (sections.length > 1 || s.layout === 'school' || sec.anyOf)) {
      const title = tx(`sec:${sec.key}`, s.layout === 'school' ? `${sec.title}:` : sec.title)
      const m = moved(`sec:${sec.key}`)
      push(1, [s.layout === 'board'
        ? new Paragraph({ tabStops: rightTab, indent: m.indent, spacing: { before: 60 + (m.before ?? 0), after: 60 }, children: [...T(title, `sec:${sec.key}`, { bold: true }), TAB(), ...(s.showMarks && sec.marksLine ? T(`(${sec.marksLine})`) : [])] })
        : new Paragraph({ tabStops: rightTab, indent: m.indent, spacing: { before: 120 + (m.before ?? 0), after: 40 }, children: [...T(`${sectionLabel(s, si)}${title}`, `sec:${sec.key}`, { bold: true }), TAB(), ...(s.showMarks ? T(sec.marksLine) : [])] })])
    }
    const ps: (Paragraph | Table)[] = []
    sec.questions.forEach((q: Question, i) => {
      const mixed = isMixed(q, s, h)
      const label = questionLabel(s, sec, i, q)
      const showQMarks = s.showMarks && s.layout === 'board' && (q.type === 'short' || q.type === 'broad')
      ps.push(new Paragraph({
        indent: { left: IND, hanging: IND }, alignment: AlignmentType.LEFT, keepNext: q.type === 'mcq' || q.type === 'cq',
        tabStops: [{ type: TabStopType.LEFT, position: IND }, ...(showQMarks ? [{ type: TabStopType.RIGHT, position: colW }] : [])],
        spacing: { before: q.type === 'cq' ? 120 : 40 },
        children: [...T(label), TAB(), ...T(q.stem, `q:${q.id}`, { mixed }), ...(showQMarks ? [TAB(), ...T(n(q.marks))] : [])],
      }))
      const fig = figs.get(q.id)
      if (fig) {
        const w = Math.round((cols === 2 ? 220 : 300) * scaleOf(`fig:${q.id}`))
        const m = moved(`fig:${q.id}`, true)
        ps.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, indent: m.indent, spacing: { before: 40 + (m.before ?? 0), after: 40 }, children: [new ImageRun({ type: 'png', data: fig.data, transformation: { width: w, height: Math.round((w * fig.height) / fig.width) } })] }))
      }
      if (q.type === 'mcq') {
        const per = shortOptions(q) && cols === 1 ? 4 : 2
        const step = Math.floor((colW - IND) / per)
        // an option too long for its tab slot wraps inside its own cell, like on the website
        const long = q.items.some((it) => it.text.length > (per === 4 ? 12 : 22))
        if (long) {
          const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
          const rows: TableRow[] = []
          for (let k = 0; k < q.items.length; k += per) rows.push(new TableRow({ cantSplit: true, children: q.items.slice(k, k + per).map((it, j) => new TableCell({
            width: { size: step, type: WidthType.DXA }, margins: { left: 0, right: 80 },
            children: [new Paragraph({ indent: { left: 300, hanging: 300 }, keepNext: true, tabStops: [{ type: TabStopType.LEFT, position: 300 }], children: [...T(`${letters(s)[k + j]}.`), TAB(), ...T(it.text, `q:${q.id}:${it.id}`, { mixed })] })],
          })) }))
          ps.push(new Table({ rows, indent: { size: IND, type: WidthType.DXA }, columnWidths: Array(per).fill(step), width: { size: step * per, type: WidthType.DXA },
            borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none } }))
        }
        else for (let k = 0; k < q.items.length; k += per) {
          const chunk = q.items.slice(k, k + per)
          ps.push(new Paragraph({
            indent: { left: IND }, keepNext: k + per < q.items.length,
            tabStops: Array.from({ length: per - 1 }, (_, j) => ({ type: TabStopType.LEFT, position: IND + step * (j + 1) })),
            children: chunk.flatMap((it, j) => [...(j ? [TAB()] : []), ...T(`${letters(s)[k + j]}. `), ...T(it.text, `q:${q.id}:${it.id}`, { mixed })]),
          }))
        }
      }
      if (q.type === 'cq') {
        q.items.forEach((it, k) => ps.push(new Paragraph({
          indent: { left: IND + 360, hanging: 360 }, keepNext: k < q.items.length - 1,
          tabStops: [{ type: TabStopType.LEFT, position: IND + 360 }, { type: TabStopType.RIGHT, position: colW }],
          children: [...T(`${letters(s)[k]}.`), TAB(), ...T(it.text, `q:${q.id}:${it.id}`, { mixed }),
            ...(s.showMarks && it.marks != null ? [TAB(), ...T(n(it.marks))] : [])],
        })))
      }
    })
    push(cols, ps)
  })

  // ---------- answer key ----------
  // like the screen: MCQs as "১. ক" four to a row, other answers one per line
  const keyParas = (pageBreak: boolean) => {
    const ps: Paragraph[] = [new Paragraph({ pageBreakBefore: pageBreak, alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: T(tx('l:answers', plabel(s, 'answers')), 'l:answers', { bold: true, size: Math.round(base * 1.15) }) })]
    const quarter = Math.floor(CONTENT_W / 4)
    for (const sec of sections) {
      if (sec.name && sections.length > 1) ps.push(new Paragraph({ spacing: { before: 80 }, children: T(sec.name, null, { bold: true }) }))
      if (sec.type === 'mcq') {
        for (let k = 0; k < sec.questions.length; k += 4) ps.push(new Paragraph({
          tabStops: [1, 2, 3].map((j) => ({ type: TabStopType.LEFT, position: quarter * j })),
          children: sec.questions.slice(k, k + 4).flatMap((q, j) => [...(j ? [TAB()] : []), ...T(`${questionLabel(s, sec, k + j, q)} ${answerText(q, s).split('.')[0]}`)]),
        }))
      } else sec.questions.forEach((q, i) => ps.push(new Paragraph({
        indent: { left: IND, hanging: IND }, tabStops: [{ type: TabStopType.LEFT, position: IND }],
        children: [...T(questionLabel(s, sec, i, q)), TAB(), ...T(answerText(q, s), null, { mixed: isMixed(q, s, h) })],
      })))
    }
    return ps
  }
  if (opts.answersOnly) {
    // a short header (which paper, which set) and the key, nothing else
    const top: Paragraph[] = []
    if (h.institution) top.push(center(T(h.institution, null, { bold: true, size: Math.round(base * 1.1) })))
    if (h.examName) top.push(center(T(h.examName, null, { bold: true })))
    const line = [h.className && `${plabel(s, 'class')}${h.className}`, h.subject && `${plabel(s, 'subject')}${h.subject}`, h.setCode && `${plabel(s, 'set')}${h.setCode}`].filter(Boolean).join('      ')
    if (line) top.push(center(T(line), 80))
    docSections.splice(0, docSections.length, { columns: 1, children: [...top, ...keyParas(false)] })
  } else if (s.includeAnswerKey && p.questions.length) push(1, keyParas(true))

  const page = { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MY, bottom: MY, left: MX, right: MX } }
  const doc = new Document({
    creator: 'QuestionLens',
    title: p.title || h.examName || 'Question paper',
    // line height close to the website's 1.45 (Bangla fonts already sit tall in Word)
    styles: { default: { document: { run: { font: s.enFont, size: base }, paragraph: { spacing: { line: 288 } } } } },
    sections: docSections.map((d, i) => ({
      properties: {
        page,
        ...(i > 0 ? { type: SectionType.CONTINUOUS } : {}),
        ...(d.columns > 1 ? { column: { count: d.columns, space: 510, separate: true } } : {}),
      },
      children: d.children,
    })),
  })
  return Packer.toBlob(doc)
}
