import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import type { AiDoc } from '../../../shared/types.ts'
import { slidesPptx, assignmentDocx } from './docExport.ts'
import { THEMES, themeOf, slideFrame, imageBox, statParts, statJoin, statGrid, stepCards, cq, pt, SLIDE_W, SLIDE_H, FOOTER_TOP, FOOTER_TEXT, SLIDE_NUM, type Box } from './docThemes.ts'

const doc: AiDoc = {
  title: 'সালোকসংশ্লেষণ', subtitle: 'নবম শ্রেণি · জীববিজ্ঞান', other_text: '',
  sections: [
    { heading: 'ভূমিকা', layout: 'bullets', points: ['উদ্ভিদ ⟦c=#e11d48;b⟧খাদ্য⟦/⟧ তৈরি করে', 'আলো লাগে'], text: '', notes: 'বলুন' },
    { heading: 'সংজ্ঞা', layout: 'highlight', points: ['ক্লোরোফিল দরকার'], text: 'আলোর উপস্থিতিতে খাদ্য তৈরি', notes: '' },
    { heading: 'ধাপ', layout: 'steps', points: ['আলো শোষণ', 'পানি ভাঙা', 'গ্লুকোজ তৈরি'], text: '', notes: '' },
    { heading: 'তুলনা', layout: 'compare', label1: 'সালোকসংশ্লেষণ', label2: 'শ্বসন', points: ['খাদ্য তৈরি', 'O₂ বের হয়'], points2: ['খাদ্য ভাঙে', 'CO₂ বের হয়'], text: '', notes: '' },
    { heading: 'টেবিল', layout: 'table', points: [], table: [['উপাদান', 'কাজ'], ['আলো', 'শক্তি'], ['পানি', 'H দেয়']], text: '', notes: '' },
    { heading: 'দুই কলাম', layout: 'two_column', label1: 'সুবিধা', label2: 'অসুবিধা', points: ['ক'], points2: ['খ', 'গ'], text: '', notes: '' },
  ],
}
const info = { className: 'নবম', subject: 'জীববিজ্ঞান', teacher: 'শিক্ষক', institution: 'স্কুল', roll: '১২', date: '১০/১/২০২৭', thanks: true }

