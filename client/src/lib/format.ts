// Board-style text formatting shared by the screen preview and the Word export.
//  - mixed (math) mode: digits inside math become English; digits glued to Bangla words
//    ("১০ম", "২০টি") and question references ("৫ ও ৬ নং") stay Bangla.
//  - fractions: "3/4", "1/x", "x²/y" and "{x+1}/{x-1}" become stacked fractions.

const BN = '০১২৩৪৫৬৭৮৯'

export function mathify(s: string): string {
  return s.replace(/[০-৯]+/g, (m, off: number, str: string) => {
    const next = str.slice(off + m.length)
    if (/^[ঀ-৿]/.test(next) || /^\s*(ও\s*[০-৯]+\s*)?(নং|নম্বর)/.test(next)) return m
    return m.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)))
  })
}

export type Seg = { kind: 'text'; text: string } | { kind: 'frac'; num: string; den: string }

const OPERAND = String.raw`\{([^{}]+)\}|([০-৯0-9]+(?:\.[০-৯0-9]+)?|[A-Za-z][²³⁴⁵ⁿ]?)`
const FRAC = new RegExp(`(?:${OPERAND})\\/(?:${OPERAND})`, 'g')

export function segments(text: string): Seg[] {
  const out: Seg[] = []
  let last = 0
  for (const m of text.matchAll(FRAC)) {
    const idx = m.index!
    // do not split dates / ratios written with a slash between long numbers, e.g. 2024/25
    const prev = text[idx - 1] ?? ''
    if (/[0-9০-৯A-Za-z]/.test(prev)) continue
    if (idx > last) out.push({ kind: 'text', text: text.slice(last, idx) })
    out.push({ kind: 'frac', num: m[1] ?? m[2], den: m[3] ?? m[4] })
    last = idx + m[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out
}

/** Bangla (non-mixed) style: English digits in Bangla text become Bangla digits.
 *  Digits joined to Latin letters stay ("H2O", "CO2", "x2"); text with no Bangla at all (English questions) is left alone. */
export function bnDigits(s: string): string {
  if (!/[ঀ-৿]/.test(s)) return s
  return s.replace(/[0-9]+/g, (m, off: number, str: string) =>
    /[A-Za-z]/.test(str[off - 1] ?? '') || /[A-Za-z]/.test(str[off + m.length] ?? '') ? m : m.replace(/[0-9]/g, (d) => BN[Number(d)]))
}

/** Apply the board rules to one text: mixed digits when the subject/question is mixed, else Bangla digits. */
export function boardText(text: string, mixed: boolean): string {
  return mixed ? mathify(text) : bnDigits(text)
}
