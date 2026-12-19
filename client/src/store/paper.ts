// The question paper being built: header, settings, chosen questions and per-element edits.
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Question } from '../../../shared/types.ts'
import { liftSvg } from '../lib/figure.ts'

export const BN_FONTS = ['SutonnyMJ', 'Kalpurush', 'SolaimanLipi', 'Nikosh', 'Noto Serif Bengali', 'Hind Siliguri'] as const
export const EN_FONTS = ['Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Garamond'] as const
export type BnFont = (typeof BN_FONTS)[number]
export type EnFont = (typeof EN_FONTS)[number]

export type Layout = 'board' | 'school'

export interface PaperHeader {
  institution: string
  address: string
  examName: string
  className: string
  subject: string
  subjectCode: string
  setCode: string
  time: string
  fullMarks: string
  instructions: string
  logo: string // data URL
}

export interface PaperSettings {
  layout: Layout
  numerals: 'bn' | 'en'
  /** set while drawing an English paper (never stored): English labels, numbers and letters */
  en?: boolean
  showMarks: boolean
  mcqColumns: 1 | 2
  includeAnswerKey: boolean
  groupByType: boolean
  fontSize: number
  bnFont: BnFont
  enFont: EnFont
  /** mixed Bangla-English math style for the whole paper; null = follow subject setting */
  mixed: boolean | null
  /** "answer any N" per section key (e.g. cq: 5 of 8); missing or 0 = answer all */
  answerAny: Record<string, number>
  /** OMR sheet ink: red like the board's sheet (default) or black for photocopies */
  omrColor?: 'red' | 'black'
}

/** Per-element overrides made in the editor: text, font, size, bold… keyed by element id. */
export interface ElementStyle {
  bn?: BnFont; en?: EnFont; size?: number; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'
  /** moved by the teacher, in mm from where the element would sit */
  dx?: number; dy?: number
  /** size of a picture (logo, figure); 1 = normal */
  scale?: number
}

export interface PaperState {
  id: string
  title: string
  header: PaperHeader
  settings: PaperSettings
  questions: Question[]
  /** text overrides keyed by element id (Unicode source) */
  texts: Record<string, string>
  styles: Record<string, ElementStyle>
  set: (patch: Partial<Omit<PaperState, 'set' | 'setHeader' | 'setSettings'>>) => void
  setHeader: (patch: Partial<PaperHeader>) => void
  setSettings: (patch: Partial<PaperSettings>) => void
}

export const DEFAULT_HEADER: PaperHeader = {
  institution: '', address: '', examName: '', className: '', subject: '', subjectCode: '', setCode: '',
  time: '', fullMarks: '', instructions: '', logo: '',
}
export const DEFAULT_SETTINGS: PaperSettings = {
  layout: 'board', numerals: 'bn', showMarks: true, mcqColumns: 2, includeAnswerKey: false, groupByType: true,
  fontSize: 14, bnFont: 'SutonnyMJ', enFont: 'Times New Roman', mixed: null, answerAny: {},
}

export const newPaperId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/** What the paper page shows and exports: the questions, or only the answer key. Not saved. */
export type PaperMode = 'paper' | 'answers' | 'omr'
export const usePaperView = create<{ mode: PaperMode }>(() => ({ mode: 'paper' }))

export const usePaper = create<PaperState>()(persist((set) => ({
  id: newPaperId(),
  title: '',
  header: DEFAULT_HEADER,
  settings: DEFAULT_SETTINGS,
  questions: [],
  texts: {},
  styles: {},
  // questions from any source (AI, bank, a saved paper) never show drawing code as text
  set: (patch) => set(patch.questions ? { ...patch, questions: patch.questions.map(liftSvg) } : patch),
  setHeader: (patch) => set((s) => ({ header: { ...s.header, ...patch } })),
  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
}), {
  name: 'questionlens-paper', version: 1,
  // a paper kept in the browser from before this fix gets the same clean-up when it opens
  merge: (saved, current) => {
    const s = (saved ?? {}) as Partial<PaperState>
    return { ...current, ...s, ...(s.questions ? { questions: s.questions.map(liftSvg) } : {}) }
  },
}))

/** Adds the questions that are not on the paper yet; returns how many were added. */
export function addToPaper(qs: Question[]): number {
  const have = new Set(usePaper.getState().questions.map((q) => q.id))
  const add = qs.filter((q) => !have.has(q.id))
  usePaper.setState((s) => ({ questions: [...s.questions, ...add] }))
  return add.length
}
