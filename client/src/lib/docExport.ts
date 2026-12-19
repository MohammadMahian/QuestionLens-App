// Slides (.pptx, editable text) and assignments (.docx) made by the AI from a topic.
import type { AiDoc } from '../../../shared/types.ts'

// Unicode Bangla font that ships with Windows; PowerPoint and Word fall back on other systems
const BN_FONT = 'Nirmala UI'

export interface DocInfo { className: string; subject: string; teacher: string; institution: string; studentName?: string }

/** 16:9 slides: a title slide, then one slide per section with bullets and speaker notes. */
export async function slidesPptx(d: AiDoc, info: DocInfo): Promise<Blob> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const p = new PptxGenJS()
  p.layout = 'LAYOUT_WIDE' // 13.33 × 7.5 in
  p.title = d.title
  const BRAND = '4F46E5', INK = '1E293B', MUTED = '64748B'
  p.defineSlideMaster({
    title: 'BODY', background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: BRAND } } },
      { text: { text: [info.institution, info.subject].filter(Boolean).join(' · '), options: { x: 0.5, y: 7.0, w: 9, h: 0.35, fontFace: BN_FONT, fontSize: 11, color: MUTED } } },
    ],
    slideNumber: { x: 12.3, y: 7.0, w: 0.6, h: 0.35, fontFace: BN_FONT, fontSize: 11, color: MUTED },
  })

  const t = p.addSlide()
  t.background = { color: BRAND }
  t.addText(d.title, { x: 0.8, y: 2.0, w: 11.7, h: 1.6, fontFace: BN_FONT, fontSize: 40, bold: true, color: 'FFFFFF', valign: 'middle' })
  const sub = d.subtitle || [info.className, info.subject].filter(Boolean).join(' · ')
  if (sub) t.addText(sub, { x: 0.8, y: 3.7, w: 11.7, h: 0.7, fontFace: BN_FONT, fontSize: 22, color: 'E0E7FF' })
  const by = [info.teacher, info.institution].filter(Boolean).join('\n')
  if (by) t.addText(by, { x: 0.8, y: 5.4, w: 11.7, h: 1.0, fontFace: BN_FONT, fontSize: 16, color: 'E0E7FF' })

  for (const s of d.sections) {
    const sl = p.addSlide({ masterName: 'BODY' })
    sl.addText(s.heading, { x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontFace: BN_FONT, fontSize: 30, bold: true, color: BRAND })
    const body = s.points.length
      ? s.points.map((x) => ({ text: x, options: { bullet: { indent: 24 }, paraSpaceAfter: 10 } }))
      : [{ text: s.text, options: {} }]
    sl.addText(body, { x: 0.8, y: 1.45, w: 11.7, h: 5.3, fontFace: BN_FONT, fontSize: s.points.length > 5 ? 20 : 24, color: INK, valign: 'top', fit: 'shrink' })
    if (s.notes) sl.addNotes(s.notes)
  }
  return (await p.write({ outputType: 'blob' })) as Blob
}

/** Assignment as a Word file: a cover block, then each section with its paragraphs and points. */
export async function assignmentDocx(d: AiDoc, info: DocInfo): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = await import('docx')
  const font = { ascii: BN_FONT, hAnsi: BN_FONT, cs: BN_FONT, eastAsia: BN_FONT }
  const run = (text: string, o: { bold?: boolean; size?: number; color?: string } = {}) => new TextRun({ text, font, size: (o.size ?? 12) * 2, bold: o.bold, color: o.color })
  const para = (text: string, o: { bold?: boolean; size?: number; center?: boolean; after?: number } = {}) =>
    new Paragraph({ children: [run(text, o)], alignment: o.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED, spacing: { after: o.after ?? 120, line: 300 } })
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const cell = (label: string, value: string) => new TableCell({
    width: { size: 50, type: WidthType.PERCENTAGE },
    borders: { top: none, bottom: none, left: none, right: none },
    children: [new Paragraph({ children: [run(`${label}: `, { bold: true }), run(value || '................................')] })],
  })

  const children = [
    ...(info.institution ? [para(info.institution, { bold: true, size: 16, center: true, after: 60 })] : []),
    para(d.title, { bold: true, size: 18, center: true, after: 60 }),
    ...(d.subtitle ? [para(d.subtitle, { size: 13, center: true, after: 240 })] : []),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: [
        new TableRow({ children: [cell('শিক্ষার্থীর নাম', info.studentName ?? ''), cell('শ্রেণি', info.className)] }),
        new TableRow({ children: [cell('রোল', ''), cell('বিষয়', info.subject)] }),
      ],
    }),
    para('', { after: 120 }),
  ]
  for (const s of d.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, children: [run(s.heading, { bold: true, size: 14, color: '312E81' })] }))
    for (const line of s.text.split(/\n+/).filter((x) => x.trim())) children.push(para(line.trim()))
    for (const pt of s.points) children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: [run(pt)] }))
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: BN_FONT, size: 24 } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children }],
  })
  return Packer.toBlob(doc)
}
