// Exam sets (ক/খ/গ/ঘ) and picking a paper from the bank. Pure functions, so they can be tested.
import type { Difficulty, Question, QType } from '../../../shared/types.ts'

export const SET_NAMES = ['ক', 'খ', 'গ', 'ঘ'] as const

/** A small seeded random generator: the same seed gives the same set every time. */
export function rng(seed: number) {
  let x = seed >>> 0 || 1
  return () => {
    x ^= x << 13; x >>>= 0
    x ^= x >> 17
    x ^= x << 5; x >>>= 0
    return x / 4294967296
  }
}

export function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Options that point at other options ("ক ও খ", "উপরের সবগুলো", "কোনোটিই নয়") or at the
 *  stem's statements ("i ও ii", "ii ও iii" — board order) must keep their order. */
export function optionsMovable(q: Question): boolean {
  return !q.items.some((i) => /সব|কোনোটি|উপরের|^\s*[কখগঘ]\s*(ও|,)|^\s*(i|ii|iii|iv)\s*(ও|,|and|$)/i.test(i.text))
}

/**
 * One set of the paper: MCQs change places among themselves (other questions stay where they are),
 * and the options of each MCQ change order. The correct answer follows its option, because it is
 * stored by the option's id, not by its letter.
 */
export function makeSet(questions: Question[], seed: number, shuffleOptions = true): Question[] {
  const rand = rng(seed)
  const mcqAt = questions.map((q, i) => (q.type === 'mcq' ? i : -1)).filter((i) => i >= 0)
  const mixed = shuffle(mcqAt.map((i) => questions[i]), rand)
  const out = [...questions]
  mcqAt.forEach((pos, k) => {
    const q = mixed[k]
    out[pos] = shuffleOptions && optionsMovable(q) ? { ...q, items: shuffle(q.items, rand) } : q
  })
  return out
}

export interface PickRule { type: QType; count: number; difficulty: Difficulty | 'any' }
export interface PickFilter { className: string; subject: string; chapters: string[] }

/** Questions that match the class, subject and chapters (empty = any). */
export function matches(q: Question, f: PickFilter): boolean {
  return (!f.className || q.meta.className === f.className) && (!f.subject || q.meta.subject === f.subject) &&
    (!f.chapters.length || f.chapters.includes(q.meta.chapter))
}

/**
 * Picks questions for a paper by rule (type, how many, difficulty). Skips questions already used
 * and the same stem twice. Returns what it found and how many each rule was short.
 */
export function pickQuestions(bank: Question[], f: PickFilter, rules: PickRule[], skipIds: Set<string>, rand: () => number) {
  const seen = new Set<string>()
  const key = (q: Question) => q.type + '|' + q.stem.replace(/\s+/g, ' ').trim()
  const pool = shuffle(bank.filter((q) => matches(q, f) && !skipIds.has(q.id)), rand).filter((q) => {
    if (seen.has(key(q))) return false
    seen.add(key(q))
    return true
  })
  const used = new Set<string>()
  const picked: Question[] = []
  const short: { rule: PickRule; missing: number }[] = []
  for (const r of rules) {
    if (r.count <= 0) continue
    const got = pool.filter((q) => !used.has(q.id) && q.type === r.type && (r.difficulty === 'any' || q.meta.difficulty === r.difficulty)).slice(0, r.count)
    got.forEach((q) => used.add(q.id))
    picked.push(...got)
    if (got.length < r.count) short.push({ rule: r, missing: r.count - got.length })
  }
  return { picked, short }
}
