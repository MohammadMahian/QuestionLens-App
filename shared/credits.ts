// Credits sold by the taka (used by the server to work out a purchase and by the page to show it).

/** The most a teacher may pay in one purchase of their own amount. */
export const CUSTOM_MAX_TAKA = 10000

/**
 * Credits for a sum the teacher typed (Bangla or ASCII digits, commas and spaces allowed): null when it is not a
 * whole number of taka between min and max. rate = AI uses (credits) for each taka.
 */
export function takaToCredits(v: unknown, rate: number, min: number, max = CUSTOM_MAX_TAKA): { taka: number; credits: number } | null {
  const s = String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[,\s]/g, '')
  if (!/^\d{1,6}$/.test(s)) return null
  const taka = Number(s)
  if (taka < Math.max(1, min) || taka > max) return null
  const credits = Math.floor(taka * rate + 1e-9)
  return credits >= 1 ? { taka, credits } : null
}
