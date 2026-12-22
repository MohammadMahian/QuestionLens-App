export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}

export const BASE = (() => {
  // works when the app is served at a sub-path: index.html sits next to /api via the server
  const p = location.pathname.replace(/[^/]*$/, '')
  return `${p}api`
})()

// Admin panel: a sensitive action answered with 2fa_step_up asks for the authenticator code (this handler shows
// the box and resolves true once the code was accepted), then the same request is sent once more.
let stepUpHandler: (() => Promise<boolean>) | null = null
export function setStepUpHandler(h: (() => Promise<boolean>) | null) { stepUpHandler = h }

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  try { return await send<T>(path, opts) } catch (e) {
    if (!(e instanceof ApiError && e.code === '2fa_step_up' && stepUpHandler)) throw e
    if (!(await stepUpHandler())) throw e
    return send<T>(path, opts)
  }
}

async function send<T>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const res = await fetch(BASE + path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    signal: opts.signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login')) window.dispatchEvent(new Event('ql-logout'))
    throw new ApiError(res.status, data.error ?? 'error', data.message ?? data.error ?? `HTTP ${res.status}`)
  }
  return data as T
}

export const errorText = (e: unknown, lang: 'bn' | 'en' = 'bn'): string => {
  if (e instanceof ApiError) {
    const map: Record<string, [string, string]> = {
      bad_login: ['ইউজারনেম বা পাসওয়ার্ড ভুল', 'Wrong username or password'],
      too_many: ['অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন', 'Too many attempts. Try again a little later'],
      done: ['এই অনুরোধটি আগেই নিষ্পত্তি হয়েছে', 'This request was already decided'],
      not_found: ['খুঁজে পাওয়া যায়নি', 'Not found'],
      user_gone: ['এই শিক্ষকের অ্যাকাউন্ট আর নেই', 'This teacher\'s account no longer exists'],
      package_gone: ['এই প্যাকেজটি আর নেই। আগে প্যাকেজটি আবার যোগ করুন', 'This package no longer exists. Add it back first'],
      conflict: ['এটি অন্য কারো, সংরক্ষণ হয়নি', 'This belongs to someone else and was not saved'],
      username_taken: ['এই ইউজারনেম আগে থেকেই আছে', 'That username is taken'],
      forbidden: ['অনুমতি নেই', 'Not allowed'],
      invalid: ['তথ্য সঠিক নয়', 'Invalid input'],
      short: ['পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে', 'Password must be at least 6 characters'],
      bad_password: ['বর্তমান পাসওয়ার্ড ভুল', 'Current password is wrong'],
      bad_code: ['কোডটি ঠিক নয়', 'The code is not right'],
      '2fa_expired': ['সময় শেষ — আবার লগইন করুন', 'Time ran out — log in again'],
      '2fa_required': ['আগে দুই-ধাপের যাচাই চালু করুন (ড্যাশবোর্ড ▸ নিরাপত্তা)', 'Turn on two-step verification first (Dashboard ▸ Security)'],
      '2fa_step_up': ['Authenticator অ্যাপের কোড লাগবে', 'The authenticator app code is needed'],
      already_on: ['দুই-ধাপের যাচাই আগেই চালু আছে', 'Two-step verification is already on'],
      self: ['নিজের অ্যাকাউন্টে এটা করা যাবে না', 'You cannot do this to your own account'],
      invalid_file: ['ফাইলটি সঠিক নয়', 'Invalid file'],
      username_required: ['ইউজারনেম দিন', 'Enter a username'],
      name_required: ['নাম খালি রাখা যাবে না', 'The name cannot be empty'],
      duplicate: ['এই নামে আগে থেকেই আছে', 'One with this name already exists'],
      text_required: ['নিয়মের লেখা দিন', 'Write the rule text'],
      scope_required: ['কোন বিষয়/শ্রেণি/ধরনের জন্য, সেটা বাছাই করুন', 'Choose which subject, class or type it is for'],
    }
    // the server's own Bangla message is more exact than the general one for its code
    if (lang === 'bn' && e.message && e.message !== e.code && !e.message.startsWith('HTTP') && /[\u0980-\u09FF]/.test(e.message)) return e.message
    const m = map[e.code]
    if (m) return lang === 'bn' ? m[0] : m[1]
    return e.message
  }
  if (e instanceof TypeError) return lang === 'bn' ? 'সার্ভারে সংযোগ হয়নি' : 'Could not reach the server'
  return (e as Error)?.message ?? String(e)
}
