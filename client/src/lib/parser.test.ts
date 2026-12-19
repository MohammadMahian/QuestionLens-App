import { describe, it, expect } from 'vitest'
import { parseText, splitBlocks, normalizeText, questionsToText } from './parser.ts'

const p = (t: string | string[]) => parseText(t).questions

describe('numbering styles', () => {
  it.each([
    ['১। প্রথম প্রশ্ন\n২। দ্বিতীয় প্রশ্ন'],
    ['১. প্রথম প্রশ্ন\n২. দ্বিতীয় প্রশ্ন'],
    ['1. first question\n2. second question'],
    ['1) first question\n2) second question'],
    ['Q1. first question\nQ2. second question'],
    ['প্রশ্ন ১ প্রথম প্রশ্ন\nপ্রশ্ন ২ দ্বিতীয় প্রশ্ন'],
    ['Question no. 1 first question\nQuestion no. 2 second question'],
  ])('%s', (t) => { expect(p(t)).toHaveLength(2) })

  it('does not treat 1.5 as a question number', () => {
    const qs = p('1. The value is\n1.5 times larger\n2. Next')
    expect(qs).toHaveLength(2)
    expect(qs[0].stem).toContain('1.5')
  })

  it('uses the expected next number to skip false matches', () => {
    const { blocks } = splitBlocks('১। প্রশ্ন এক\n১৯৭১। সালে স্বাধীনতা\n২। প্রশ্ন দুই')
    expect(blocks.map((b) => b.number)).toEqual([1, 2])
  })

  it('keeps text before the first number as lead', () => {
    const r = parseText('আদর্শ উচ্চ বিদ্যালয়\nসময়: ১ ঘণ্টা\n১। প্রশ্ন')
    expect(r.leftover).toContain('আদর্শ')
    expect(r.questions).toHaveLength(1)
  })
})

describe('MCQ', () => {
  it('inline Bangla options', () => {
    const [q] = p('১। বাংলাদেশের রাজধানী কোনটি? (ক) ঢাকা (খ) খুলনা (গ) রাজশাহী (ঘ) সিলেট')
    expect(q.type).toBe('mcq')
    expect(q.items.map((i) => i.text)).toEqual(['ঢাকা', 'খুলনা', 'রাজশাহী', 'সিলেট'])
    expect(q.stem).toBe('বাংলাদেশের রাজধানী কোনটি?')
  })
  it('one option per line with ক. markers', () => {
    const [q] = p('১. ২ + ৩ = কত?\nক. ৪\nখ. ৫\nগ. ৬\nঘ. ৭')
    expect(q.type).toBe('mcq')
    expect(q.items).toHaveLength(4)
    expect(q.items[1].text).toBe('৫')
  })
  it('English options a) b) c) d)', () => {
    const [q] = p('1. Which is a prime?\na) 21 b) 27 c) 29 d) 33')
    expect(q.type).toBe('mcq')
    expect(q.items[2].text).toBe('29')
  })
  it('maps the printed answer to an option', () => {
    const [q] = p('১। কোনটি মৌলিক সংখ্যা?\n(ক) ৪ (খ) ৯ (গ) ১১ (ঘ) ১৫\nউত্তর: গ')
    expect(q.answer).toBe(q.items[2].id)
  })
  it('Ans: b in English', () => {
    const [q] = p('1. 2+2=?\n(a) 3 (b) 4 (c) 5 (d) 6\nAns: b')
    expect(q.answer).toBe(q.items[1].id)
  })
  it('options split across lines stay whole', () => {
    const [q] = p('১। নিচের কোনটি সঠিক?\n(ক) সালোকসংশ্লেষণে\nঅক্সিজেন তৈরি হয় (খ) মূল খাদ্য তৈরি করে\n(গ) পাতা শ্বসন করে না (ঘ) সবগুলো')
    expect(q.items[0].text).toBe('সালোকসংশ্লেষণে অক্সিজেন তৈরি হয়')
  })
  it('multi-completion keeps i/ii/iii in the stem', () => {
    const [q] = p('৪। লক্ষ কর:\ni. সকল মৌলিক সংখ্যা বিজোড়\nii. ২ জোড় মৌলিক\niii. ১ মৌলিক নয়\nনিচের কোনটি সঠিক?\nক. i ও ii\nখ. i ও iii\nগ. ii ও iii\nঘ. i, ii ও iii')
    expect(q.type).toBe('mcq')
    expect(q.stem).toContain('iii. ১ মৌলিক নয়')
    expect(q.items[2].text).toBe('ii ও iii')
  })
})

