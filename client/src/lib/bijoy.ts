// Unicode Bangla -> Bijoy (SutonnyMJ ANSI) converter.
// Table built from the SutonnyMJ glyph chart (research/glyphs.html).

const H = '্' // hasanta

const BASE: Record<string, string> = {
  'অ': 'A', 'আ': 'Av', 'ই': 'B', 'ঈ': 'C', 'উ': 'D', 'ঊ': 'E', 'ঋ': 'F', 'এ': 'G', 'ঐ': 'H', 'ও': 'I', 'ঔ': 'J',
  'ক': 'K', 'খ': 'L', 'গ': 'M', 'ঘ': 'N', 'ঙ': 'O', 'চ': 'P', 'ছ': 'Q', 'জ': 'R', 'ঝ': 'S', 'ঞ': 'T',
  'ট': 'U', 'ঠ': 'V', 'ড': 'W', 'ঢ': 'X', 'ণ': 'Y', 'ত': 'Z', 'থ': '_', 'দ': '`', 'ধ': 'a', 'ন': 'b',
  'প': 'c', 'ফ': 'd', 'ব': 'e', 'ভ': 'f', 'ম': 'g', 'য': 'h', 'র': 'i', 'ল': 'j', 'শ': 'k', 'ষ': 'l',
  'স': 'm', 'হ': 'n', '\u09DC': 'o', '\u09DD': 'p', '\u09DF': 'q', 'ৎ': 'r', 'ং': 's', 'ঃ': 't', 'ঁ': 'u',
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '।': '|', '৳': '$', '‘': 'Ô', '’': 'Õ', '“': 'Ò', '”': 'Ó', '—': 'Ñ', '–': 'Ñ',
}

// Conjuncts with their own glyph (or a fixed half-form pair), longest first when matched.
const CONJ: Record<string, string> = {
  'ক্ষ্ম': '²', 'ক্ক': '°', 'ক্ট': '±', 'ক্ত': '³', 'ক্ম': '´', 'ক্র': 'µ', 'ক্ষ': '¶', 'ক্স': '·',
  'গ্দ': 'º', 'গ্ধ': '»', 'ঙ্ক': '¼', 'ঙ্গ': '½', 'ঙ্খ': '•L', 'ঙ্ঘ': '•N',
  'চ্চ': '”P', 'চ্ছ': '”Q', 'জ্জ': '¾', 'জ্ঝ': 'À', 'জ্ঞ': 'Á',
  'ঞ্চ': 'Â', 'ঞ্ছ': 'Ã', 'ঞ্জ': 'Ä', 'ঞ্ঝ': 'Å', 'ট্ট': 'Æ', 'ড্ড': 'Ç', 'ণ্ট': 'È', 'ণ্ঠ': 'É', 'ণ্ড': 'Ð',
  'ত্ত': 'Ë', 'ত্থ': 'Ì', 'ত্র': 'Î', 'দ্দ': 'Ï', 'দ্ধ': '×', 'দ্ব': 'Ø', 'দ্ম': 'Ù', 'দ্ভ': '™¢',
  'ন্ঠ': 'Ú', 'ন্ড': 'Û', 'ন্ধ': 'Ü', 'ন্স': 'Ý', 'ন্ত্র': 'š¿', 'ন্ত': 'šÍ', 'ন্থ': 'š’', 'ন্দ': '›`', 'ন্ট': '›U',
  'প্ট': 'Þ', 'প্ত': 'ß', 'প্প': 'à', 'প্স': 'á', 'ব্জ': 'â', 'ব্দ': 'ã', 'ব্ধ': 'ä', 'ভ্র': 'å',
  'ম্ফ': 'ç', 'ম্প': '¤ú', 'ম্ব': '¤^', 'ম্ভ': '¤¢', 'ম্ম': '¤§',
  'ল্ক': 'é', 'ল্গ': 'ê', 'ল্ট': 'ë', 'ল্ড': 'ì', 'ল্প': 'í', 'ল্ফ': 'î',
  'শ্চ': 'ð', 'শ্ছ': 'ñ', 'ষ্ণ': 'ò', 'ষ্ট': 'ó', 'ষ্ঠ': 'ô', 'ষ্ফ': 'õ', 'ষ্ক': '®‹', 'ষ্প': '®ú', 'ষ্ম': '®§',
  'স্ত্র': '¯¿', 'স্খ': 'ö', 'স্ট': '÷', 'স্ফ': 'ù', 'স্ক': '¯‹', 'স্ত': '¯Í', 'স্থ': '¯’', 'স্প': '¯ú', 'স্ম': '¯§', 'স্ব': '¯^', 'স্ন': '¯œ', 'স্ল': '¯¬',
  'হ্ন': 'ý', 'হ্ম': 'þ',
}
const CONJ_KEYS = Object.keys(CONJ).sort((a, b) => b.length - a.length)

// Phala (second member) forms
const PHALA: Record<string, string> = { 'য': '¨', 'র': 'Ö', 'ব': '¡', 'ল': '¬', 'ন': 'œ', 'ম': '¥', 'ণ': 'è' } // ণ-ফলা: তীক্ষ্ণ, বিষণ্ণ, অপরাহ্ণ
const TALL_RA = new Set(['ট', 'ঠ', 'ড', 'ঢ', 'দ']) // use ª for র-ফলা under these

