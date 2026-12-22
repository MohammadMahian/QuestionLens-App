// Codes typed into the site (email check, authenticator app): sent by themselves once all 6 digits are in.

/** Bangla digits become 0-9 and everything else that is not a digit goes. */
export const otpDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '')

/**
 * Call from a code field's onChange, after setting the new value: when the field has just become a full
 * 6-digit code (typed, pasted or filled in by the phone), its form is sent at once. Only when the digits
 * change, so a wrong code is not sent again and again (a space added is not a new code), while a new code
 * pasted over a wrong one is; the form's own checks (other required fields) still apply.
 */
export function submitWhenFull(e: React.ChangeEvent<HTMLInputElement>, previous: string, digits = 6) {
  const now = e.target.value
  // a recovery code (letters, or digits then a dash) is sent with the button; an app code never has a dash
  if (!/^[\d০-৯\s]*$/.test(now)) return
  if (otpDigits(now).length !== digits || otpDigits(previous) === otpDigits(now)) return
  const form = e.currentTarget.form
  // after React has put the new value in place, so the form's submit handler sees it
  setTimeout(() => form?.requestSubmit(), 0)
}

/** A field that takes either the app's 6-digit code (0-9 or ০-৯, spaces allowed) or a recovery code. */
export function secondFactor(typed: string): { code: string } | { recoveryCode: string } {
  const s = typed.trim()
  return /^[\d০-৯][\d০-৯ ]{5,6}$/.test(s) && otpDigits(s).length === 6 ? { code: otpDigits(s) } : { recoveryCode: s }
}
