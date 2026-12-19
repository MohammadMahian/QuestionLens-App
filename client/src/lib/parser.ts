// Rule-based parser: raw OCR text -> questions. No AI.
import { DEFAULT_MARKS, type Question, type QItem, type QType } from '../../../shared/types.ts'
import { uid } from './util.ts'

const BN = '০১২৩৪৫৬৭৮৯'
export const toEnDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)))
const num = (s: string) => Number(toEnDigits(s))

// ---------- 1. normalize ----------
export function normalizeText(raw: string): string {
  let t = raw.replace(/\r\n?/g, '\n').replace(/[​‌﻿]/g, '').normalize('NFC')
  t = t.replace(/([ঀ-৿])\s*\|/g, '$1।') // | after Bangla letter -> dari
  t = t.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'")
  t = t.replace(/（/g, '(').replace(/）/g, ')').replace(/［/g, '[').replace(/］/g, ']').replace(/：/g, ':')
  t = t.split('\n').map((line) => {
    // wide gaps -> blank, except on option lines (they use gaps between options)
    if (!OPTION_START.test(line.trim()) && !/\s{5,}[(]?[কখগঘa-d][).।]/.test(line)) line = line.replace(/(\S) {5,}(\S)/g, '$1 ______ $2')
    return line.replace(/[ \t]+/g, ' ').trim()
  }).join('\n')
  return t.replace(/\n{3,}/g, '\n\n').trim()
}

// ---------- 2. numbered blocks ----------
const D = '[০-৯0-9]{1,3}'
const Q_START = new RegExp(
  `^(?:(?:প্রশ্ন|প্রঃ|Question|Ques|Q)\\s*(?:no\\.?|নং|নম্বর)?\\s*[-:.]?\\s*(${D})(?![০-৯0-9])\\s*[.।:)]?|(${D})\\s*[.।)](?![০-৯0-9])|(${D})\\s*[।]|\\(\\s*(${D})\\s*\\))\\s*`,
  'i',
)

export interface Block { number: number | null; text: string }

export function splitBlocks(text: string): { lead: string; blocks: Block[] } {
  const lines = text.split('\n')
  const blocks: Block[] = []
  const lead: string[] = []
  let expected: number | null = null
  for (const line of lines) {
    const m = Q_START.exec(line)
    const n = m ? num(m[1] ?? m[2] ?? m[3] ?? m[4]) : NaN
    // Accept a number if it is the next expected one, or 1 at the start, or a small jump (OCR may skip one).
    const ok = m && n > 0 && (expected === null ? true : n === expected || (n > expected && n <= expected + 2))
    if (ok) {
      blocks.push({ number: n, text: line.slice(m![0].length) })
      expected = n + 1
    } else if (blocks.length) blocks[blocks.length - 1].text += '\n' + line
    else lead.push(line)
  }
  return { lead: lead.join('\n').trim(), blocks: blocks.map((b) => ({ ...b, text: b.text.trim() })) }
}

// ---------- 3. option / part markers ----------
const BN_MARKS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ']
const EN_MARKS = ['a', 'b', 'c', 'd', 'e']
const ROMAN = ['i', 'ii', 'iii', 'iv']
const OPTION_START = /^\(?\s*([কখগঘঙ]|[a-eA-E])\s*[).।:]/
// a marker: (ক) ক) ক. ক। (a) a) a.  — must be at line start or after whitespace
const MARKER = /(^|\s)\(?\s*([কখগঘঙ]|[a-e])\s*(\)|\.(?!\d)|।|:)\s*/g

interface Found { idx: number; end: number; letter: number }

