import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { otpDigits, submitWhenFull, secondFactor } from './otp.ts'

/** A change event whose form records requestSubmit calls. */
function change(value: string) {
  const requestSubmit = vi.fn()
  const e = { target: { value }, currentTarget: { form: { requestSubmit } } } as unknown as React.ChangeEvent<HTMLInputElement>
  return { e, requestSubmit }
}

describe('otp', () => {
  it('turns Bangla digits into 0-9 and drops the rest', () => {
    expect(otpDigits('১২৩ ৪৫-৬')).toBe('123456')
  })
  it('sends the form once the 6th digit is in', async () => {
    vi.useFakeTimers()
    const full = change('12345৬'); submitWhenFull(full.e, '12345'); vi.runAllTimers()
    expect(full.requestSubmit).toHaveBeenCalledTimes(1)
    const part = change('1234'); submitWhenFull(part.e, '123'); vi.runAllTimers()
    expect(part.requestSubmit).not.toHaveBeenCalled()
    // still 6 digits (a space added): not sent again
    const same = change('123 456'); submitWhenFull(same.e, '123456'); vi.runAllTimers()
    expect(same.requestSubmit).not.toHaveBeenCalled()
    // a recovery code with letters waits for the button
    const rec = change('AB12C-34D56'); submitWhenFull(rec.e, 'AB12C-34D5'); vi.runAllTimers()
    expect(rec.requestSubmit).not.toHaveBeenCalled()
    // the server never accepts a dash in an app code: not sent by itself (it would use up a try)
    const dash = change('123-456'); submitWhenFull(dash.e, '123-45'); vi.runAllTimers()
    expect(dash.requestSubmit).not.toHaveBeenCalled()
    // nor the start of a recovery code that begins with digits (its letters are A-Z and 2-7)
    const recDigits = change('23456-7'); submitWhenFull(recDigits.e, '23456-'); vi.runAllTimers()
    expect(recDigits.requestSubmit).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('sends a new full code pasted or filled in over a wrong one, but not the same code again', () => {
    vi.useFakeTimers()
    const fresh = change('654321'); submitWhenFull(fresh.e, '123456'); vi.runAllTimers()
    expect(fresh.requestSubmit).toHaveBeenCalledTimes(1)
    const same = change('১২৩৪৫৬'); submitWhenFull(same.e, '123456'); vi.runAllTimers()
    expect(same.requestSubmit).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('reads the turn-off field: app code in 0-9 or ০-৯ (spaces allowed), else a recovery code', () => {
    expect(secondFactor('১২৩৪৫৬')).toEqual({ code: '123456' })
    expect(secondFactor(' 123 456 ')).toEqual({ code: '123456' })
    expect(secondFactor('AB2CD-EF3GH')).toEqual({ recoveryCode: 'AB2CD-EF3GH' })
    expect(secondFactor('1234567')).toEqual({ recoveryCode: '1234567' })
  })
  it('the code page has room for a pasted "123 456" (a 6-character limit would cut it to 5 digits)', () => {
    const src = readFileSync(new URL('../components/EmailVerify.tsx', import.meta.url), 'utf8')
    for (const m of src.matchAll(/autoComplete="one-time-code"[^>]*?maxLength=\{(\d+)\}|maxLength=\{(\d+)\}[^>]*?autoComplete="one-time-code"/g))
      expect(Number(m[1] ?? m[2])).toBeGreaterThanOrEqual(7)
    expect(otpDigits('123 456'.slice(0, 7))).toBe('123456')
  })
})
