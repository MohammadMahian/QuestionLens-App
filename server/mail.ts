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
  const from = `"${(getSetting('mail_from') || 'QuestionLens').replace(/["\r\n]/g, '')}" <${user}>`
  await t.sendMail({ from, to, subject, text, html })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function box(name: string, body: string, note: string) {
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6"><p>${esc(name)},</p>${body}<p style="color:#64748b;font-size:13px">${note}</p></div>`
}

export function codeMail(name: string, code: string) {
  const text = `${name},\n\nQuestionLens-এ আপনার ইমেইল যাচাইয়ের কোড: ${code}\nকোডটি ১৫ মিনিট কাজ করবে।\n\nআপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন।`
  const html = box(name, `<p>QuestionLens-এ আপনার ইমেইল যাচাইয়ের কোড:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:8px 0">${esc(code)}</p><p>কোডটি ১৫ মিনিট কাজ করবে।</p>`, 'আপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন।')
  return { text, html }
}

export function changedMail(name: string, when: string) {
  const text = `${name},\n\nআপনার QuestionLens অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে (${when})। অন্য সব ডিভাইস থেকে লগ আউট করা হয়েছে।\n\nআপনি নিজে না বদলালে এখনই "পাসওয়ার্ড ভুলে গেছি" দিয়ে নতুন পাসওয়ার্ড দিন এবং অ্যাডমিনকে জানান।`
  const html = box(name, `<p>আপনার QuestionLens অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে (${esc(when)})। অন্য সব ডিভাইস থেকে লগ আউট করা হয়েছে।</p>`, 'আপনি নিজে না বদলালে এখনই "পাসওয়ার্ড ভুলে গেছি" দিয়ে নতুন পাসওয়ার্ড দিন এবং অ্যাডমিনকে জানান।')
  return { text, html }
}

/** Tell the owner their password changed. Never blocks or fails the request. */
export function notifyPasswordChanged(user: { name: string; email: string }) {
  if (!user.email || !mailReady()) return
  const when = new Date().toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
  const m = changedMail(user.name, when)
  sendMail(user.email, 'QuestionLens — পাসওয়ার্ড বদলানো হয়েছে', m.text, m.html).catch((e) => console.error('changed mail failed:', (e as Error).message))
}

export function resetMail(name: string, link: string) {
  const text = `${name},\n\nQuestionLens-এ আপনার পাসওয়ার্ড বদলাতে নিচের লিংকে যান (১ ঘণ্টা কাজ করবে):\n${link}\n\nআপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন — পাসওয়ার্ড বদলাবে না।`
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.6">
<p>${esc(name)},</p>
<p>QuestionLens-এ আপনার পাসওয়ার্ড বদলাতে নিচের বোতামে চাপুন। লিংকটি ১ ঘণ্টা কাজ করবে।</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">নতুন পাসওয়ার্ড দিন</a></p>
<p style="color:#64748b;font-size:13px">আপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন — পাসওয়ার্ড বদলাবে না।</p></div>`
  return { text, html }
}
