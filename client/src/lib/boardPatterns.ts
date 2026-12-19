// Ready-made paper patterns (Bangladesh, class 1–12). The numbers follow the latest published
// structure as far as it is known (SSC 2026: MCQ 30 + written 70; with practical: theory 75).
// How many questions are *given* (out of which students answer N) varies by board and subject,
// so every pattern is a starting point: the teacher can change every row.
import type { QType } from '../../../shared/types.ts'
import { STYLE_BY_ID } from '../../../shared/qstyles.ts'

export interface PatternRow {
  type: QType
  /** questions printed on the paper */
  given: number
  /** students answer this many (0 or = given: all) */
  answer: number
  /** marks for each question */
  marks: number
  /** a named item (shared/qstyles.ts), e.g. 'cloze_clue' on English papers; type is then its base */
  style?: string
}
export interface Pattern { id: string; group: string; name: string; time: string; rows: PatternRow[]; note?: string; /** the subject it is for */ subject?: string }

const r = (type: QType, given: number, answer: number, marks: number): PatternRow => ({ type, given, answer, marks })
/** one English item worth `marks` (the whole passage or task) */
const e = (style: string, marks: number): PatternRow => ({ type: STYLE_BY_ID.get(style)!.base, style, given: 1, answer: 1, marks })

export const PATTERNS: Pattern[] = [
  { id: 'p12', group: 'প্রাথমিক', name: '১ম–২য় শ্রেণি (৫০ নম্বর)', time: '১ ঘণ্টা ৩০ মিনিট',
    rows: [r('fill', 10, 10, 1), r('tf', 10, 10, 1), r('mcq', 10, 10, 1), r('short', 10, 10, 2)] },
  { id: 'p35', group: 'প্রাথমিক', name: '৩য়–৫ম শ্রেণি (১০০ নম্বর)', time: '২ ঘণ্টা ৩০ মিনিট',
    rows: [r('mcq', 20, 20, 1), r('fill', 10, 10, 1), r('tf', 10, 10, 1), r('short', 12, 10, 2), r('broad', 10, 8, 5)] },
  { id: 'm68', group: 'মাধ্যমিক', name: '৬ষ্ঠ–৮ম শ্রেণি (১০০ নম্বর)', time: '৩ ঘণ্টা',
    rows: [r('mcq', 30, 30, 1), r('short', 12, 10, 2), r('cq', 7, 5, 10)] },
  { id: 'ssc', group: 'এসএসসি / ৯ম–১০ম', name: 'ব্যবহারিক ছাড়া বিষয় (১০০)', time: '৩ ঘণ্টা',
    note: 'বহুনির্বাচনি ৩০ + সংক্ষিপ্ত ২০ (১০টির উত্তর) + সৃজনশীল ৫০ (৫টির উত্তর)',
    rows: [r('mcq', 30, 30, 1), r('short', 12, 10, 2), r('cq', 8, 5, 10)] },
  { id: 'sscp', group: 'এসএসসি / ৯ম–১০ম', name: 'ব্যবহারিকসহ বিষয় — তত্ত্বীয় (৭৫)', time: '২ ঘণ্টা ৩০ মিনিট',
    note: 'বহুনির্বাচনি ২৫ + সংক্ষিপ্ত ১০ (৫টির উত্তর) + সৃজনশীল ৪০ (৪টির উত্তর); ব্যবহারিক ২৫ আলাদা',
    rows: [r('mcq', 25, 25, 1), r('short', 7, 5, 2), r('cq', 6, 4, 10)] },
  { id: 'sscm', group: 'এসএসসি / ৯ম–১০ম', name: 'গণিত (১০০)', time: '৩ ঘণ্টা',
    note: 'বহুনির্বাচনি ৩০ + সৃজনশীল ৭০ (১১টি থেকে ৭টির উত্তর; প্রতিটিতে ২+৪+৪)',
    rows: [r('mcq', 30, 30, 1), r('cq', 11, 7, 10)] },
  { id: 'hsc', group: 'এইচএসসি / একাদশ–দ্বাদশ', name: 'ব্যবহারিক ছাড়া বিষয় (১০০)', time: '৩ ঘণ্টা',
    rows: [r('mcq', 30, 30, 1), r('cq', 11, 7, 10)] },
  { id: 'hscp', group: 'এইচএসসি / একাদশ–দ্বাদশ', name: 'ব্যবহারিকসহ বিষয় — তত্ত্বীয় (৭৫)', time: '২ ঘণ্টা ৩০ মিনিট',
    rows: [r('mcq', 25, 25, 1), r('cq', 8, 5, 10)] },
  // English: the boards' published marks distribution (Jessore Board syllabus, SSC/HSC 2023)
  { id: 'ssc_en1', group: 'English (SSC / HSC)', name: 'SSC English 1st Paper (100)', time: '3 hours', subject: 'English 1st Paper',
    note: 'Reading 50 + Writing 50 (বোর্ডের ২০২৩ মানবণ্টন)',
    rows: [e('seen_mcq', 10), e('seen_qa', 12), e('gap_seen', 5), e('match_en', 7), e('flow_chart', 6), e('summary_en', 10),
      e('paragraph_qa', 14), e('story_en', 12), e('email', 12), e('dialogue_en', 12)] },
  { id: 'ssc_en2', group: 'English (SSC / HSC)', name: 'SSC English 2nd Paper (100)', time: '3 hours', subject: 'English 2nd Paper',
    note: 'Grammar 60 + Composition 40 (বোর্ডের ২০২৩ মানবণ্টন)',
    rows: [e('articles', 5), e('cloze', 5), e('substitution', 6), e('verbs', 10), e('transformation', 10), e('completing', 5),
      e('suffix_prefix', 7), e('tag', 7), e('punctuation', 5), e('cv', 15), e('letter_en', 10), e('paragraph_en', 15)] },
  { id: 'hsc_en1', group: 'English (SSC / HSC)', name: 'HSC English 1st Paper (100)', time: '3 hours', subject: 'English 1st Paper',
    note: 'Reading 60 + Guided writing 40 (বোর্ডের ২০২৩ মানবণ্টন)',
    rows: [e('seen_mcq', 5), e('seen_qa', 15), e('flow_chart', 5), e('summary_en', 10), e('cloze_clue', 5), e('cloze', 10), e('rearrange', 10),
      e('graph', 15), e('story_en', 15), e('letter_informal', 10)] },
  { id: 'hsc_en2', group: 'English (SSC / HSC)', name: 'HSC English 2nd Paper (100)', time: '3 hours', subject: 'English 2nd Paper',
    note: 'Grammar 60 + Composition 40 (বোর্ডের ২০২৩ মানবণ্টন)',
    rows: [e('prepositions', 5), e('special_uses', 5), e('completing', 10), e('verbs', 7), e('narration', 7), e('modifiers', 5), e('connectors', 7),
      e('synonyms', 7), e('punctuation', 7), e('letter_en', 10), { ...e('paragraph_en', 15), given: 2, answer: 2 }] },
  { id: 'ct', group: 'অন্যান্য', name: 'ক্লাস টেস্ট (২৫)', time: '৪০ মিনিট',
    rows: [r('mcq', 10, 10, 1), r('short', 5, 5, 1), r('cq', 2, 1, 10)] },
]

/** Full marks: only the questions a student must answer count. */
export const patternMarks = (rows: PatternRow[]) =>
  rows.reduce((s, x) => s + (x.answer > 0 && x.answer < x.given ? x.answer : x.given) * x.marks, 0)

/** Work is sent to the AI in small parts so each call stays quick and reliable. */
export const CHUNK: Record<QType, number> = { mcq: 15, cq: 4, short: 12, broad: 6, fill: 15, tf: 15 }

/** Split a count into parts of at most `size`, and each part into easy / medium / hard (about 3 : 5 : 2). */
export function chunks(total: number, size: number): { easy: number; medium: number; hard: number }[] {
  const out: { easy: number; medium: number; hard: number }[] = []
  for (let left = total; left > 0; left -= size) {
    const n = Math.min(size, left)
    const easy = Math.round(n * 0.3), hard = Math.round(n * 0.2)
    out.push({ easy, medium: n - easy - hard, hard })
  }
  return out
}
