// Sends email through the admin's Gmail account (an App Password, stored encrypted).
import nodemailer from 'nodemailer'
import { getSetting } from './db.ts'
import { decrypt } from './auth.ts'

export const mailReady = () => !!(getSetting('mail_user') && getSetting('mail_pass'))

// One pooled connection for the current account, made again when the admin changes it.
// Timeouts keep a slow or blocked Gmail from holding a request open.
let pooled: { key: string; t: ReturnType<typeof nodemailer.createTransport> } | null = null
function transport(user: string, pass: string) {
  const key = `${user}\n${pass}`
  if (pooled?.key !== key) {
    pooled?.t.close()
    pooled = { key, t: nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
      pool: true, maxConnections: 2, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    }) }
  }
  return pooled.t
}

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const user = getSetting('mail_user') ?? ''
  const pass = decrypt(getSetting('mail_pass') ?? '')
  if (!user || !pass) throw new Error('mail_not_set')
  const t = transport(user, pass)
  const from = `"${brand()}" <${user}>`
  await t.sendMail({
    from, to, subject, text, html,
    // automatic mail: tells mail programs not to send "out of office" replies back
    headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
  })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const brand = () => (getSetting('mail_from') || 'QuestionLens').replace(/["\r\n]/g, '')
const site = () => (getSetting('site_url') ?? '').replace(/\/+$/, '')

const C = { brand: '#4f46e5', ink: '#0f172a', text: '#334155', muted: '#64748b', line: '#e2e8f0', bg: '#f1f5f9', soft: '#eef2ff' }
const FONT = "'Hind Siliguri','Noto Sans Bengali','Segoe UI',Arial,sans-serif"

/** One language's words for a mail; the English part shows first, the Bangla part under it. */
interface Words {
  title: string
  greeting: string
  /** paragraphs of plain text, in order */
  lines: string[]
  /** e.g. "This code works for 15 minutes" */
  expiry?: string
  /** the "not you?" notice in the grey box */
  safety: string
}
interface Mail {
  /** short line shown next to the subject in the inbox list */
  preheader: string
  en: Words
  bn: Words
  code?: string
  button?: { label: string; url: string }
}

/**
 * One look for every mail: a table layout with inline styles (what Gmail, Outlook and phone apps
 * all show the same way), logo and name on top, then a white card with the English text, the code or
 * button once, the Bangla text under a divider, a grey safety notice in both languages, and a footer.
 */
function render(m: Mail): { text: string; html: string } {
  const b = brand(), url = site()
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${C.text}">${esc(t)}</p>`
  const small = (t: string) => `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:${C.muted}">⏱ ${esc(t)}</p>`
  const part = (w: Words) => `${p(w.greeting)}${w.lines.map(p).join('')}`
  const code = m.code ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:${C.soft};border:1px solid #c7d2fe;border-radius:10px;padding:14px 26px;font-family:Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:${C.ink}">${esc(m.code)}</td></tr></table>` : ''
  const button = m.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="border-radius:8px;background:${C.brand}"><a href="${esc(m.button.url)}" style="display:inline-block;padding:12px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${esc(m.button.label)}</a></td></tr></table>
<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:${C.muted}">If the button does not work, open this link in your browser · বোতাম কাজ না করলে এই লিংকটি ব্রাউজারে খুলুন:<br><a href="${esc(m.button.url)}" style="color:${C.brand};word-break:break-all">${esc(m.button.url)}</a></p>` : ''
  // the mark is drawn in HTML, not a picture: nothing to attach, nothing blocked by image settings
  const logo = `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="36" height="36" align="center" valign="middle" style="width:36px;height:36px;background:${C.brand};border-radius:8px;font-family:Arial,sans-serif;font-size:20px;font-weight:700;color:#ffffff;line-height:36px">${esc(b.charAt(0).toUpperCase())}</td></tr></table>`
  const never = (lang: 'en' | 'bn') => lang === 'en' ? `${b} will never ask for your password or code by email or phone.` : `${b} কখনো ইমেইল বা ফোনে আপনার পাসওয়ার্ড বা কোড চায় না।`
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(m.en.title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(m.preheader)}${'&#847;&zwnj;&nbsp;'.repeat(90)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:10px">${logo}</td><td style="font-family:${FONT};font-size:20px;font-weight:700;color:${C.ink}">${esc(b)}</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${C.line};border-top:4px solid ${C.brand};border-radius:12px;padding:30px 28px;font-family:${FONT}">
<h1 style="margin:0 0 4px;font-size:21px;line-height:1.4;color:${C.ink}">${esc(m.en.title)}</h1>
<p style="margin:0 0 18px;font-size:16px;font-weight:600;color:${C.muted}">${esc(m.bn.title)}</p>
${part(m.en)}${code}${button}${m.en.expiry ? small(m.en.expiry) : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px"><tr><td style="border-top:1px dashed ${C.line};font-size:0;line-height:0">&nbsp;</td></tr></table>
<div lang="bn">${part(m.bn)}${m.bn.expiry ? small(m.bn.expiry) : ''}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#f8fafc;border:1px solid ${C.line};border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.6;color:${C.muted}">🔒 ${esc(m.en.safety)} ${esc(never('en'))}<br><br><span lang="bn">${esc(m.bn.safety)} ${esc(never('bn'))}</span></td></tr></table>
<p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:${C.text}">Thanks · ধন্যবাদ,<br><strong>The ${esc(b)} Team</strong></p>
</td></tr>
<tr><td style="padding:18px 8px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted}">
This is an automated email — please do not reply.<br>এটি একটি স্বয়ংক্রিয় ইমেইল — এর উত্তর দেবেন না।<br>${url ? `<a href="${esc(url)}" style="color:${C.muted}">${esc(url.replace(/^https?:\/\//, ''))}</a> · ` : ''}© ${new Date().getFullYear()} ${esc(b)}
</td></tr>
</table></td></tr></table></body></html>`
  const words = (w: Words, lang: 'en' | 'bn') => [w.title, '', w.greeting, '', ...w.lines, ...(w.expiry ? ['', w.expiry] : []), '', `${w.safety} ${never(lang)}`]
  const en = m.en
  const text = [en.title, '', en.greeting, '', ...en.lines, ...(m.code ? ['', `Code / কোড: ${m.code}`] : []), ...(m.button ? ['', `${m.button.label}: ${m.button.url}`] : []),
    ...(en.expiry ? ['', en.expiry] : []), '', `${en.safety} ${never('en')}`, '', '— — —', '', ...words(m.bn, 'bn'), '', 'Thanks · ধন্যবাদ,', `The ${b} Team`,
    '', '—', 'This is an automated email — please do not reply. / এটি একটি স্বয়ংক্রিয় ইমেইল — এর উত্তর দেবেন না।', ...(url ? [url] : [])].join('\n')
  return { text, html }
}

export function codeMail(name: string, code: string) {
  const b = brand()
  return render({
    preheader: `Your verification code is ${code} · আপনার যাচাই কোড ${code}`, code,
    en: { title: 'Verify your email', greeting: `Hi ${name},`, lines: [`Enter the code below in ${b} to verify your email address.`],
      expiry: 'This code works for 15 minutes and can be used only once.',
      safety: 'If you did not ask for this, you can ignore this email — someone may have typed your address by mistake.' },
    bn: { title: 'আপনার ইমেইল যাচাই করুন', greeting: `প্রিয় ${name},`, lines: [`${b}-এ আপনার ইমেইল ঠিকানা যাচাই করতে উপরের কোডটি অ্যাপে লিখুন।`],
      expiry: 'কোডটি ১৫ মিনিট কাজ করবে, আর একবারই ব্যবহার করা যাবে।',
      safety: 'আপনি এই অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন — কেউ হয়তো ভুল করে আপনার ঠিকানা লিখেছে।' },
  })
}

export function changedMail(name: string, at: Date) {
  const b = brand(), url = site()
  const fmt = (loc: string) => at.toLocaleString(loc, { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
  return render({
    preheader: `Your password was changed · আপনার পাসওয়ার্ড বদলানো হয়েছে`,
    ...(url ? { button: { label: 'Log in · লগইন করুন', url: `${url}/#/login` } } : {}),
    en: { title: 'Your password was changed', greeting: `Hi ${name},`,
      lines: [`The password of your ${b} account was changed.`, `Time: ${fmt('en-GB')} (Bangladesh time)`, 'For your safety, you have been logged out on all other devices.'],
      safety: 'If you did not change it, set a new password now with "Forgot password" and tell the admin.' },
    bn: { title: 'আপনার পাসওয়ার্ড বদলানো হয়েছে', greeting: `প্রিয় ${name},`,
      lines: [`আপনার ${b} অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে।`, `সময়: ${fmt('bn-BD')}`, 'নিরাপত্তার জন্য অন্য সব ডিভাইস থেকে লগ আউট করা হয়েছে।'],
      safety: 'আপনি নিজে পাসওয়ার্ড না বদলালে এখনই "পাসওয়ার্ড ভুলে গেছি" দিয়ে নতুন পাসওয়ার্ড দিন এবং অ্যাডমিনকে জানান।' },
  })
}

/** Tell the old address that the account's email was changed. Never blocks or fails the request. */
export function notifyEmailChanged(user: { name: string; email: string }, next: string) {
  if (!user.email || !mailReady()) return
  const b = brand()
  const m = render({
    preheader: 'Your email address was changed · আপনার ইমেইল ঠিকানা বদলানো হয়েছে',
    en: { title: 'Your email address was changed', greeting: `Hi ${user.name},`,
      lines: [`The email address of your ${b} account was changed to ${next}.`],
      safety: 'If you did not do this, contact the admin at once.' },
    bn: { title: 'আপনার ইমেইল ঠিকানা বদলানো হয়েছে', greeting: `প্রিয় ${user.name},`,
      lines: [`আপনার ${b} অ্যাকাউন্টের ইমেইল বদলে ${next} করা হয়েছে।`],
      safety: 'আপনি নিজে না বদলালে এখনই অ্যাডমিনকে জানান।' },
  })
  sendMail(user.email, `${b} — Your email was changed · ইমেইল বদলানো হয়েছে`, m.text, m.html).catch((e) => console.error('email-changed mail failed:', (e as Error).message))
}

/** Tell the owner their password changed. Never blocks or fails the request. */
export function notifyPasswordChanged(user: { name: string; email: string }) {
  if (!user.email || !mailReady()) return
  const m = changedMail(user.name, new Date())
  sendMail(user.email, `${brand()} — Your password was changed · পাসওয়ার্ড বদলানো হয়েছে`, m.text, m.html).catch((e) => console.error('changed mail failed:', (e as Error).message))
}

export function resetMail(name: string, link: string) {
  const b = brand()
  return render({
    preheader: 'Your password reset link · পাসওয়ার্ড রিসেটের লিংক', button: { label: 'Set a new password · নতুন পাসওয়ার্ড দিন', url: link },
    en: { title: 'Reset your password', greeting: `Hi ${name},`,
      lines: [`We got a request to reset the password of your ${b} account. Press the button below to set a new one.`],
      expiry: 'This link works for 1 hour and can be used only once.',
      safety: 'If you did not ask for this, ignore this email — your password will not change.' },
    bn: { title: 'পাসওয়ার্ড রিসেট করুন', greeting: `প্রিয় ${name},`,
      lines: [`আপনার ${b} অ্যাকাউন্টের পাসওয়ার্ড বদলানোর অনুরোধ পেয়েছি। নতুন পাসওয়ার্ড দিতে উপরের বোতামে চাপুন।`],
      expiry: 'লিংকটি ১ ঘণ্টা কাজ করবে, আর একবারই ব্যবহার করা যাবে।',
      safety: 'আপনি এই অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন — আপনার পাসওয়ার্ড বদলাবে না।' },
  })
}

export function testMail(name: string) {
  return render({
    preheader: 'Email setup works · ইমেইল সেটআপ ঠিক আছে',
    en: { title: 'Email setup works', greeting: `Hi ${name},`,
      lines: ['You got this test email, so verification codes, password reset links and security notices will reach your teachers.'],
      safety: 'This test was sent from the admin panel.' },
    bn: { title: 'ইমেইল সেটআপ ঠিক আছে', greeting: `প্রিয় ${name},`,
      lines: ['এই পরীক্ষামূলক ইমেইলটি পেয়েছেন মানে শিক্ষকদের কাছে যাচাই কোড, পাসওয়ার্ড রিসেটের লিংক আর নিরাপত্তা নোটিশ ঠিকমতো যাবে।'],
      safety: 'এই ইমেইলটি অ্যাডমিন প্যানেল থেকে পরীক্ষার জন্য পাঠানো হয়েছে।' },
  })
}
