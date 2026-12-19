import { describe, it, expect } from 'vitest'
import { mathify, segments, boardText } from './format.ts'
import { unicodeToBijoy, splitRuns } from './bijoy.ts'

describe('mixed (math) mode', () => {
  it('makes equation digits English', () => {
    expect(mathify('x² − ৫x + ৬ = ০ সমীকরণের মূলদ্বয় কোনটি?')).toBe('x² − 5x + 6 = 0 সমীকরণের মূলদ্বয় কোনটি?')
  })
  it('keeps digits glued to Bangla words', () => {
    expect(mathify('ধারাটির ১০ম পদ এবং প্রথম ২০টি পদ')).toBe('ধারাটির ১০ম পদ এবং প্রথম ২০টি পদ')
  })
  it('keeps question references Bangla', () => {
    expect(mathify('নিচের তথ্যের আলোকে ৫ ও ৬ নং প্রশ্নের উত্তর দাও')).toContain('৫ ও ৬ নং')
  })
})

describe('fractions', () => {
  it('finds simple and letter fractions', () => {
    const s = segments('x + 1/x = 3 এবং ৩/৪')
    expect(s.filter((x) => x.kind === 'frac')).toEqual([
      { kind: 'frac', num: '1', den: 'x' },
      { kind: 'frac', num: '৩', den: '৪' },
    ])
  })
  it('supports braces for long parts', () => {
    expect(segments('{x+1}/{x-1}')[0]).toEqual({ kind: 'frac', num: 'x+1', den: 'x-1' })
  })
  it('does not split words like km/h after a letter', () => {
    expect(segments('৬০ km/h').some((x) => x.kind === 'frac')).toBe(false)
  })
})

describe('Bijoy converter', () => {
  it.each([
    ['প্রশ্ন', 'cÖkœ'],
    ['উত্তর', 'DËi'],
    ['ক্ষেত্রফল', '‡¶Îdj'],
    ['স্ত্রী', '¯¿x'],
    ['কর্ম', 'Kg©'],
    ['সময়', 'mgq'],
    ['বিদ্যালয়', 'we`¨vjq'],
    ['শুভ', 'ïf'],
    ['রূপ', 'iƒc'],
    ['মৌলিক', '‡gŠwjK'],
    ['১২৩', '123'],
    ['কর।', 'Ki|'],
  ])('%s', (u, b) => { expect(unicodeToBijoy(u)).toBe(b) })

  it('splits Bangla and English runs', () => {
    expect(splitRuns('মান x + 1 কত?').map((r) => r.kind)).toEqual(['bn', 'en', 'bn'])
  })
})

describe('bnDigits (non-mixed)', () => {
  it('turns English digits in Bangla text into Bangla digits', () => {
    expect(boardText('১৪ ও 196 এর যোগফল 4', false)).toBe('১৪ ও ১৯৬ এর যোগফল ৪')
  })
  it('keeps chemical formulas and pure English text', () => {
    expect(boardText('পানির সংকেত H2O, মান 25', false)).toBe('পানির সংকেত H2O, মান ২৫')
    expect(boardText('Write 5 sentences.', false)).toBe('Write 5 sentences.')
  })
})

describe('ণ-ফলা in SutonnyMJ', () => {
  it('uses the ণ-ফলা glyph instead of a broken hasanta', () => {
    expect(unicodeToBijoy('তীক্ষ্ণ')).toBe('Zx¶è')
    expect(unicodeToBijoy('বিষণ্ণ')).toBe('welYè')
    expect(unicodeToBijoy('অপরাহ্ণ')).toBe('Acivnè')
    expect(unicodeToBijoy('দৈর্ঘ্য')).not.toContain('&')
  })
})