function findChain(text: string): Found[] {
  const found: { idx: number; end: number; set: 'bn' | 'en'; letter: number }[] = []
  for (const m of text.matchAll(MARKER)) {
    const ch = m[2]
    const bn = BN_MARKS.indexOf(ch)
    const en = EN_MARKS.indexOf(ch)
    // English "a." inside words is common; only accept English markers with brackets or at line start.
    if (en >= 0 && m[3] === '.' && m[1] !== '' && !/\n$/.test(text.slice(0, m.index! + m[1].length))) {
      if (!/\(/.test(m[0])) continue
    }
    found.push({ idx: m.index! + m[1].length, end: m.index! + m[0].length, set: bn >= 0 ? 'bn' : 'en', letter: bn >= 0 ? bn : en })
  }
  // longest chain in order (0,1,2,3...) within one marker set
  let best: Found[] = []
  for (const set of ['bn', 'en'] as const) {
    const list = found.filter((f) => f.set === set)
    for (let s = 0; s < list.length; s++) {
      if (list[s].letter !== 0) continue
      const chain = [list[s]]
      for (let j = s + 1; j < list.length; j++) if (list[j].letter === chain.length) chain.push(list[j])
      if (chain.length > best.length) best = chain
    }
  }
  return best.length >= 2 ? best : []
}

// ---------- 4. marks ----------
const MARK_TAIL = /\s*(?:\[\s*([০-৯0-9]{1,2})\s*(?:নম্বর|marks?)?\s*\]|\(\s*([০-৯0-9]{1,2})\s*(?:নম্বর|marks?)\s*\))\s*$/i
function takeMarks(s: string, allowBare: boolean): { text: string; marks?: number } {
  const m = MARK_TAIL.exec(s)
  if (m) return { text: s.slice(0, m.index).trim(), marks: num(m[1] ?? m[2]) }
  if (allowBare) {
    const b = /\s([০-৯0-9]{1,2})\s*$/.exec(s)
    if (b && num(b[1]) <= 10 && !/[=+\-×÷]\s*[০-৯0-9]{1,2}\s*$/.test(s)) return { text: s.slice(0, b.index).trim(), marks: num(b[1]) }
  }
  return { text: s.trim() }
}

// ---------- 5. answers ----------
const ANSWER = /(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তর|উঃ|উ:|Ans(?:wer)?|Correct\s*answer)\s*[:：.\-]?\s*(.+)\s*$/i

// ---------- 6. type ----------
const STIMULUS = /উদ্দীপক|অনুচ্ছেদ|নিচের.{0,40}পড়|নিচের\s*চিত্র|passage|stimulus|read the following/i
const BROAD_KW = /ব্যাখ্যা\s*কর|বর্ণনা\s*কর|আলোচনা\s*কর|বিশ্লেষণ\s*কর|মূল্যায়ন\s*কর|explain|describe|discuss|elaborate/i
const TF_KW = /সত্য\s*\/?\s*মিথ্যা|সত্য\s*না\s*মিথ্যা|true\s*\/?\s*(or\s*)?false|\(স\/মি\)/i
const BLANK = /_{3,}|\.{4,}|-{4,}|…{2,}/

function detectType(stem: string, items: QItem[]): QType {
  const marks = items.map((i) => i.marks).filter((m): m is number => m !== undefined)
  // CQ parts carry rising marks (1-2-3-4, 2-4-4) under a statement; MCQ options that merely end
  // in a number ("১, ৬") sit under a question that ends with "?" and have no such order.
  const risingMarks = marks.length >= 3 && marks.every((m, k) => k === 0 || m >= marks[k - 1])
  const asksQuestion = /[?？]\s*$/.test(stem.trim())
  if (items.length >= 2 && (STIMULUS.test(stem) || (items.length >= 3 && items.length <= 4 && risingMarks && !asksQuestion))) return 'cq'
  if (items.length >= 3 && items.length <= 5 && items.every((i) => i.text.length <= 120)) return 'mcq'
  if (TF_KW.test(stem)) return 'tf'
  if (BLANK.test(stem)) return 'fill'
  if (BROAD_KW.test(stem) || stem.length > 220) return 'broad'
  return 'short'
}

// OCR fixes for markers: "(ক" ")ক" "ক:" variants and digit look-alikes
function fixOcr(t: string): string {
  return t
    .replace(/(^|\s)([কখগঘ])ে\)/g, '$1($2)')            // "(খ)" read as "খে)": the bracket became an e-kar
    .replace(/\(\s*([কখগঘ])\s*(?=\s)/g, '($1)')          // missing closing bracket
    .replace(/(^|\s)([কখগঘ])\s*[|l]\s/g, '$1$2। ')        // | or l read for dari
    .replace(/(\d)\s*[|]\s/g, '$1। ')
}

export function parseBlock(raw: string, source?: string): Question {
  let text = fixOcr(raw)
  let answer = ''
  const am = ANSWER.exec(text)
  if (am) { answer = am[1].trim(); text = text.slice(0, am.index).trim() }

  // ROMAN statements (i. ii. iii.) stay in the stem for multi-completion MCQ
  const chain = findChain(text)
  const stemRaw = chain.length ? text.slice(0, chain[0].idx) : text
  const items: QItem[] = chain.map((c, k) => {
    const part = text.slice(c.end, k + 1 < chain.length ? chain[k + 1].idx : undefined).replace(/\s*\n\s*/g, ' ').trim()
    const { text: t, marks } = takeMarks(part, true)
    return { id: uid(), text: t, ...(marks !== undefined ? { marks } : {}) }
  })
  const { text: stem, marks: stemMarks } = takeMarks(stemRaw.trim(), false)
  let type = detectType(stem, items)
  // MCQ options never carry marks; a bare trailing number was part of the option text
  if (type === 'mcq') {
    chain.forEach((c, k) => {
      items[k].text = text.slice(c.end, k + 1 < chain.length ? chain[k + 1].idx : undefined).replace(/\s*\n\s*/g, ' ').trim()
      delete items[k].marks
    })
  }
  if (type !== 'mcq' && type !== 'cq' && items.length) {
    // options on a non-MCQ: keep them in the stem text
    type = detectType(text, [])
    return makeQ(type, text.replace(/\s*\n\s*/g, '\n').trim(), [], answer, stemMarks, source)
  }
  if (type === 'mcq' && answer) {
    const letter = answer.replace(/[()\s.।]/g, '').slice(0, 1)
    const idx = BN_MARKS.indexOf(letter) >= 0 ? BN_MARKS.indexOf(letter) : EN_MARKS.indexOf(letter.toLowerCase())
    if (idx >= 0 && items[idx]) answer = items[idx].id
    else {
      const byText = items.find((i) => i.text && answer.includes(i.text))
      answer = byText ? byText.id : ''
    }
  }
  return makeQ(type, stem, items, answer, stemMarks, source)
}

function makeQ(type: QType, stem: string, items: QItem[], answer: string, marks: number | undefined, source?: string): Question {
  const now = Date.now()
  const partSum = items.reduce((s, i) => s + (i.marks ?? 0), 0)
  return {
    id: uid(), type, stem, items, answer,
    marks: type === 'cq' && partSum ? partSum : marks ?? DEFAULT_MARKS[type],
    meta: { className: '', subject: '', chapter: '', difficulty: '', tags: [] },
    source, createdAt: now, updatedAt: now,
  }
}

export interface ParseResult { questions: Question[]; leftover: string }

/** Parse the text of several pages; an un-numbered block at the top of a page joins the previous page's last question. */
export function parseText(pages: string | string[], source?: string): ParseResult {
  const list = Array.isArray(pages) ? pages : [pages]
  const rawBlocks: string[] = []
  const leftovers: string[] = []
  list.forEach((page) => {
    const { lead, blocks } = splitBlocks(normalizeText(page))
    if (lead) {
      // a continuation fragment: no header-ish words, and there is a previous question
      const looksHeader = /পরীক্ষা|সময়|পূর্ণমান|বিষয়|শ্রেণি|বোর্ড|time|marks|class|subject|examination/i.test(lead)
      if (rawBlocks.length && !looksHeader) rawBlocks[rawBlocks.length - 1] += '\n' + lead
      else leftovers.push(lead)
    }
    rawBlocks.push(...blocks.map((b) => b.text))
  })
  const questions = rawBlocks.filter((b) => b.trim()).map((b) => parseBlock(b, source))
  return { questions, leftover: leftovers.join('\n\n') }
}

/** Plain text that parseText can read back (used to fill the "read text" panel from AI results). */
export function questionsToText(qs: Question[]): string {
  return qs.map((q, n) => {
    const lines = [`${n + 1}. ${q.stem}`]
    const marks = q.type === 'cq'
    q.items.forEach((it, k) => lines.push(`(${BN_MARKS[k] ?? ROMAN[k]}) ${it.text}${marks && it.marks ? ` [${it.marks}]` : ''}`))
    if (q.type === 'mcq' && q.answer) {
      const k = q.items.findIndex((i) => i.id === q.answer)
      if (k >= 0) lines.push(`উত্তর: ${BN_MARKS[k]}`)
    } else if (q.answer) lines.push(`উত্তর: ${q.answer}`)
    return lines.join('\n')
  }).join('\n\n')
}
