import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import type { AiDoc } from '../../../shared/types.ts'
import { slidesPptx, assignmentDocx } from './docExport.ts'
import { THEMES, themeOf } from './docThemes.ts'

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
  it('has 8 themes', () => {
    expect(THEMES.length).toBe(8)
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
