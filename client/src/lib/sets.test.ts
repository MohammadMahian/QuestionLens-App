import { describe, it, expect } from 'vitest'
import type { Question } from '../../../shared/types.ts'
import { makeSet, optionsMovable, pickQuestions, rng } from './sets.ts'

const mk = (id: string, type: Question['type'], opts: string[] = [], extra: Partial<Question['meta']> = {}): Question => ({
  id, type, stem: `প্রশ্ন ${id}`, items: opts.map((text, k) => ({ id: `${id}-${k}`, text })), answer: opts.length ? `${id}-1` : '',
  marks: 1, meta: { className: '৬ষ্ঠ', subject: 'গণিত', chapter: '১', difficulty: 'easy', tags: [], ...extra }, createdAt: 0, updatedAt: 0,
})

describe('makeSet', () => {
  const qs = [mk('a', 'mcq', ['১', '২', '৩', '৪']), mk('c', 'cq'), mk('b', 'mcq', ['ক', 'খ', 'গ', 'ঘ']), mk('d', 'mcq', ['w', 'x', 'y', 'z'])]
  it('moves MCQs only among MCQ places and keeps the right answer with its option', () => {
    const set = makeSet(qs, 7)
    expect(set[1].id).toBe('c')
    expect(set.map((q) => q.id).sort()).toEqual(['a', 'b', 'c', 'd'])
    for (const q of set.filter((x) => x.type === 'mcq')) {
      const orig = qs.find((x) => x.id === q.id)!
      expect(q.items.find((i) => i.id === q.answer)!.text).toBe(orig.items.find((i) => i.id === orig.answer)!.text)
    }
  })
  it('gives the same set for the same seed', () => {
    expect(makeSet(qs, 3)).toEqual(makeSet(qs, 3))
  })
  it('keeps option order when an option points at others', () => {
    const q = mk('e', 'mcq', ['ক', 'খ', 'ক ও খ', 'উপরের সবগুলো'])
    expect(optionsMovable(q)).toBe(false)
    expect(makeSet([q], 5)[0].items).toEqual(q.items)
    expect(optionsMovable(mk('f', 'mcq', ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii']))).toBe(false)
    expect(optionsMovable(mk('g', 'mcq', ['আলো', 'তাপ', 'শব্দ', 'চাপ']))).toBe(true)
  })
})

describe('pickQuestions', () => {
  const bank = [mk('1', 'mcq'), mk('2', 'mcq', [], { difficulty: 'hard' }), mk('3', 'cq'), mk('4', 'mcq', [], { subject: 'বাংলা' })]
  it('follows type, difficulty and subject, and reports what is missing', () => {
    const r = pickQuestions(bank, { className: '', subject: 'গণিত', chapters: [] }, [{ type: 'mcq', count: 3, difficulty: 'any' }, { type: 'cq', count: 1, difficulty: 'any' }], new Set(), rng(1))
    expect(r.picked.map((q) => q.id).sort()).toEqual(['1', '2', '3'])
    expect(r.short).toEqual([{ rule: { type: 'mcq', count: 3, difficulty: 'any' }, missing: 1 }])
  })
  it('skips questions already on the paper', () => {
    const r = pickQuestions(bank, { className: '', subject: '', chapters: [] }, [{ type: 'mcq', count: 5, difficulty: 'easy' }], new Set(['1']), rng(2))
    expect(r.picked.map((q) => q.id)).toEqual(['4'])
  })
})