describe('slides and assignment export', () => {
  it('has 13 themes', () => {
    expect(THEMES.length).toBe(13)
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(13)
    expect(themeOf('nope').id).toBe('classic')
  })

  it('makes a PowerPoint with title, every layout and a thank-you slide', async () => {
    for (const th of [THEMES[0], themeOf('royal')]) {
      const blob = await slidesPptx(doc, info, th)
      const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
      const slides = Object.keys(files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      expect(slides.length).toBe(doc.sections.length + 2)
      const s1 = strFromU8(files['ppt/slides/slide2.xml'])
      expect(s1).toContain('E11D48') // coloured word kept
      expect(s1).not.toContain('⟦')
      expect(strFromU8(files['ppt/slides/slide6.xml'])).toContain('<a:tbl>')
    }
  })

  it('makes a Word file with a cover page, tables and coloured words', async () => {
    const blob = await assignmentDocx(doc, info, themeOf('forest'))
    const xml = strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml'])
    expect(xml).toContain('জমার তারিখ')
    expect(xml).toContain('১০/১/২০২৭')
    expect(xml).toContain('w:val="E11D48"')
    expect(xml).toContain('শ্বসন')
    expect(xml).toContain('গ্লুকোজ তৈরি')
    expect(xml).not.toContain('⟦')
  })
})

// a real 2 × 1 PNG, so no picture is downloaded in tests
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwHwyBDAA59gb6QNMJ2wAAAABJRU5ErkJggg=='

describe('slides with pictures', () => {
  const pic = (w: number, h: number) => ({ src: PNG, w, h, credit: 'Photo: Rahim, CC BY-SA 4.0, Wikimedia Commons' })
  const withPics: AiDoc = {
    ...doc,
    image: pic(1280, 1600),
    sections: [
      { ...doc.sections[0], image: pic(1280, 1600), anim: 'fade', stagger: true },
      { heading: 'সংখ্যায়', layout: 'stats', points: ['৭১%: গ্যাস থেকে বিদ্যুৎ', '১৯৭১: স্বাধীনতা', '৫৬ হাজার: বর্গমাইল'], text: '', notes: '', image: pic(1280, 640), anim: 'zoom', stagger: false },
      { ...doc.sections[2], anim: 'fly', stagger: true },
    ],
  }
  const unzip = async (b: Blob) => unzipSync(new Uint8Array(await b.arrayBuffer()))

  it('puts the pictures and their credit on the slides and lets them fade in', async () => {
    const files = await unzip(await slidesPptx(withPics, info, themeOf('navy'), true, 'bn', async (img) => img.src))
    const title = strFromU8(files['ppt/slides/slide1.xml'])
    expect(title).toContain('<p:pic>')
    const s2 = strFromU8(files['ppt/slides/slide2.xml'])
    expect(s2).toContain('<p:pic>')
    expect(s2).toContain('Wikimedia Commons')
    // the picture is in the first click group and animates like a table: no build group for it
    const picId = /<p:pic>[\s\S]*?<p:cNvPr id="(\d+)" name="qa_0"/.exec(s2)![1]
    expect(s2).toContain(`<p:spTgt spid="${picId}">`)
    expect(s2).not.toContain(`<p:bldP spid="${picId}"`)
    const timing = s2.slice(s2.indexOf('<p:timing>'))
    expect(timing.indexOf(`spid="${picId}"`)).toBeLessThan(timing.indexOf('<p:txEl>'))
    // a wide picture sits whole on a card; stats get their big numbers
    const s3 = strFromU8(files['ppt/slides/slide3.xml'])
    expect(s3).toContain('<p:pic>')
    expect(s3).not.toContain('<a:srcRect')
    expect(s3).toContain('৭১%')
    expect(s3).toContain('গ্যাস থেকে বিদ্যুৎ')
    expect(strFromU8(files['ppt/slides/slide4.xml'])).not.toContain('<p:pic>')
    expect(Object.keys(files).filter((f) => f.startsWith('ppt/media/')).length).toBeGreaterThanOrEqual(3)
  })

  it('leaves out a picture that fails to load, and makes still files without one', async () => {
    const files = await unzip(await slidesPptx(withPics, info, THEMES[0], false, 'bn', async () => { throw new Error('offline') }))
    expect(strFromU8(files['ppt/slides/slide2.xml'])).not.toContain('<p:pic>')
    const none = await unzip(await slidesPptx(withPics, info, THEMES[0], false))
    expect(strFromU8(none['ppt/slides/slide1.xml'])).not.toContain('<p:pic>')
  })
})

describe('slide geometry', () => {
  const overlap = (a: Box, b: Box) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9
  it('never puts the picture or its credit over the footer or the slide number', () => {
    for (const th of THEMES) {
      const panel = slideFrame(th, true).image!
      const boxes: Box[] = [panel, { x: panel.x, y: panel.y + panel.h - 0.34, w: panel.w, h: 0.34 }] // picture, credit band
      for (const r of [[800, 1000], [1600, 800], [1000, 740]]) {
        const c = imageBox(panel, { w: r[0], h: r[1] })
        boxes.push(c.box)
        if (c.mode === 'card') boxes.push({ x: panel.x + 0.3, y: c.box.y + c.box.h + 0.08, w: panel.w - 0.6, h: 0.4 }) // credit line under the card
      }
      for (const b of boxes) for (const f of [FOOTER_TEXT, SLIDE_NUM]) expect(overlap(b, f), `${th.id} ${JSON.stringify(b)}`).toBe(false)
    }
    expect(FOOTER_TEXT.y).toBeGreaterThanOrEqual(FOOTER_TOP)
    expect(SLIDE_NUM.y + SLIDE_NUM.h).toBeLessThanOrEqual(SLIDE_H)
  })
  it('keeps every picture in the PowerPoint above the footer band', async () => {
    const pic = (w: number, h: number) => ({ src: PNG, w, h, credit: 'Photo: Rahim, CC BY-SA 4.0' })
    const d: AiDoc = { ...doc, sections: [{ ...doc.sections[0], image: pic(1280, 1600) }, { ...doc.sections[0], image: pic(1600, 800) }] }
    const files = unzipSync(new Uint8Array(await (await slidesPptx(d, info, THEMES[0], false, 'bn', async (img) => img.src)).arrayBuffer()))
    const EMU = 914400
    for (const f of ['ppt/slides/slide2.xml', 'ppt/slides/slide3.xml']) {
      const xml = strFromU8(files[f])
      // the picture, its card, credit band and line all end above the footer band; the slide number itself stays clear
      const shapes = [...xml.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)].map((m) => ({ x: +m[1] / EMU, y: +m[2] / EMU, w: +m[3] / EMU, h: +m[4] / EMU }))
      const isNum = (s: Box) => Math.abs(s.x - SLIDE_NUM.x) < 1e-3 && Math.abs(s.y - SLIDE_NUM.y) < 1e-3
      expect(shapes.some(isNum)).toBe(true)
      const inPanel = shapes.filter((s) => s.x >= SLIDE_W * 0.6 - 1e-3 && !isNum(s))
      expect(inPanel.length).toBeGreaterThan(0)
      for (const s of inPanel) expect(s.y + s.h, f).toBeLessThanOrEqual(FOOTER_TOP + 1e-3)
      for (const s of shapes.filter((x) => !isNum(x))) expect(overlap(s, SLIDE_NUM), f).toBe(false)
    }
  })
  it('makes room for a picture on the right', () => {
    const a = slideFrame(themeOf('classic'), false), b = slideFrame(themeOf('classic'), true)
    expect(a.image).toBeNull()
    expect(b.image).toMatchObject({ x: SLIDE_W * 0.6, y: 0, h: FOOTER_TOP })
    expect(b.body.x + b.body.w).toBeLessThan(b.image!.x)
    expect(a.body.w).toBeGreaterThan(b.body.w)
  })
  it('covers the panel with an upright picture and puts a wide one whole on a card', () => {
    const panel = { x: 8, y: 0, w: 5.33, h: 7.5 }
    expect(imageBox(panel, { w: 800, h: 1000 }).mode).toBe('cover')
    const c = imageBox(panel, { w: 1600, h: 800 })
    expect(c.mode).toBe('card')
    expect(c.box.w / c.box.h).toBeCloseTo(2, 5)
    expect(c.box.x).toBeGreaterThanOrEqual(panel.x)
    expect(c.box.x + c.box.w).toBeLessThanOrEqual(panel.x + panel.w + 1e-9)
    const tall = imageBox(panel, { w: 1000, h: 740 })
    expect(tall.box.h).toBeLessThanOrEqual(panel.h - 2.2 + 1e-9)
  })
  it('splits a stats point into its number and its label', () => {
    expect(statParts('৭১%: গ্যাস থেকে বিদ্যুৎ')).toEqual({ big: '৭১%', label: 'গ্যাস থেকে বিদ্যুৎ' })
    expect(statParts('1971 — independence')).toEqual({ big: '1971', label: 'independence' })
    expect(statParts('৫৬ হাজার বর্গমাইল')).toEqual({ big: '৫৬', label: 'হাজার বর্গমাইল' })
    expect(statParts('শুধু লেখা')).toEqual({ big: '', label: 'শুধু লেখা' })
    expect(statJoin('৭১%', ' বিদ্যুৎ ')).toBe('৭১%: বিদ্যুৎ')
    expect(statJoin('', 'লেখা')).toBe('লেখা')
    expect(statGrid(4, true)).toEqual({ cols: 2, rows: 2 })
    expect(statGrid(4, false)).toEqual({ cols: 4, rows: 1 })
    expect(stepCards(5, false)).toBe(true)
    expect(stepCards(5, true)).toBe(false)
  })
  it('sizes preview text in the same units as the slide', () => {
    expect(cq(SLIDE_W)).toBe('100.000cqw')
    expect(pt(72)).toBe(cq(1))
  })
})
