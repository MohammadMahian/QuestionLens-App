// Payment method logos: the services' own logo files (from their official websites), kept in /pay.

export type PayMethod = 'bkash' | 'nagad' | 'upay'
export const PAY_METHODS: PayMethod[] = ['bkash', 'nagad', 'upay']
export const PAY_NAME: Record<PayMethod, string> = { bkash: 'bKash', nagad: 'Nagad', upay: 'Upay' }
const FILE: Record<PayMethod, string> = { bkash: 'bkash.svg', nagad: 'nagad.png', upay: 'upay.png' }
// the Upay file is a square badge with wide empty margins; it is shown larger so it reads like the others
const FIT: Partial<Record<PayMethod, string>> = { upay: 'scale-[1.7]' }

export function PayLogo({ method, className }: { method: PayMethod; className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}pay/${FILE[method]}`} alt={PAY_NAME[method]} className={[className, FIT[method]].filter(Boolean).join(' ')} draggable={false} />
}