describe('CQ', () => {
  it('stimulus with parts and marks', () => {
    const [q] = p('১। নিচের উদ্দীপকটি পড় এবং প্রশ্নগুলোর উত্তর দাও:\nরহিম একটি গাছ লাগাল।\nক. সালোকসংশ্লেষণ কী? ১\nখ. পাতা সবুজ কেন? ২\nগ. গাছটির খাদ্য তৈরির প্রক্রিয়া ব্যাখ্যা কর। ৩\nঘ. পরিবেশে গাছের গুরুত্ব বিশ্লেষণ কর। ৪')
    expect(q.type).toBe('cq')
    expect(q.items.map((i) => i.marks)).toEqual([1, 2, 3, 4])
    expect(q.marks).toBe(10)
    expect(q.items[0].text).toBe('সালোকসংশ্লেষণ কী?')
  })
  it('math CQ with bracketed marks', () => {
    const [q] = p('1. x + 1/x = 3\n(a) Find x² + 1/x². [2]\n(b) Show that x³ + 1/x³ = 18. [4]\n(c) Find x⁴ + 1/x⁴. [4]')
    expect(q.type).toBe('cq')
    expect(q.items.map((i) => i.marks)).toEqual([2, 4, 4])
    expect(q.items[1].text).toContain('= 18')
  })
  it('math CQ with bare Bangla marks 2-4-4', () => {
    const [q] = p('৪। x + ১/x = ৩ একটি বীজগাণিতিক রাশি।\nক. x² + ১/x² এর মান নির্ণয় কর। ২\nখ. দেখাও যে, x³ + ১/x³ = ১৮ ৪\nগ. x⁴ + ১/x⁴ এর মান নির্ণয় কর। ৪')
    expect(q.type).toBe('cq')
    expect(q.items.map((i) => i.marks)).toEqual([2, 4, 4])
  })
  it('OCR reading "(খ)" as "খে)" still gives four options', () => {
    const [q] = p('১। বাংলাদেশের রাজধানী কোনটি?\n(ক) ঢাকা খে) খুলনা (গ)রাজশাহী (ঘ)সিলেট')
    expect(q.type).toBe('mcq')
    expect(q.items.map((i) => i.text)).toEqual(['ঢাকা', 'খুলনা', 'রাজশাহী', 'সিলেট'])
  })
  it('MCQ whose options end in numbers is not a CQ', () => {
    const [q] = p('৩. x² − ৫x + ৬ = ০ সমীকরণের মূলদ্বয় কোনটি?\n(ক) ১, ৬ (খ) ২, ৩ (গ) −২, −৩ (ঘ) −১, ৬')
    expect(q.type).toBe('mcq')
    expect(q.items.map((i) => i.text)).toEqual(['১, ৬', '২, ৩', '−২, −৩', '−১, ৬'])
  })
})

describe('fill and true/false', () => {
  it('fill with underscores', () => {
    expect(p('১। পানির সংকেত ______।')[0].type).toBe('fill')
  })
  it('fill with dots', () => {
    expect(p('১। আলোর বেগ ..... কিমি/সেকেন্ড।')[0].type).toBe('fill')
  })
  it('wide gap becomes a blank', () => {
    expect(normalizeText('উদ্ভিদ        প্রক্রিয়ায় খাদ্য তৈরি করে')).toContain('______')
  })
  it('true/false', () => {
    expect(p('১। সূর্য একটি নক্ষত্র। (সত্য/মিথ্যা)')[0].type).toBe('tf')
  })
  it('broad by keyword', () => {
    expect(p('১। সালোকসংশ্লেষণ প্রক্রিয়া বর্ণনা কর।')[0].type).toBe('broad')
  })
  it('short by default', () => {
    expect(p('১। বাস্তুতন্ত্র কাকে বলে?')[0].type).toBe('short')
  })
  it('marks at the end of a short question', () => {
    const [q] = p('১। বাস্তুতন্ত্র কাকে বলে? [২ নম্বর]')
    expect(q.marks).toBe(2)
    expect(q.stem).toBe('বাস্তুতন্ত্র কাকে বলে?')
  })
})

describe('pages and noisy OCR', () => {
  it('joins a top-of-page fragment to the previous question', () => {
    const qs = p(['১। সালোকসংশ্লেষণ কাকে বলে? এই প্রক্রিয়ায়', 'কী কী উপাদান লাগে?\n২। পরের প্রশ্ন'])
    expect(qs).toHaveLength(2)
    expect(qs[0].stem).toContain('উপাদান লাগে')
  })
  it('converts | after Bangla to dari', () => {
    expect(normalizeText('আমি ভাত খাই|')).toBe('আমি ভাত খাই।')
  })
  it('missing closing bracket on options', () => {
    const [q] = p('১। কোনটি ফল? (ক আম (খ আলু (গ পটল (ঘ মুলা')
    expect(q.type).toBe('mcq')
    expect(q.items[0].text).toBe('আম')
  })
  it('round-trips through questionsToText', () => {
    const qs = p('১। কোনটি মৌলিক সংখ্যা?\n(ক) ৪ (খ) ৯ (গ) ১১ (ঘ) ১৫\nউত্তর: গ\n২। বাস্তুতন্ত্র কাকে বলে?')
    const again = p(questionsToText(qs))
    expect(again.map((q) => q.type)).toEqual(['mcq', 'short'])
    expect(again[0].answer).toBe(again[0].items[2].id)
  })
})
