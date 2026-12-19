import type { Difficulty, QType } from '../../../shared/types.ts'
import type { Lang } from '../store/ui.ts'
import { STYLE_BY_ID } from '../../../shared/qstyles.ts'

export const TYPE_LABEL: Record<QType, [string, string]> = {
  mcq: ['বহুনির্বাচনি', 'MCQ'],
  cq: ['সৃজনশীল', 'Creative (CQ)'],
  short: ['সংক্ষিপ্ত', 'Short'],
  broad: ['রচনামূলক', 'Broad'],
  fill: ['শূন্যস্থান পূরণ', 'Fill in the blank'],
  tf: ['সত্য/মিথ্যা', 'True/False'],
}
export const typeLabel = (t: QType, lang: Lang) => TYPE_LABEL[t][lang === 'bn' ? 0 : 1]
/** A question's own kind (e.g. "Cloze test with clues") when it has one, else its base type. */
export const qLabel = (q: { type: QType; style?: string }, lang: Lang) => { const st = q.style ? STYLE_BY_ID.get(q.style) : undefined; return st ? (lang === 'bn' ? st.bn : st.en) : typeLabel(q.type, lang) }

export const DIFF_LABEL: Record<Exclude<Difficulty, ''>, [string, string]> = {
  easy: ['সহজ', 'Easy'],
  medium: ['মধ্যম', 'Medium'],
  hard: ['কঠিন', 'Hard'],
}
export const diffLabel = (d: Difficulty, lang: Lang) => (d ? DIFF_LABEL[d][lang === 'bn' ? 0 : 1] : lang === 'bn' ? 'নির্ধারিত নয়' : 'Not set')
export const DIFF_COLOR = { easy: 'green', medium: 'amber', hard: 'red' } as const

/** Section titles used on board papers. */
export const SECTION_TITLE: Record<QType, [string, string]> = {
  mcq: ['বহুনির্বাচনি প্রশ্ন', 'Multiple choice questions'],
  cq: ['সৃজনশীল প্রশ্ন', 'Creative questions'],
  short: ['সংক্ষিপ্ত প্রশ্ন', 'Short questions'],
  broad: ['রচনামূলক প্রশ্ন', 'Broad questions'],
  fill: ['শূন্যস্থান পূরণ কর', 'Fill in the blanks'],
  tf: ['সত্য হলে ‘স’ এবং মিথ্যা হলে ‘মি’ লেখ', 'Write T for true and F for false'],
}
export const SECTION_LETTERS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ']