const PRE: Record<string, string> = { 'ি': 'w', 'ে': '‡', 'ৈ': '‰' }
const POST: Record<string, string> = { 'া': 'v', 'ী': 'x', 'ু': 'y', 'ূ': '~', 'ৃ': '…', 'ৗ': 'Š' }
const U_SPECIAL: Record<string, string> = { 'গ': '¸', 'শ': 'ï', 'হ': 'û' } // consonant+ু ligatures
const isCons = (c: string) => /[\u0995-\u09B9\u09CE\u09DC\u09DD\u09DF]/.test(c)

export function normalize(s: string): string {
  return s.normalize('NFC')
    .replace(/\u09AF\u09BC/g, '\u09DF').replace(/\u09A1\u09BC/g, '\u09DC').replace(/\u09A2\u09BC/g, '\u09DD')
    .replace(/ো/g, 'ো').replace(/ৌ/g, 'ৌ')
    .replace(/‌/g, '')
}

function clusterToBijoy(cons: string[]) {
  // cons: array of consonant chars joined by hasanta (reph already removed)
  let out = ''
  let i = 0
  let last = ''
  while (i < cons.length) {
    let matched = false
    for (const k of CONJ_KEYS) {
      const parts = k.split(H)
      if (parts.every((p, j) => cons[i + j] === p)) {
        out += CONJ[k]; last = parts[parts.length - 1]; i += parts.length; matched = true; break
      }
    }
    if (matched) continue
    const c = cons[i]
    if (i > 0 && PHALA[c]) {
      out += c === 'র' && TALL_RA.has(last) ? 'ª' : (c === 'ব' && 'শধণ'.includes(last) ? '¦' : PHALA[c])
    } else {
      if (i > 0) out += '&'
      out += BASE[c] ?? c
    }
    last = c; i++
  }
  return { out, last }
}

export function unicodeToBijoy(input: string): string {
  const s = normalize(input)
  let out = ''
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    let reph = false
    let j = i
    // reph: র + ্ + consonant (not র‍্য with ZWJ)
    if (ch === 'র' && s[i + 1] === H && isCons(s[i + 2] ?? '')) { reph = true; j = i + 2 }
    if (!isCons(s[j] ?? '')) {
      if (ch === 'ো' || ch === 'ৌ') { out += ch; i++; continue } // stray
      out += BASE[ch] ?? (PRE[ch] || POST[ch] || ch)
      i++
      continue
    }
    const cons = [s[j]]
    j++
    while (s[j] === H && isCons(s[j + 1] ?? '')) { cons.push(s[j + 1]); j += 2 }
    if (s[j] === '‍' && s[j + 1] === H && s[j + 2] === 'য') { cons.push('য'); j += 3 } // র‍্য
    let trailingH = false
    if (s[j] === H) { trailingH = true; j++ }
    let kar = ''
    if (/[া-ৌৗ]/.test(s[j] ?? '')) { kar = s[j]; j++ }
    let { out: body, last } = clusterToBijoy(cons)
    if (trailingH) body += '&'
    let pre = '', post = ''
    if (kar === 'ো') { pre = '‡'; post = 'v' }
    else if (kar === 'ৌ') { pre = '‡'; post = 'Š' }
    else if (PRE[kar]) pre = PRE[kar]
    else if (kar === 'ু' && cons.length === 1 && U_SPECIAL[last]) body = U_SPECIAL[last]
    else if (kar === 'ু' && cons.length === 1 && last === 'র') post = 'æ'
    else if (kar === 'ূ' && cons.length === 1 && last === 'র') post = 'ƒ'
    else if (kar === 'ৃ' && cons.length === 1 && last === 'হ') body = 'ü'
    else if (kar) post = POST[kar] ?? ''
    out += pre + body + (reph ? '©' : '') + post
    i = j
  }
  return out
}

// Split text into runs: Bangla runs (to be shown in SutonnyMJ after conversion), Arabic runs
// (right-to-left, never sent through the Bijoy conversion) and other runs (Times New Roman).
const BN_SAFE_PUNCT = /[\s,.?!:;()\-'"\[\]{}\/+=<>*%0-9]/
export interface Run { kind: 'bn' | 'en' | 'ar'; text: string }
const AR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
export function splitRuns(text: string): Run[] {
  const runs: Run[] = []
  const isBn = (c: string) => /[\u0964\u0965ঀ-৿‘’“”–—]/.test(c)
  let cur = null as Run | null
  for (const c of normalize(text)) {
    let kind: Run['kind'] = AR.test(c) ? 'ar' : isBn(c) ? 'bn' : BN_SAFE_PUNCT.test(c) && cur?.kind === 'bn' && !/[0-9]/.test(c) ? 'bn' : 'en'
    if (/\s/.test(c) && cur) kind = cur.kind
    if (!cur || cur.kind !== kind) { cur = { kind, text: '' }; runs.push(cur) }
    cur.text += c
  }
  return runs
}
