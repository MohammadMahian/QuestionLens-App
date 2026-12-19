// Turns the paper state into sections, numbers and labels.
// Used by both the on-screen A4 preview and the Word export so they always match.
import { Q_TYPES, type Question, type QType } from '../../../shared/types.ts'
import type { PaperHeader, PaperSettings } from '../store/paper.ts'
import { SECTION_TITLE } from './labels.ts'
import { STYLE_BY_ID } from '../../../shared/qstyles.ts'
import { numerals } from './util.ts'
import { isMixedSubject } from '../store/auth.ts'

export const LETTERS_BN = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ', 'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন']
export const LETTERS_EN = 'abcdefghijklmnopqrst'.split('')
export const letters = (s: { en?: boolean }) => (s.en ? LETTERS_EN : LETTERS_BN)

/** An English paper (English 1st / 2nd paper) is printed in English: labels, numbers, letters. */
export const isEnglishPaper = (h: { subject: string }) => /english|ইংরেজি/i.test(h.subject)
export const paperSettings = (s: PaperSettings, h: { subject: string }): PaperSettings => (isEnglishPaper(h) ? { ...s, numerals: 'en', en: true } : s)

const LABELS = {
  time: ['সময়—', 'Time: '], full: ['পূর্ণমান—', 'Full marks: '], class: ['শ্রেণি: ', 'Class: '], subject: ['বিষয়: ', 'Subject: '],
  answers: ['উত্তরমালা', 'Answers'], set: ['সেট: ', 'Set: '], subjectCode: ['বিষয় কোড: ', 'Subject code: '],
} as const
/** a printed label in the paper's language */
export const plabel = (s: { en?: boolean }, k: keyof typeof LABELS) => LABELS[k][s.en ? 1 : 0]

export interface Section {
  key: string
  type: QType | 'all'
  /** default title (the user may override it with texts[`sec:${key}`]) */
  title: string
  questions: Question[]
  /** number of the first question in this section */
  startNo: number
  /** "২ × ৫ = ১০" style marks summary, '' when marks differ */
  marksLine: string
  total: number
  /** the plain type title, without "answer any N" (used by the answer key) */
  name: string
  /** "answer any N": how many to answer, when fewer than all */
  anyOf?: number
}

export function buildSections(qs: Question[], s: PaperSettings): Section[] {
  const n = (x: number) => numerals(x, s.numerals)
  // English papers are made of named items (Seen comprehension, Cloze test, …): one section per item,
  // in the order they first appear; other papers group by type
  const byStyle = s.en && qs.some((q) => q.style)
  const groups: { key: string; type: QType | 'all'; questions: Question[] }[] = !s.groupByType
    ? [{ key: 'all', type: 'all', questions: qs }]
    : byStyle
      ? [...new Set(qs.map((q) => q.style || q.type))].map((k) => { const g = qs.filter((q) => (q.style || q.type) === k); return { key: k, type: g[0].type, questions: g } })
      : Q_TYPES.map((t) => ({ key: t, type: t, questions: qs.filter((q) => q.type === t) })).filter((g) => g.questions.length)
  let no = 1
  return groups.map((g) => {
    const same = g.questions.length > 0 && g.questions.every((q) => q.marks === g.questions[0].marks)
    // "answer any N of M": the section is worth N questions (the highest marks, when they differ)
    const any = s.answerAny?.[g.key]
    const anyOf = any && any > 0 && any < g.questions.length ? any : undefined
    const counted = anyOf ? [...g.questions].sort((a, b) => (b.marks || 0) - (a.marks || 0)).slice(0, anyOf) : g.questions
    const total = counted.reduce((a, q) => a + (q.marks || 0), 0)
    const k = anyOf ?? g.questions.length
    const marksLine = same && k > 1 ? `${n(g.questions[0].marks)} × ${n(k)} = ${n(total)}` : total ? n(total) : ''
    const base = g.type === 'all' ? '' : s.en ? (STYLE_BY_ID.get(g.key)?.en ?? SECTION_TITLE[g.type][1]) : SECTION_TITLE[g.type][0]
    const title = anyOf ? (s.en ? `${base || 'Questions'} — answer any ${n(anyOf)}` : `${base || 'প্রশ্ন'} — যেকোনো ${n(anyOf)}টির উত্তর দাও`) : base
    const sec: Section = { ...g, title, name: base, startNo: no, marksLine, total, ...(anyOf ? { anyOf } : {}) }
    if (s.layout === 'board') no += g.questions.length
    return sec
  })
}

/** In the school layout short/fill/tf items are lettered (ক. খ. …); everything else is numbered. */
export const lettered = (s: PaperSettings, type: QType | 'all') => s.layout === 'school' && (type === 'short' || type === 'fill' || type === 'tf')

export function questionLabel(s: PaperSettings, sec: Section, i: number, q: Question): string {
  if (lettered(s, sec.type)) return `${letters(s)[i] ?? numerals(i + 1, s.numerals)}.`
  const no = numerals((s.layout === 'board' ? sec.startNo : 1) + i, s.numerals)
  return q.type === 'mcq' || s.en ? `${no}.` : `${no}।`
}

export function sectionLabel(s: PaperSettings, idx: number): string {
  return s.layout === 'school' ? `${numerals(idx + 1, s.numerals)}। ` : ''
}

export const totalMarks = (qs: Question[]) => qs.reduce((a, q) => a + (q.marks || 0), 0)
/** Full marks of the paper: "answer any N" sections count only N questions. */
export const paperTotal = (sections: Section[]) => sections.reduce((a, s) => a + s.total, 0)

export function isMixed(q: Question, s: PaperSettings, h: PaperHeader): boolean {
  if (q.mixed !== undefined) return q.mixed
  if (s.mixed !== null) return s.mixed
  return isMixedSubject(q.meta.subject || h.subject)
}

/** MCQ options short enough for 4 in a row. */
export const shortOptions = (q: Question) => q.items.length === 4 && q.items.every((i) => i.text.length <= 10)

export function answerText(q: Question, s: { en?: boolean } = {}): string {
  if (q.type === 'mcq') {
    const k = q.items.findIndex((i) => i.id === q.answer)
    return k >= 0 ? `${letters(s)[k]}. ${q.items[k].text}` : '—'
  }
  return q.answer || '—'
}
