export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 16)

const BN = '০১২৩৪৫৬৭৮৯'
export const bnNum = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)])
export const numerals = (n: number | string, style: 'bn' | 'en') => (style === 'bn' ? bnNum(n) : String(n))

export const BN_LETTERS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ']
export const EN_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f']

export function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)) }

export function download(name: string, data: Blob | string, type = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Date and time for the UI: fully Bangla (digits and পূর্বাহ্ণ/অপরাহ্ণ) or English. */
export function fmtDate(ms: number, lang: 'bn' | 'en', withTime = true): string {
  const d = new Date(ms)
  if (lang === 'en') return withTime ? d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : d.toLocaleDateString('en-GB', { dateStyle: 'medium' })
  const bn = (n: number | string) => String(n).replace(/[0-9]/g, (x) => '০১২৩৪৫৬৭৮৯'[Number(x)])
  const M = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
  const date = `${bn(d.getDate())} ${M[d.getMonth()]} ${bn(d.getFullYear())}`
  if (!withTime) return date
  const h = d.getHours(), h12 = h % 12 || 12
  return `${date}, ${bn(h12)}:${bn(String(d.getMinutes()).padStart(2, '0'))} ${h < 12 ? 'পূর্বাহ্ণ' : 'অপরাহ্ণ'}`
}
