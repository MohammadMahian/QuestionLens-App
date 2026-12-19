// Payment method marks: simple badges in each service's colours (bKash, Nagad, Upay).
export type PayMethod = 'bkash' | 'nagad' | 'upay'
export const PAY_METHODS: PayMethod[] = ['bkash', 'nagad', 'upay']
export const PAY_NAME: Record<PayMethod, string> = { bkash: 'bKash', nagad: 'Nagad', upay: 'Upay' }

const STYLE: Record<PayMethod, { bg: string; fg: string; text: string }> = {
  bkash: { bg: '#E2136E', fg: '#fff', text: 'bKash' },
  nagad: { bg: '#F6921E', fg: '#fff', text: 'নগদ' },
  upay: { bg: '#003C8F', fg: '#FFD400', text: 'upay' },
}

export function PayLogo({ method, className }: { method: PayMethod; className?: string }) {
  const s = STYLE[method]
  return (
    <svg viewBox="0 0 96 40" role="img" aria-label={PAY_NAME[method]} className={className}>
      <rect width="96" height="40" rx="9" fill={s.bg} />
      <text x="48" y="27" textAnchor="middle" fontFamily="system-ui, 'Noto Sans Bengali', sans-serif" fontSize="19" fontWeight="800" fill={s.fg}>{s.text}</text>
    </svg>
  )
}
