import { describe, expect, it } from 'vitest'
import { richRuns, plainText, fromRuns, toEditHtml } from './rich.ts'

describe('rich text', () => {
  it('leaves plain text alone', () => {
    expect(richRuns('আলো কাকে বলে?')).toEqual([{ text: 'আলো কাকে বলে?', style: null }])
    expect(plainText('x² + 5x = 6')).toBe('x² + 5x = 6')
  })
  it('reads styled runs', () => {
    const s = 'আলো ⟦c=#e11d48;b⟧কাকে⟦/⟧ বলে?'
    expect(richRuns(s)).toEqual([
      { text: 'আলো ', style: null },
      { text: 'কাকে', style: { color: '#e11d48', bold: true } },
      { text: ' বলে?', style: null },
    ])
    expect(plainText(s)).toBe('আলো কাকে বলে?')
  })
  it('ignores bad colours and joins equal neighbours', () => {
    expect(richRuns('⟦c=red⟧a⟦/⟧')).toEqual([{ text: 'a', style: null }])
    expect(fromRuns([{ text: 'a', style: { bold: true } }, { text: 'b', style: { bold: true } }, { text: 'c', style: null }])).toBe('⟦b⟧ab⟦/⟧c')
    expect(fromRuns([{ text: 'a', style: {} }])).toBe('a')
  })
  it('round-trips through runs and makes safe editor HTML', () => {
    const s = 'এক ⟦h=#fef08a;u⟧দুই⟦/⟧\nতিন <b>'
    expect(fromRuns(richRuns(s))).toBe(s)
    expect(toEditHtml(s)).toBe('এক <span style="background-color:#fef08a;text-decoration:underline">দুই</span><br>তিন &lt;b&gt;')
  })
})
