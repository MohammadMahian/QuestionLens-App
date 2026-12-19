// Sends email through the admin's Gmail account (an App Password, stored encrypted).
import { existsSync, readFileSync } from 'node:fs'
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
    // the logo travels inside the mail, so it shows without loading outside pictures
    attachments: html.includes('cid:ql-logo') && LOGO ? [{ filename: 'logo.png', content: LOGO, cid: 'ql-logo' }] : [],
    // automatic mail: tells mail programs not to send "out of office" replies back
    headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
  })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const brand = () => (getSetting('mail_from') || 'QuestionLens').replace(/["\r\n]/g, '')
const site = () => (getSetting('site_url') ?? '').replace(/\/+$/, '')
const logoFile = new URL('../client/public/app-icon-192.png', import.meta.url)
const LOGO = existsSync(logoFile) ? readFileSync(logoFile) : null

const C = { brand: '#4f46e5', ink: '#0f172a', text: '#334155', muted: '#64748b', line: '#e2e8f0', bg: '#f1f5f9', soft: '#eef2ff' }
const FONT = "'Hind Siliguri','Noto Sans Bengali','Segoe UI',Arial,sans-serif"

interface Mail {
  /** short line shown next to the subject in the inbox list */
  preheader: string
  title: string
  name: string
  /** paragraphs of plain text, in order */
  lines: string[]
  code?: string
  button?: { label: string; url: string }
  /** e.g. "কোডটি ১৫ মিনিট কাজ করবে" */
  expiry?: string
  /** the "not you?" notice in the grey box */
  safety: string
}

/**
 * One look for every mail: a table layout with inline styles (what Gmail, Outlook and phone apps
 * all show the same way), logo and name on top, a white card, a grey safety notice and a footer.
 */
function render(m: Mail): { text: string; html: string } {
  const b = brand(), url = site()
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${C.text}">${esc(t)}</p>`
  const code = m.code ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:${C.soft};border:1px solid #c7d2fe;border-radius:10px;padding:14px 26px;font-family:Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:${C.ink}">${esc(m.code)}</td></tr></table>` : ''
  const button = m.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="border-radius:8px;background:${C.brand}"><a href="${esc(m.button.url)}" style="display:inline-block;padding:12px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${esc(m.button.label)}</a></td></tr></table>
<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:${C.muted}">বোতাম কাজ না করলে এই লিংকটি ব্রাউজারে খুলুন:<br><a href="${esc(m.button.url)}" style="color:${C.brand};word-break:break-all">${esc(m.button.url)}</a></p>` : ''
  const logo = LOGO ? `<img src="cid:ql-logo" width="36" height="36" alt="" style="display:block;border:0;border-radius:8px">` : ''
  const html = `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
${logo ? `<td style="padding-right:10px">${logo}</td>` : ''}<td style="font-family:${FONT};font-size:20px;font-weight:700;color:${C.ink}">${esc(b)}</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${C.line};border-top:4px solid ${C.brand};border-radius:12px;padding:30px 28px;font-family:${FONT}">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.4;color:${C.ink}">${esc(m.title)}</h1>
${p(`প্রিয় ${m.name},`)}${m.lines.map(p).join('')}${code}${button}
${m.expiry ? `<p style="margin:0 0 18px;font-size:14px;color:${C.muted}">⏱ ${esc(m.expiry)}</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#f8fafc;border:1px solid ${C.line};border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.6;color:${C.muted}">🔒 ${esc(m.safety)} ${esc(b)} কখনো ইমেইল বা ফোনে আপনার পাসওয়ার্ড বা কোড চায় না।</td></tr></table>
<p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:${C.text}">ধন্যবাদ,<br><strong>${esc(b)} টিম</strong></p>
</td></tr>
<tr><td style="padding:18px 8px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted}">
এটি একটি স্বয়ংক্রিয় ইমেইল — এর উত্তর দেবেন না।<br>${url ? `<a href="${esc(url)}" style="color:${C.muted}">${esc(url.replace(/^https?:\/\//, ''))}</a> · ` : ''}© ${new Date().getFullYear()} ${esc(b)}
</td></tr>
</table></td></tr></table></body></html>`
  const text = [`প্রিয় ${m.name},`, '', ...m.lines, ...(m.code ? ['', `কোড: ${m.code}`] : []), ...(m.button ? ['', `${m.button.label}: ${m.button.url}`] : []),
    ...(m.expiry ? ['', m.expiry] : []), '', `${m.safety} ${b} কখনো ইমেইল বা ফোনে আপনার পাসওয়ার্ড বা কোড চায় না।`, '', 'ধন্যবাদ,', `${b} টিম`,
    '', '—', 'এটি একটি স্বয়ংক্রিয় ইমেইল — এর উত্তর দেবেন না।', ...(url ? [url] : [])].join('\n')
  return { text, html }
}

export function codeMail(name: string, code: string) {
  return render({
    preheader: `আপনার যাচাই কোড ${code} — ১৫ মিনিট কাজ করবে।`, title: 'আপনার ইমেইল যাচাই করুন', name, code,
    lines: [`${brand()}-এ আপনার ইমেইল ঠিকানা যাচাই করতে নিচের কোডটি অ্যাপে লিখুন।`],
    expiry: 'কোডটি ১৫ মিনিট কাজ করবে, আর একবারই ব্যবহার করা যাবে।',
    safety: 'আপনি এই অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন — কেউ হয়তো ভুল করে আপনার ঠিকানা লিখেছে।',
  })
}

export function changedMail(name: string, when: string) {
  const url = site()
  return render({
    preheader: `আপনার অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে (${when})।`, title: 'আপনার পাসওয়ার্ড বদলানো হয়েছে', name,
    lines: [`আপনার ${brand()} অ্যাকাউন্টের পাসওয়ার্ড সফলভাবে বদলানো হয়েছে।`, `সময়: ${when}`, 'নিরাপত্তার জন্য অন্য সব ডিভাইস থেকে লগ আউট করা হয়েছে।'],
    ...(url ? { button: { label: 'অ্যাকাউন্টে লগইন করুন', url: `${url}/#/login` } } : {}),
    safety: 'আপনি নিজে পাসওয়ার্ড না বদলালে এখনই "পাসওয়ার্ড ভুলে গেছি" দিয়ে নতুন পাসওয়ার্ড দিন এবং অ্যাডমিনকে জানান।',
  })
}

