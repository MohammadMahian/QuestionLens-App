import { describe, it, expect, vi } from 'vitest'
vi.hoisted(() => { (globalThis as { location?: unknown }).location ??= { pathname: '/' } })
import { cleanAiText, aiToQuestions, shouldResend, SEND_TIMES, withJob } from './ai.ts'
import { ApiError } from './api.ts'

describe('cleanAiText', () => {
  it('turns ^ powers into superscripts', () => {
    expect(cleanAiText('a^2 + 2ab + b^2')).toBe('a² + 2ab + b²')
    expect(cleanAiText('x^(n+1)')).toBe('xⁿ⁺¹')
    expect(cleanAiText('x^y')).toBe('x^y')
  })
  it('turns sqrt into √', () => {
    expect(cleanAiText('tan A = 1/sqrt(3)')).toBe('tan A = 1/√3')
    expect(cleanAiText('sqrt(x + 1)')).toBe('√(x + 1)')
  })
  it('strips leading labels only when asked', () => {
    expect(cleanAiText('ক. পরাগায়ন কাকে বলে?', true)).toBe('পরাগায়ন কাকে বলে?')
    expect(cleanAiText('(খ) গর্ভমুণ্ড', true)).toBe('গর্ভমুণ্ড')
    expect(cleanAiText('ক. পরাগায়ন', false)).toBe('ক. পরাগায়ন')
  })
  it('keeps option values that only look like labels', () => {
    expect(cleanAiText('3.5', true)).toBe('3.5')
    expect(cleanAiText('4', true)).toBe('4')
    expect(cleanAiText('(x + 3)(x − 3)', true)).toBe('(x + 3)(x − 3)')
    expect(cleanAiText('i ও ii', true)).toBe('i ও ii')
  })
})

describe('aiToQuestions', () => {
  it('cleans options and keeps the answer', () => {
    const [q] = aiToQuestions({ questions: [{ type: 'mcq', stem: 'x^2 − 9 এর উৎপাদক কোনটি?', options: ['(ক) (x − 3)^2', '(খ) (x + 3)(x − 3)', 'x(x − 9)', '(x + 3)^2'], parts: [], answer: '', answer_index: 1, difficulty: 'easy', marks: 1, continues_previous: false }], other_text: '' } as never)
    expect(q.stem).toBe('x² − 9 এর উৎপাদক কোনটি?')
    expect(q.items.map((i) => i.text)).toEqual(['(x − 3)²', '(x + 3)(x − 3)', 'x(x − 9)', '(x + 3)²'])
    expect(q.answer).toBe(q.items[1].id)
  })
})

describe('SVG written inside question text', () => {
  it('is taken out of the question and its choices', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220"><line x1="50" y1="150" x2="200" y2="150" stroke="black"/></svg>'
    const [q] = aiToQuestions({ questions: [{ type: 'mcq', stem: `চিত্রে ABC ত্রিভুজ। BC এর দৈর্ঘ্য কত? ${svg}`, options: ['5', `12 &lt;svg viewBox="0 0 1 1"&gt;&lt;/svg&gt;`], answer_index: 0, figure: '' }] } as never)
    expect(q.stem).toBe('চিত্রে ABC ত্রিভুজ। BC এর দৈর্ঘ্য কত?')
    expect(q.items[1].text).toBe('12')
  })
})

describe('maths creative questions', () => {
  const cq = (parts: [string, number][], answer = '') => ({ questions: [{ type: 'cq', stem: 'উদ্দীপক', options: [], parts: parts.map(([text, marks]) => ({ text, marks })), answer, difficulty: 'medium', marks: 10, continues_previous: false, style: 'cq' }], other_text: '' }) as never
  const four: [string, number][] = [['ক প্রশ্ন', 1], ['খ প্রশ্ন', 2], ['গ প্রশ্ন', 3], ['ঘ প্রশ্ন', 4]]
  it('cuts a fourth part in maths and sets the marks to 2, 4, 4', () => {
    const [q] = aiToQuestions(cq(four, 'ক. উত্তর ১\nখ. উত্তর ২\nগ. উত্তর ৩\nঘ. উত্তর ৪'), { subject: 'উচ্চতর গণিত' })
    expect(q.items.map((i) => i.text)).toEqual(['ক প্রশ্ন', 'খ প্রশ্ন', 'গ প্রশ্ন'])
    expect(q.items.map((i) => i.marks)).toEqual([2, 4, 4])
    expect(q.marks).toBe(10)
    expect(q.answer).toBe('ক. উত্তর ১\nখ. উত্তর ২\nগ. উত্তর ৩')
  })
  it('keeps four parts in other subjects', () => {
    const [q] = aiToQuestions(cq(four), { subject: 'রসায়ন' })
    expect(q.items.map((i) => i.marks)).toEqual([1, 2, 3, 4])
  })
  it('keeps the parts as they are when copying from pages', () => {
    const [q] = aiToQuestions(cq(four), { subject: 'গণিত' }, { exact: true })
    expect(q.items).toHaveLength(4)
  })
})

describe('shouldResend', () => {
  it('sends again once when the line to the server broke', () => {
    expect(shouldResend(new ApiError(502, 'dropped', 'x'), 1, false)).toBe(true)
    expect(shouldResend(new TypeError('Failed to fetch'), 1, false)).toBe(true)
    expect(shouldResend(new ApiError(502, 'dropped', 'x'), SEND_TIMES, false)).toBe(false)
  })
  it('never sends again after a stop, or when the server already gave up', () => {
    expect(shouldResend(new TypeError('Failed to fetch'), 1, true)).toBe(false)
    expect(shouldResend(new ApiError(502, 'connection', 'all models failed'), 1, false)).toBe(false)
    expect(shouldResend(new ApiError(429, 'limit', 'x'), 1, false)).toBe(false)
    expect(shouldResend(new DOMException('stopped', 'AbortError'), 1, false)).toBe(false)
  })
})

describe('withJob', () => {
  it('gives a job without an id one, so a resend is the same use', () => {
    const b = withJob({ task: 'slides' })
    expect(b.job).toBeTruthy()
    expect(withJob(b).job).toBe(b.job)
  })
  it('keeps the id the page gave (all parts of a paper share it)', () => {
    expect(withJob({ task: 'generate', job: 'paper1' }).job).toBe('paper1')
  })
})
