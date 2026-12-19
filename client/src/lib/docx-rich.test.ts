import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'

describe('Word export keeps word formatting', () => {
  it('writes colour, highlight, bold and underline runs', async () => {
    const g = globalThis as Record<string, unknown>
    g.location ??= { pathname: '/', hash: '', search: '', origin: 'http://localhost' }
    g.window ??= Object.assign(g, { addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true, matchMedia: () => ({ matches: false, addEventListener: () => {} }) })
    g.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    const { exportDocx } = await import('./docx.ts')
    const { usePaper } = await import('../store/paper.ts')
    const st = usePaper.getState()
    const q = { id: 'r1', type: 'short', stem: 'আলো ⟦c=#e11d48;b⟧কাকে⟦/⟧ ⟦h=#fef08a;u⟧বলে⟦/⟧?', items: [], answer: '', meta: { className: '', subject: '', chapter: '', difficulty: 'easy' } }
    const blob = await exportDocx({ ...st, questions: [q as never], settings: { ...st.settings, bnFont: 'Kalpurush' } })
    const xml = strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml'])
    expect(xml).toContain('w:val="E11D48"')
    expect(xml).toContain('w:fill="FEF08A"')
    expect(xml).toMatch(/<w:u w:val="single"\/>/)
    expect(xml).not.toContain('⟦')
  })
})