/** Tell the owner their password changed. Never blocks or fails the request. */
export function notifyPasswordChanged(user: { name: string; email: string }) {
  if (!user.email || !mailReady()) return
  const when = new Date().toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
  const m = changedMail(user.name, when)
  sendMail(user.email, `${brand()} — আপনার পাসওয়ার্ড বদলানো হয়েছে`, m.text, m.html).catch((e) => console.error('changed mail failed:', (e as Error).message))
}

export function resetMail(name: string, link: string) {
  return render({
    preheader: 'পাসওয়ার্ড বদলানোর লিংক — ১ ঘণ্টা কাজ করবে।', title: 'পাসওয়ার্ড রিসেট করুন', name,
    lines: [`আপনার ${brand()} অ্যাকাউন্টের পাসওয়ার্ড বদলানোর অনুরোধ পেয়েছি। নতুন পাসওয়ার্ড দিতে নিচের বোতামে চাপুন।`],
    button: { label: 'নতুন পাসওয়ার্ড দিন', url: link },
    expiry: 'লিংকটি ১ ঘণ্টা কাজ করবে, আর একবারই ব্যবহার করা যাবে।',
    safety: 'আপনি এই অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন — আপনার পাসওয়ার্ড বদলাবে না।',
  })
}

export function testMail(name: string) {
  return render({
    preheader: 'ইমেইল সেটআপ ঠিক আছে।', title: 'ইমেইল সেটআপ ঠিক আছে', name,
    lines: ['এই পরীক্ষামূলক ইমেইলটি পেয়েছেন মানে শিক্ষকদের কাছে যাচাই কোড, পাসওয়ার্ড রিসেটের লিংক আর নিরাপত্তা নোটিশ ঠিকমতো যাবে।'],
    safety: 'এই ইমেইলটি অ্যাডমিন প্যানেল থেকে পরীক্ষার জন্য পাঠানো হয়েছে।',
  })
}
